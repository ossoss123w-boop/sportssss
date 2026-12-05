import { useEffect, useMemo, useRef, useState } from "react";
import Hls from "hls.js";
import {
  AlertCircle,
  ExternalLink,
  Loader2,
  Radio,
  RefreshCw,
  Tv,
  X,
} from "lucide-react";
import { porDeporte } from "../providers/index.js";

function normalizarHlsRelativa(url) {
  if (!url) return "";
  if (url.startsWith("/api/hls") || url.startsWith("/api/proxy")) return url;
  return `/api/hls?url=${encodeURIComponent(url)}`;
}

function formatearIdioma(code = "EN") {
  switch (code) {
    case "AR":
      return "Árabe (AR)";
    case "ES":
      return "Español (ES)";
    case "EN":
      return "Inglés (EN)";
    case "PT":
      return "Portugués (PT)";
    case "FR":
      return "Francés (FR)";
    default:
      return code;
  }
}

export default function StreamModal({
  evento,
  fuentes = [],
  cargando = false,
  onClose,
  onRetry,
}) {
  const [indiceActivo, setIndiceActivo] = useState(0);
  const [hlsError, setHlsError] = useState("");
  const [reintentoNonce, setReintentoNonce] = useState(0);
  const videoRef = useRef(null);
  const hlsRef = useRef(null);

  useEffect(() => {
    setIndiceActivo(0);
    setHlsError("");
  }, [evento?.id]);

  useEffect(() => {
    if (indiceActivo >= fuentes.length && fuentes.length > 0) {
      setIndiceActivo(0);
    }
  }, [fuentes.length, indiceActivo]);

  useEffect(() => {
    if (!evento) return undefined;
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [evento, onClose]);

  const fuenteActiva = fuentes[indiceActivo] || null;

  useEffect(() => {
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
    setHlsError("");

    if (!evento || !fuenteActiva || fuenteActiva.tipo !== "hls") {
      return undefined;
    }

    const video = videoRef.current;
    if (!video) return undefined;

    const streamUrl = normalizarHlsRelativa(fuenteActiva.url);

    if (Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: true,
      });
      hlsRef.current = hls;

      let recoveredNetwork = false;
      let recoveredMedia = false;

      hls.loadSource(streamUrl);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        setHlsError("");
        video.play().catch(() => {
          // Autoplay may be blocked by browser policy; user can press play
        });
      });

      hls.on(Hls.Events.ERROR, (_, data) => {
        if (!data.fatal) return;
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR && !recoveredNetwork) {
          recoveredNetwork = true;
          hls.startLoad();
          return;
        }
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !recoveredMedia) {
          recoveredMedia = true;
          hls.recoverMediaError();
          return;
        }
        hls.destroy();
        hlsRef.current = null;
        setHlsError(
          "No se pudo cargar el flujo HLS desde este servidor. Selecciona otra señal o usa la búsqueda manual."
        );
      });

      return () => {
        hls.destroy();
        hlsRef.current = null;
      };
    }

    if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = streamUrl;
      video.play().catch(() => {});
      const handleNativeError = () => {
        setHlsError(
          "El flujo HLS no respondió en este navegador. Prueba con otra fuente disponible."
        );
      };
      video.addEventListener("error", handleNativeError);
      return () => {
        video.removeEventListener("error", handleNativeError);
        video.removeAttribute("src");
      };
    }

    setHlsError("Tu navegador no soporta reproducción HLS.");
    return undefined;
  }, [evento, fuenteActiva, reintentoNonce]);

  const proveedoresManuales = useMemo(() => {
    if (!evento) return [];
    return porDeporte(evento.deporte).slice(0, 6);
  }, [evento]);

  if (!evento) return null;

  const tituloEvento = evento.visitante
    ? `${evento.local} vs ${evento.visitante}`
    : evento.local;
  const queryEvento = [evento.local, evento.visitante].filter(Boolean).join(" ");
  const enDirecto = evento.estado === "EN DIRECTO";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 sm:p-6 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="stream-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0B0F17] shadow-2xl">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-4 border-b border-white/8 px-4 py-3.5 sm:px-6">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-zinc-400">
              <span>{evento.deporte === "Futbol" ? "Fútbol" : evento.deporte}</span>
              <span aria-hidden="true">·</span>
              <span className="truncate">{evento.liga}</span>
              {enDirecto && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 font-semibold text-red-400">
                    <Radio className="h-3.5 w-3.5" />
                    EN DIRECTO
                  </span>
                </>
              )}
            </div>
            <h2
              id="stream-modal-title"
              className="mt-0.5 truncate font-display text-xl font-bold tracking-tight text-white sm:text-2xl"
            >
              {tituloEvento}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar reproductor"
            className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-[#141A24] text-zinc-300 transition-colors hover:border-white/25 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {/* Video Viewport */}
          <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-white/10 bg-black">
            {cargando && fuentes.length === 0 ? (
              <div className="flex h-full w-full flex-col items-center justify-center gap-3 px-6 text-center">
                <Loader2 className="h-8 w-8 animate-spin text-emerald-400" />
                <div>
                  <p className="text-sm font-semibold text-white">
                    Extrayendo señales disponibles
                  </p>
                  <p className="mt-1 text-xs text-zinc-400">
                    Consultando proveedores compatibles vía proxy seguro...
                  </p>
                </div>
              </div>
            ) : fuenteActiva ? (
              fuenteActiva.tipo === "hls" ? (
                <>
                  <video
                    ref={videoRef}
                    controls
                    playsInline
                    autoPlay
                    className="h-full w-full bg-black object-contain"
                  />
                  {hlsError && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/90 p-6 text-center">
                      <AlertCircle className="h-8 w-8 text-amber-400" />
                      <p className="max-w-md text-sm text-zinc-200">{hlsError}</p>
                      <button
                        type="button"
                        onClick={() => setReintentoNonce((n) => n + 1)}
                        className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-white px-4 py-2 text-xs font-bold text-zinc-950 transition-colors hover:bg-zinc-200"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Reintentar señal
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <iframe
                  key={fuenteActiva.url}
                  src={fuenteActiva.url}
                  title={`${tituloEvento} - ${fuenteActiva.proveedor}`}
                  className="h-full w-full border-0 bg-black"
                  allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
                  allowFullScreen
                  referrerPolicy="origin-when-cross-origin"
                />
              )
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-3 px-6 text-center">
                <Tv className="h-9 w-9 text-zinc-500" />
                <div className="max-w-md">
                  <p className="text-sm font-semibold text-white">
                    No se detectaron streams automáticos para este evento
                  </p>
                  <p className="mt-1 text-xs text-zinc-400">
                    Los proveedores pueden publicar los enlaces minutos antes del inicio o proteger el acceso mediante verificación externa.
                  </p>
                </div>
                {onRetry && (
                  <button
                    type="button"
                    onClick={() => onRetry(evento)}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-white px-4 py-2 text-xs font-bold text-zinc-950 transition-colors hover:bg-zinc-200"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Reintentar extracción
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Active Signal Metadata & Actions */}
          {fuenteActiva && (
            <div className="mt-3 space-y-3 border-b border-white/8 pb-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-300">
                  <span className="font-semibold text-white">
                    {fuenteActiva.proveedor}
                  </span>
                  <span aria-hidden="true" className="text-zinc-600">
                    ·
                  </span>
                  <span className="font-mono uppercase text-emerald-400">
                    {fuenteActiva.tipo}
                  </span>
                  <span aria-hidden="true" className="text-zinc-600">
                    ·
                  </span>
                  <span>{fuenteActiva.calidad || "HD"}</span>
                  <span aria-hidden="true" className="text-zinc-600">
                    ·
                  </span>
                  <span>{formatearIdioma(fuenteActiva.idioma || "EN")}</span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {fuentes.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setIndiceActivo((prev) => (prev + 1) % fuentes.length)
                      }
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-[#141A24] px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:border-white/25 hover:text-white"
                    >
                      Siguiente señal
                    </button>
                  )}
                  {fuenteActiva.tipo === "hls" && (
                    <button
                      type="button"
                      onClick={() => setReintentoNonce((n) => n + 1)}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-[#141A24] px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:border-white/25 hover:text-white"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Recargar HLS
                    </button>
                  )}
                  <a
                    href={fuenteActiva.rawUrl || fuenteActiva.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-zinc-950 transition-colors hover:bg-zinc-200"
                  >
                    Abrir fuente original
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>

              {fuenteActiva.tipo === "iframe" && (
                <p className="rounded-lg border border-white/8 bg-[#10151E] px-3 py-2 text-xs text-zinc-400">
                  Algunos reproductores embed externos bloquean la carga dentro del Preview de AI Studio (por doble iframe o detección de DevTools) y funcionan al desplegar en Cloudflare o al abrir la fuente original en una pestaña nueva.
                </p>
              )}
            </div>
          )}

          {/* Extracted Sources Switcher */}
          {fuentes.length > 0 && (
            <div className="mt-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-zinc-400">
                  Señales disponibles ({fuentes.length})
                </h3>
                {cargando && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-zinc-400">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Buscando más fuentes...
                  </span>
                )}
              </div>
              <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {fuentes.map((src, idx) => {
                  const activa = idx === indiceActivo;
                  return (
                    <button
                      key={`${src.proveedorId}-${src.url}-${idx}`}
                      type="button"
                      onClick={() => setIndiceActivo(idx)}
                      className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-3.5 py-2.5 text-left transition-colors ${
                        activa
                          ? "border-white bg-white text-zinc-950"
                          : "border-white/8 bg-[#121822] text-zinc-200 hover:border-white/20 hover:bg-[#171F2C]"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold">
                          {src.proveedor}
                        </p>
                        <p
                          className={`mt-0.5 text-[11px] ${
                            activa ? "text-zinc-700" : "text-zinc-400"
                          }`}
                        >
                          {src.tipo.toUpperCase()} · {src.calidad || "HD"} ·{" "}
                          {src.idioma || "EN"}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 font-mono text-[11px] font-semibold ${
                          activa ? "text-zinc-950" : "text-emerald-400"
                        }`}
                      >
                        #{idx + 1}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Manual Fallback Providers */}
          <div className="mt-5 border-t border-white/8 pt-4">
            <p className="text-xs font-medium text-zinc-400">
              Búsqueda directa en proveedores compatibles
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {proveedoresManuales.map((prov) => (
                <a
                  key={prov.id}
                  href={prov.buildSearchHurl(queryEvento, evento)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#141A24] px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:border-white/25 hover:text-white"
                >
                  {prov.nombre}
                  <ExternalLink className="h-3 w-3 text-zinc-400" />
                </a>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
