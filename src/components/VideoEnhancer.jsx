import { useEffect, useRef } from "react";

export const ENHANCE_STORAGE_KEY = "bm_video_enhance_mode";

export function loadEnhanceMode() {
  try {
    const saved = window?.localStorage?.getItem(ENHANCE_STORAGE_KEY);
    if (saved === "auto" || saved === "on" || saved === "off") return saved;
  } catch {
    // ignorar si localStorage no está disponible
  }
  return "auto";
}

export function saveEnhanceMode(mode) {
  try {
    window?.localStorage?.setItem(ENHANCE_STORAGE_KEY, mode);
  } catch {
    // ignorar si localStorage no está disponible
  }
}

export function getNextEnhanceMode(mode) {
  if (mode === "auto") return "on";
  if (mode === "on") return "off";
  return "auto";
}

export function parseStreamHeight(resolucionEnVivo = "", fuente = null) {
  const fromLive = String(resolucionEnVivo || "").match(/\d+x(\d+)/i);
  if (fromLive) return Number(fromLive[1]) || 0;

  if (Number(fuente?.maxHeight) > 0) return Number(fuente.maxHeight);

  const fromExact = String(fuente?.resolucionExacta || "").match(/\d+x(\d+)/i);
  if (fromExact) return Number(fromExact[1]) || 0;

  const cal = String(fuente?.calidad || "").toUpperCase();
  if (cal === "4K" || cal === "2160P") return 2160;
  if (cal === "1080P" || cal === "FHD") return 1080;
  if (cal === "720P" || cal === "HD") return 720;
  if (cal === "480P") return 480;
  if (cal === "360P" || cal === "SD") return 360;
  return 0;
}

export function isFuente1080Candidate(fuente) {
  if (!fuente || (fuente.tipo !== "hls" && fuente.tipo !== "html5")) return false;
  return parseStreamHeight("", fuente) >= 1080;
}

export function shouldAutoEnhance(height, mode = "auto") {
  if (mode === "off") return false;
  if (mode === "on") return true;
  // Modo automático: activar únicamente en señales <= 720p y desactivar en 1080p/4K nativos
  return height > 0 && height <= 720;
}

export function formatEnhanceButtonLabel(mode = "auto", active = false) {
  if (mode === "off") return "Nitidez: Off";
  if (mode === "on") return "Nitidez: On";
  return active ? "Nitidez: Auto (On)" : "Nitidez: Auto";
}

// Kernel SVG 3x3 ligero y acelerado por GPU (funciona en cualquier <video> aunque el CDN no tenga CORS)
export function VideoQualitySvgDefs() {
  return (
    <svg
      width="0"
      height="0"
      aria-hidden="true"
      focusable="false"
      className="pointer-events-none absolute h-0 w-0 overflow-hidden"
    >
      <defs>
        <filter id="bm-sports-sharp-gpu" colorInterpolationFilters="sRGB">
          <feConvolveMatrix
            order="3"
            kernelMatrix="0 -0.32 0 -0.32 2.28 -0.32 0 -0.32 0"
            preserveAlpha="true"
          />
        </filter>
      </defs>
    </svg>
  );
}

const VERTEX_SHADER_SRC = `
  attribute vec2 a_pos;
  attribute vec2 a_uv;
  varying vec2 v_uv;
  void main() {
    v_uv = a_uv;
    gl_Position = vec4(a_pos, 0.0, 1.0);
  }
`;

// Shader WebGL ligero inspirado en FidelityFX CAS (Contrast Adaptive Sharpening)
// + micro-contraste suave calibrado para césped, líneas y marcadores deportivos.
const FRAGMENT_SHADER_SRC = `
  precision mediump float;
  uniform sampler2D u_tex;
  uniform vec2 u_texelSize;
  uniform float u_sharpness;
  varying vec2 v_uv;

  void main() {
    vec3 e = texture2D(u_tex, v_uv).rgb;
    vec3 b = texture2D(u_tex, v_uv + vec2(0.0, -u_texelSize.y)).rgb;
    vec3 d = texture2D(u_tex, v_uv + vec2(-u_texelSize.x, 0.0)).rgb;
    vec3 f = texture2D(u_tex, v_uv + vec2(u_texelSize.x, 0.0)).rgb;
    vec3 h = texture2D(u_tex, v_uv + vec2(0.0, u_texelSize.y)).rgb;

    vec3 minRGB = min(min(min(d, e), min(f, b)), h);
    vec3 maxRGB = max(max(max(d, e), max(f, b)), h);

    vec3 amp = clamp(min(minRGB, 1.0 - maxRGB) / max(maxRGB, vec3(0.0001)), 0.0, 1.0);
    amp = sqrt(amp);

    float peak = -1.0 / mix(8.0, 5.0, u_sharpness);
    vec3 w = amp * peak;

    vec3 outCol = (b * w + d * w + f * w + h * w + e) / (1.0 + 4.0 * w);
    outCol = clamp(outCol, minRGB, maxRGB);

    // Micro-contraste y vitalidad sutil para fútbol comprimido en 720p/SD
    float luma = dot(outCol, vec3(0.2126, 0.7152, 0.0722));
    outCol = mix(vec3(luma), outCol, 1.07);
    outCol = clamp((outCol - 0.5) * 1.04 + 0.5, 0.0, 1.0);

    gl_FragColor = vec4(outCol, 1.0);
  }
`;

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export function WebGlCasCanvas({ videoRef, active, sharpness = 0.72, onReady, onFallback }) {
  const canvasRef = useRef(null);
  const onReadyRef = useRef(onReady);
  const onFallbackRef = useRef(onFallback);
  const sharpnessRef = useRef(sharpness);

  useEffect(() => {
    onReadyRef.current = onReady;
    onFallbackRef.current = onFallback;
    sharpnessRef.current = sharpness;
  }, [onReady, onFallback, sharpness]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const video = videoRef?.current;
    if (!active || !canvas || !video) return undefined;

    let gl = null;
    try {
      gl =
        canvas.getContext("webgl", {
          alpha: false,
          antialias: false,
          depth: false,
          stencil: false,
          preserveDrawingBuffer: false,
          powerPreference: "high-performance",
        }) ||
        canvas.getContext("experimental-webgl");
    } catch {
      onFallbackRef.current?.("svg-gpu");
      return undefined;
    }

    if (!gl) {
      onFallbackRef.current?.("svg-gpu");
      return undefined;
    }

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
    if (!vs || !fs) {
      onFallbackRef.current?.("svg-gpu");
      return undefined;
    }

    const program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      onFallbackRef.current?.("svg-gpu");
      return undefined;
    }

    gl.useProgram(program);

    const posBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([
        -1, -1, 0, 1,
         1, -1, 1, 1,
        -1,  1, 0, 0,
         1,  1, 1, 0,
      ]),
      gl.STATIC_DRAW
    );

    const aPos = gl.getAttribLocation(program, "a_pos");
    const aUv = gl.getAttribLocation(program, "a_uv");
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(aUv);
    gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 16, 8);

    const uTexelSize = gl.getUniformLocation(program, "u_texelSize");
    const uSharpness = gl.getUniformLocation(program, "u_sharpness");

    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    let stopped = false;
    let readyReported = false;
    let rafId = 0;
    let rvfcId = 0;
    const hasRvfc = typeof video.requestVideoFrameCallback === "function";

    const handleContextLost = (e) => {
      e.preventDefault();
      if (!stopped) {
        stopped = true;
        onFallbackRef.current?.("svg-gpu");
      }
    };
    canvas.addEventListener("webglcontextlost", handleContextLost, false);

    const renderFrame = () => {
      if (stopped) return;
      if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
        const vw = video.videoWidth;
        const vh = video.videoHeight;
        const rect = canvas.parentElement?.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const cw = Math.max(1, Math.round((rect?.width || vw) * dpr));
        const ch = Math.max(1, Math.round((rect?.height || vh) * dpr));

        if (canvas.width !== cw || canvas.height !== ch) {
          canvas.width = cw;
          canvas.height = ch;
        }

        // Mantener encuadre exacto object-contain para no deformar la retransmisión
        const vAspect = vw / vh;
        const cAspect = cw / ch;
        let vpW = cw;
        let vpH = ch;
        let vpX = 0;
        let vpY = 0;
        if (vAspect > cAspect) {
          vpH = Math.round(cw / vAspect);
          vpY = Math.round((ch - vpH) * 0.5);
        } else if (vAspect < cAspect) {
          vpW = Math.round(ch * vAspect);
          vpX = Math.round((cw - vpW) * 0.5);
        }

        try {
          gl.bindTexture(gl.TEXTURE_2D, texture);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
        } catch {
          // CDN sin CORS: cambiar al filtro SVG/CSS GPU sin interrumpir el partido
          stopped = true;
          onFallbackRef.current?.("svg-gpu");
          return;
        }

        gl.clearColor(0, 0, 0, 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.viewport(vpX, vpY, vpW, vpH);
        gl.uniform2f(uTexelSize, 1.0 / vw, 1.0 / vh);
        gl.uniform1f(uSharpness, sharpnessRef.current);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

        if (!readyReported) {
          readyReported = true;
          onReadyRef.current?.("webgl-cas");
        }
      }

      if (stopped) return;
      if (hasRvfc) {
        rvfcId = video.requestVideoFrameCallback(renderFrame);
      } else {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    if (hasRvfc) {
      rvfcId = video.requestVideoFrameCallback(renderFrame);
    } else {
      rafId = requestAnimationFrame(renderFrame);
    }

    return () => {
      stopped = true;
      canvas.removeEventListener("webglcontextlost", handleContextLost, false);
      if (rafId) cancelAnimationFrame(rafId);
      if (rvfcId && typeof video.cancelVideoFrameCallback === "function") {
        try {
          video.cancelVideoFrameCallback(rvfcId);
        } catch {
          // ignorar
        }
      }
      try {
        gl.deleteTexture(texture);
        gl.deleteBuffer(posBuffer);
        gl.deleteProgram(program);
        gl.deleteShader(vs);
        gl.deleteShader(fs);
      } catch {
        // ignorar
      }
    };
  }, [active, videoRef]);

  if (!active) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full bg-black"
    />
  );
}
