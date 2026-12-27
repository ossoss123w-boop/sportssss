import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  Crown,
  KeyRound,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Pause,
  PictureInPicture2,
  Play,
  Radio,
  RefreshCw,
  Settings,
  Tv,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { resolveLanguageBroadcasters } from "../providers/index.js";
import { isLowResourceDevice } from "../utils/network.js";
import { detectTvUserAgent, updateModalHandlers } from "../utils/tv-nav.js";

const FAILOVER_TIMEOUT_MS = 5500;

function formatMmSs(totalSeconds) {
  const sec = Math.max(0, Math.trunc(Number(totalSeconds) || 0));
  const m = String(Math.floor(sec / 60)).padStart(2, "0");
  const s = String(sec % 60).padStart(2, "0");
  return `${m}:${s}`;
}

function normalizarHlsRelativa(url, fullMode = false) {
  if (!url) return "";
  let base = url;
  if (!url.startsWith("/api/hls") && !url.startsWith("/api/proxy")) {
    base = `/api/hls?url=${encodeURIComponent(url)}`;
  }
  if (fullMode && base.startsWith("/api/hls") && !/[?&]full=1(?:&|$)/.test(base)) {
    base += `${base.includes("?") ? "&" : "?"}full=1`;
  }
  return base;
}

function normalizarIdioma(code = "EN") {
  const upper = String(code || "EN").toUpperCase();
  if (upper === "ES" || upper === "AR" || upper === "EN") return upper;
  return "EN";
}

function formatearIdioma(code = "EN") {
  switch (normalizarIdioma(code)) {
    case "AR":
      return "Árabe";
    case "ES":
      return "Español";
    default:
      return "Inglés";
  }
}

export default function StreamModal({
  evento,
  fuentes = [],
  cargando = false,
  modoTv = false,
  zappingMode = false,
  channelNumber = 0,
  channelTotal = 0,
  hasUnlimitedAccess = true,
  tierLabel = "Gratis",
  freeRemainingSec = 600,
  freeCooldownLeftSec = 0,
  onOpenAccount,
  onOpenVipCode,
  onPrevChannel = null,
  onNextChannel = null,
  onRejectedHost,
  onClose,
  onRetry,
}) {
  const isFreeLocked = !hasUnlimitedAccess && freeCooldownLeftSec > 0;
  const [idiomaActivo, setIdiomaActivo] = useState("ALL");
  const [indiceActivo, setIndiceActivo] = useState(0);
  const [hlsError, setHlsError] = useState("");
  const [autoSkipAviso, setAutoSkipAviso] = useState("");
  const [hlsFullMode, setHlsFullMode] = useState(false);
  const [streamClass, setStreamClass] = useState("");
  const [reintentoNonce, setReintentoNonce] = useState(0);
  const [reproduciendo, setReproduciendo] = useState(true);
  const [reproduciendoConfirmado, setReproduciendoConfirmado] = useState(false);
  const [silenciado, setSilenciado] = useState(false);
  const [fallidos, setFallidos] = useState(() => new Set());
  const [nivelesCalidad, setNivelesCalidad] = useState([]);
  const [nivelCalidad, setNivelCalidad] = useState(-1);
  const [resolucionEnVivo, setResolucionEnVivo] = useState("");
  const [enPantallaCompleta, setEnPantallaCompleta] = useState(false);
  const [tvOsdVisible, setTvOsdVisible] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [extraBroadcasters, setExtraBroadcasters] = useState([]);
  const [cargandoIdioma, setCargandoIdioma] = useState("");

  const playerContainerRef = useRef(null);
  const videoRef = useRef(null);
  const hlsRef = useRef(null);
  const watchdogRef = useRef(null);
  const osdTimerRef = useRef(null);
  const langFetchAbortRef = useRef(null);
  const autoFullscreenDoneRef = useRef(false);
  const lastMousePosRef = useRef({ x: -1, y: -1 });
  const reproduciendoIntentRef = useRef(true);
  const autoMutedByPolicyRef = useRef(false);
  const silenciadoManualRef = useRef(false);
  const pausedAtRef = useRef(0);
  const activeHlsUrlRef = useRef("");
  const everConfirmedRef = useRef(false);
  const autoCycleCountRef = useRef(0);
  const broadcasterFetchedLangsRef = useRef(new Set());
  const fallidosRef = useRef(new Set());

  useEffect(() => {
    fallidosRef.current = fallidos;
  }, [fallidos]);

  const limpiarWatchdog = useCallback(() => {
    if (watchdogRef.current) {
      clearTimeout(watchdogRef.current);
      watchdogRef.current = null;
    }
  }, []);

  const liberarRecursosMedia = useCallback(() => {
    limpiarWatchdog();
    if (langFetchAbortRef.current) {
      try {
        langFetchAbortRef.current.abort();
      } catch {
        // ignorar
      }
      langFetchAbortRef.current = null;
    }
    if (hlsRef.current) {
      try {
        hlsRef.current.destroy();
      } catch {
        // ignorar
      }
      hlsRef.current = null;
    }
    const video = videoRef.current;
    if (video) {
      try {
        video.pause();
        video.removeAttribute("src");
        video.load();
      } catch {
        // ignorar
      }
    }
  }, [limpiarWatchdog]);

  const wakeTvOsd = useCallback(() => {
    setTvOsdVisible(true);
    if (osdTimerRef.current) {
      clearTimeout(osdTimerRef.current);
      osdTimerRef.current = null;
    }
    osdTimerRef.current = setTimeout(() => {
      setTvOsdVisible(false);
    }, zappingMode ? 4000 : 5000);
  }, [zappingMode]);

  const handleClose = useCallback(() => {
    if (osdTimerRef.current) {
      clearTimeout(osdTimerRef.current);
      osdTimerRef.current = null;
    }
    if (typeof document !== "undefined") {
      if (document.pointerLockElement && document.exitPointerLock) {
        try {
          document.exitPointerLock();
        } catch {
          // ignorar
        }
      }
      if (document.fullscreenElement) {
        document.exitFullscreen?.().catch(() => {});
      }
    }
    liberarRecursosMedia();
    onClose?.();
  }, [liberarRecursosMedia, onClose]);

  useEffect(() => {
    if (typeof document === "undefined") return undefined;
    const onFsChange = () => {
      const isFs = Boolean(document.fullscreenElement);
      setEnPantallaCompleta(isFs);
      wakeTvOsd();
      if (isFs && playerContainerRef.current) {
        requestAnimationFrame(() => {
          if (zappingMode) {
            playerContainerRef.current?.focus?.({ preventScroll: true });
            return;
          }
          const btn = playerContainerRef.current?.querySelector(
            '[data-tv-osd-first="true"], [data-focusable="true"]'
          );
          btn?.focus?.({ preventScroll: true });
        });
      }
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, [wakeTvOsd, zappingMode]);

  useEffect(() => {
    if (typeof document === "undefined") return undefined;
    const html = document.documentElement;
    const body = document.body;
    const active = Boolean(zappingMode);
    const hideCursor = Boolean(
      zappingMode && (modoTv || detectTvUserAgent() || (!tvOsdVisible && !settingsOpen))
    );
    html.classList.toggle("bm-zapping-active", active);
    body.classList.toggle("bm-zapping-active", active);
    html.classList.toggle("bm-zapping-cursor-hidden", hideCursor);
    body.classList.toggle("bm-zapping-cursor-hidden", hideCursor);
    if (active && (!tvOsdVisible || document.activeElement === document.body)) {
      playerContainerRef.current?.focus?.({ preventScroll: true });
    }
    return () => {
      html.classList.remove("bm-zapping-active", "bm-zapping-cursor-hidden");
      body.classList.remove("bm-zapping-active", "bm-zapping-cursor-hidden");
    };
  }, [modoTv, settingsOpen, tvOsdVisible, zappingMode]);

  useEffect(() => {
    setIdiomaActivo("ALL");
    setIndiceActivo(0);
    setHlsError("");
    setAutoSkipAviso("");
    setHlsFullMode(false);
    setStreamClass("");
    reproduciendoIntentRef.current = true;
    pausedAtRef.current = 0;
    everConfirmedRef.current = false;
    autoCycleCountRef.current = 0;
    broadcasterFetchedLangsRef.current = new Set();
    setReproduciendo(true);
    setReproduciendoConfirmado(false);
    fallidosRef.current = new Set();
    setFallidos(new Set());
    setNivelesCalidad([]);
    setNivelCalidad(-1);
    setResolucionEnVivo("");
    setSettingsOpen(false);
    setExtraBroadcasters([]);
    setCargandoIdioma("");
    if (!zappingMode) {
      autoFullscreenDoneRef.current = false;
    }
    wakeTvOsd();
    limpiarWatchdog();
  }, [evento?.id, limpiarWatchdog, wakeTvOsd, zappingMode]);

  useEffect(() => {
    if (!evento) return undefined;
    return () => {
      liberarRecursosMedia();
    };
  }, [evento, liberarRecursosMedia]);

  useEffect(() => {
    if (isFreeLocked) {
      liberarRecursosMedia();
    }
  }, [isFreeLocked, liberarRecursosMedia]);

  const fuentesCombinadas = useMemo(() => {
    const out = [];
    const seen = new Set();
    for (const f of [...fuentes, ...extraBroadcasters]) {
      if (!f || (f.tipo !== "hls" && f.tipo !== "html5")) continue;
      const key = String(f.rawUrl || f.url || "").trim();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(f);
    }
    return out;
  }, [extraBroadcasters, fuentes]);

  const conteoIdiomas = useMemo(() => {
    const counts = { ALL: fuentesCombinadas.length, ES: 0, AR: 0, EN: 0 };
    for (const f of fuentesCombinadas) {
      const lang = normalizarIdioma(f.idioma);
      counts[lang] += 1;
    }
    return counts;
  }, [fuentesCombinadas]);

  const fuentesFiltradas = useMemo(() => {
    if (idiomaActivo === "ALL") return fuentesCombinadas;
    return fuentesCombinadas.filter((f) => normalizarIdioma(f.idioma) === idiomaActivo);
  }, [fuentesCombinadas, idiomaActivo]);

  useEffect(() => {
    setIndiceActivo(0);
    setHlsError("");
    setAutoSkipAviso("");
    setReproduciendoConfirmado(false);
    fallidosRef.current = new Set();
    setFallidos(new Set());
    everConfirmedRef.current = false;
    autoCycleCountRef.current = 0;
  }, [idiomaActivo]);

  useEffect(() => {
    if (indiceActivo >= fuentesFiltradas.length && fuentesFiltradas.length > 0) {
      setIndiceActivo(0);
    }
  }, [fuentesFiltradas.length, indiceActivo]);

  const cargarEmisorasIdioma = useCallback(
    async (langCode) => {
      if (!evento || evento.esCanalTv || isFreeLocked) return [];
      const target = langCode === "ALL" ? "ALL" : normalizarIdioma(langCode);
      if (langFetchAbortRef.current) {
        try {
          langFetchAbortRef.current.abort();
        } catch {
          // ignorar
        }
      }
      const ctrl = new AbortController();
      langFetchAbortRef.current = ctrl;
      broadcasterFetchedLangsRef.current.add(target);
      setCargandoIdioma(target);
      try {
        const res = await resolveLanguageBroadcasters(evento, target, {
          signal: ctrl.signal,
          onRejectedHost,
          limitPerLang: target === "ALL" ? 2 : 4,
        });
        if (!ctrl.signal.aborted && Array.isArray(res) && res.length > 0) {
          setExtraBroadcasters((prev) => {
            const seen = new Set(prev.map((x) => x.rawUrl || x.url));
            const next = [...prev];
            for (const item of res) {
              const k = item.rawUrl || item.url;
              if (k && !seen.has(k)) {
                seen.add(k);
                next.push(item);
              }
            }
            return next;
          });
          setHlsError("");
        }
        return res;
      } catch {
        return [];
      } finally {
        if (!ctrl.signal.aborted) {
          setCargandoIdioma("");
        }
      }
    },
    [evento, isFreeLocked, onRejectedHost]
  );

  const seleccionarIdioma = useCallback(
    (langId) => {
      setIdiomaActivo(langId);
      wakeTvOsd();
      if (
        !evento?.esCanalTv &&
        langId !== "ALL" &&
        (conteoIdiomas[langId] || 0) === 0 &&
        !broadcasterFetchedLangsRef.current.has(langId)
      ) {
        cargarEmisorasIdioma(langId);
      }
    },
    [cargarEmisorasIdioma, conteoIdiomas, evento?.esCanalTv, wakeTvOsd]
  );

  const fuenteActiva = fuentesFiltradas[indiceActivo] || null;
  const fuenteBaseUrl = fuenteActiva?.url || "";

  useEffect(() => {
    if (fuentesFiltradas.length === 0) return;
    const current = fuentesFiltradas[indiceActivo];
    if (current && fallidosRef.current.has(current.url)) {
      const firstHealthyIdx = fuentesFiltradas.findIndex((s) => !fallidosRef.current.has(s.url));
      if (firstHealthyIdx !== -1 && firstHealthyIdx !== indiceActivo) {
        setAutoSkipAviso("");
        setHlsError("");
        setIndiceActivo(firstHealthyIdx);
      }
    }
  }, [fuentesFiltradas, indiceActivo]);

  const saltarASiguienteServidor = useCallback(
    (razon) => {
      limpiarWatchdog();
      if (!fuenteActiva) return;

      const nextSet = new Set(fallidosRef.current);
      nextSet.add(fuenteActiva.url);
      fallidosRef.current = nextSet;
      setFallidos(nextSet);

      const candidatesIdx = [];
      for (let i = 0; i < fuentesFiltradas.length; i += 1) {
        if (i !== indiceActivo && !nextSet.has(fuentesFiltradas[i].url)) {
          candidatesIdx.push(i);
        }
      }

      if (candidatesIdx.length > 0) {
        // Priorizar streams directos del partido antes que emisoras equivalentes, eligiendo aleatoriamente dentro del mismo bloque para esquivar bloqueos
        const directPool = candidatesIdx.filter((i) => !fuentesFiltradas[i].esCanalEquivalente);
        const pool = directPool.length > 0 ? directPool : candidatesIdx;
        const nextIdx = pool[Math.floor(Math.random() * pool.length)];
        const destino = fuentesFiltradas[nextIdx];
        const nombreDestino =
          destino.canal && destino.canal !== destino.proveedor
            ? destino.canal
            : destino.proveedor;
        setAutoSkipAviso(`${razon} · cambiando a ${nombreDestino}...`);
        setHlsError("");
        setReproduciendoConfirmado(false);
        setIndiceActivo(nextIdx);
        return;
      }

      const targetLang = idiomaActivo === "ALL" ? "ALL" : normalizarIdioma(idiomaActivo);
      if (!evento?.esCanalTv && !broadcasterFetchedLangsRef.current.has(targetLang)) {
        setAutoSkipAviso(
          `Buscando canales oficiales en ${targetLang === "ALL" ? "ES/AR/EN" : formatearIdioma(targetLang)}...`
        );
        cargarEmisorasIdioma(targetLang);
        return;
      }

      if (everConfirmedRef.current && autoCycleCountRef.current < 3 && fuentesFiltradas.length > 0) {
        autoCycleCountRef.current += 1;
        const altIdx = fuentesFiltradas.findIndex((_, idx) => idx !== indiceActivo);
        const destinoIdx = altIdx !== -1 ? altIdx : 0;
        const destino = fuentesFiltradas[destinoIdx];
        const nombreDestino =
          destino.canal && destino.canal !== destino.proveedor
            ? destino.canal
            : destino.proveedor;
        const resetSet = fuentesFiltradas.length > 1 ? new Set([fuenteActiva.url]) : new Set();
        fallidosRef.current = resetSet;
        setFallidos(resetSet);
        setAutoSkipAviso(`${razon} · reconectando con ${nombreDestino}...`);
        setHlsError("");
        setReproduciendoConfirmado(false);
        if (destinoIdx === indiceActivo) {
          setReintentoNonce((n) => n + 1);
        } else {
          setIndiceActivo(destinoIdx);
        }
        return;
      }

      setAutoSkipAviso("");
      setHlsError(
        "Los espejos activos en este idioma están bloqueados temporalmente. Cambia de idioma en Ajustes (⚙️) o reintenta."
      );
    },
    [cargarEmisorasIdioma, evento?.esCanalTv, fuenteActiva, fuentesFiltradas, idiomaActivo, indiceActivo, limpiarWatchdog]
  );

  useEffect(() => {
    limpiarWatchdog();
    if (hlsRef.current) {
      try {
        hlsRef.current.destroy();
      } catch {
        // ignorar
      }
      hlsRef.current = null;
    }
    setHlsError("");
    setStreamClass(fuenteActiva?.streamClass || "");
    setReproduciendoConfirmado(false);
    setNivelesCalidad([]);
    setNivelCalidad(-1);
    setResolucionEnVivo("");

    if (!evento || !fuenteActiva || isFreeLocked) {
      return undefined;
    }

    const video = videoRef.current;
    if (!video) return undefined;

    let cancelado = false;
    let hasPlayedHere = false;
    let lastVideoTime = Number(video.currentTime || 0);
    let lastProgressAt = Date.now();
    let softRecoveryTried = false;
    let softRecoveringMsg = false;

    const initialWatchdogMs =
      fuentesFiltradas.length <= 1 ? 9000 : FAILOVER_TIMEOUT_MS;

    watchdogRef.current = setTimeout(() => {
      if (!cancelado) {
        saltarASiguienteServidor("Espejo sin respuesta");
      }
    }, initialWatchdogMs);

    const marcarReproduciendo = () => {
      if (cancelado) return;
      limpiarWatchdog();
      hasPlayedHere = true;
      everConfirmedRef.current = true;
      autoCycleCountRef.current = 0;
      lastVideoTime = Number(video.currentTime || 0);
      lastProgressAt = Date.now();
      softRecoveryTried = false;
      softRecoveringMsg = false;
      setReproduciendoConfirmado(true);
      setReproduciendo(!video.paused);
      setHlsError("");
      setAutoSkipAviso("");
    };

    const marcarPausado = () => {
      if (cancelado) return;
      if (video.paused) {
        setReproduciendo(false);
      }
    };

    const actualizarResolucionVideo = () => {
      if (cancelado || !video.videoWidth || !video.videoHeight) return;
      setResolucionEnVivo(`${video.videoWidth}x${video.videoHeight}`);
    };

    const intentarPlayDirecto = () => {
      if (cancelado || !reproduciendoIntentRef.current) return;
      if (silenciadoManualRef.current) {
        video.muted = true;
      } else if (!autoMutedByPolicyRef.current) {
        video.muted = false;
      }
      const playAttempt = video.play();
      if (playAttempt && typeof playAttempt.then === "function") {
        playAttempt
          .then(() => {
            if (!cancelado) setReproduciendo(true);
          })
          .catch(() => {
            if (cancelado) return;
            if (!video.muted && !silenciadoManualRef.current) {
              autoMutedByPolicyRef.current = true;
              video.muted = true;
              setSilenciado(true);
              const mutedAttempt = video.play();
              if (mutedAttempt && typeof mutedAttempt.then === "function") {
                mutedAttempt
                  .then(() => {
                    if (!cancelado) setReproduciendo(true);
                  })
                  .catch(() => {
                    if (!cancelado) setReproduciendo(false);
                  });
              }
            } else {
              setReproduciendo(false);
            }
          });
      }
    };

    const intentarPlayAlTenerBuffer = () => {
      if (!cancelado && reproduciendoIntentRef.current && video.paused) {
        intentarPlayDirecto();
      }
    };

    const alTerminarDirecto = () => {
      if (!cancelado && reproduciendoIntentRef.current) {
        saltarASiguienteServidor("Emisión interrumpida");
      }
    };

    const antiCorteInterval = setInterval(() => {
      if (cancelado || !hasPlayedHere) return;
      if (!reproduciendoIntentRef.current || video.paused) {
        lastProgressAt = Date.now();
        lastVideoTime = Number(video.currentTime || 0);
        return;
      }
      const curTime = Number(video.currentTime || 0);
      if (curTime > lastVideoTime + 0.05) {
        lastVideoTime = curTime;
        lastProgressAt = Date.now();
        softRecoveryTried = false;
        if (softRecoveringMsg) {
          softRecoveringMsg = false;
          setAutoSkipAviso("");
        }
        return;
      }

      const frozenMs = Date.now() - lastProgressAt;
      if (frozenMs >= 4500 && !softRecoveryTried) {
        softRecoveryTried = true;
        softRecoveringMsg = true;
        setAutoSkipAviso("Estabilizando señal en directo...");
        if (hlsRef.current) {
          try {
            hlsRef.current.startLoad(-1);
            const livePos = hlsRef.current.liveSyncPosition;
            if (Number.isFinite(livePos) && livePos > curTime + 1) {
              video.currentTime = livePos;
            }
          } catch {
            // ignorar
          }
        }
        if (video.seekable && video.seekable.length > 0) {
          const liveEnd = video.seekable.end(video.seekable.length - 1);
          if (Number.isFinite(liveEnd) && liveEnd > curTime + 1.2) {
            try {
              video.currentTime = Math.max(0, liveEnd - 1.2);
            } catch {
              // ignorar
            }
          }
        }
        intentarPlayDirecto();
      } else if (frozenMs >= 9500) {
        clearInterval(antiCorteInterval);
        saltarASiguienteServidor("Corte detectado en directo");
      }
    }, 1500);

    video.addEventListener("playing", marcarReproduciendo);
    video.addEventListener("loadeddata", marcarReproduciendo);
    video.addEventListener("pause", marcarPausado);
    video.addEventListener("canplay", intentarPlayAlTenerBuffer);
    video.addEventListener("loadedmetadata", actualizarResolucionVideo);
    video.addEventListener("resize", actualizarResolucionVideo);
    video.addEventListener("ended", alTerminarDirecto);

    if (fuenteActiva.tipo === "html5") {
      activeHlsUrlRef.current = "";
      video.src = fuenteActiva.url;
      intentarPlayDirecto();
      const onError = () => {
        if (!cancelado) {
          saltarASiguienteServidor("Error en señal directa");
        }
      };
      video.addEventListener("error", onError);
      return () => {
        cancelado = true;
        clearInterval(antiCorteInterval);
        limpiarWatchdog();
        video.removeEventListener("playing", marcarReproduciendo);
        video.removeEventListener("loadeddata", marcarReproduciendo);
        video.removeEventListener("pause", marcarPausado);
        video.removeEventListener("canplay", intentarPlayAlTenerBuffer);
        video.removeEventListener("loadedmetadata", actualizarResolucionVideo);
        video.removeEventListener("resize", actualizarResolucionVideo);
        video.removeEventListener("ended", alTerminarDirecto);
        video.removeEventListener("error", onError);
        video.pause();
        video.removeAttribute("src");
        video.load();
      };
    }

    const streamUrl = normalizarHlsRelativa(fuenteActiva.url, hlsFullMode);
    activeHlsUrlRef.current = streamUrl;

    import("hls.js")
      .then((mod) => {
        if (cancelado) return;
        const Hls = mod?.default || mod;
        if (Hls && Hls.isSupported()) {
          const lowMem = isLowResourceDevice();
          const hls = new Hls({
            enableWorker: !lowMem,
            lowLatencyMode: true,
            capLevelToPlayerSize: false,
            startLevel: -1,
            maxBufferLength: lowMem ? 20 : 34,
            maxMaxBufferLength: lowMem ? 36 : 64,
            backBufferLength: lowMem ? 15 : 30,
            maxBufferHole: 0.8,
            nudgeOffset: 0.25,
            nudgeMaxRetry: 5,
            manifestLoadingTimeOut: 6000,
            manifestLoadingMaxRetry: 3,
            manifestLoadingRetryDelay: 600,
            levelLoadingTimeOut: 6000,
            levelLoadingMaxRetry: 3,
            levelLoadingRetryDelay: 600,
            fragLoadingTimeOut: 6000,
            fragLoadingMaxRetry: 4,
            fragLoadingRetryDelay: 600,
          });
          hlsRef.current = hls;

          let recoveredMedia = false;
          let networkRecoveries = 0;

          hls.loadSource(streamUrl);
          hls.attachMedia(video);

          hls.on(Hls.Events.MANIFEST_LOADED, (_, data) => {
            if (cancelado) return;
            const cls = data?.networkDetails?.getResponseHeader?.("X-BM-Stream-Class");
            if (cls) setStreamClass(cls);
          });

          hls.on(Hls.Events.MANIFEST_PARSED, (_, data) => {
            if (cancelado) return;
            limpiarWatchdog();
            watchdogRef.current = setTimeout(() => {
              if (!cancelado) {
                saltarASiguienteServidor("El flujo tardó demasiado");
              }
            }, 8000);
            const parsedLevels = Array.isArray(data?.levels)
              ? data.levels
                  .map((lvl, idx) => ({
                    index: idx,
                    width: lvl.width || 0,
                    height: lvl.height || 0,
                    bitrate: lvl.bitrate || 0,
                    label: lvl.height
                      ? `${lvl.height}p`
                      : lvl.bitrate
                      ? `${Math.round(lvl.bitrate / 1000)} kbps`
                      : `Calidad ${idx + 1}`,
                  }))
                  .sort((a, b) => b.height - a.height || b.bitrate - a.bitrate)
              : [];
            setNivelesCalidad(parsedLevels);
            if (parsedLevels.length > 0) {
              const topLevel = parsedLevels[0];
              if (parsedLevels.length > 1) {
                hls.startLevel = topLevel.index;
                hls.currentLevel = topLevel.index;
                hls.nextLevel = topLevel.index;
                setNivelCalidad(topLevel.index);
              } else {
                setNivelCalidad(-1);
              }
              if (topLevel.width > 0 && topLevel.height > 0) {
                setResolucionEnVivo(`${topLevel.width}x${topLevel.height}`);
              }
            } else {
              setNivelCalidad(-1);
            }
            intentarPlayDirecto();
          });

          hls.on(Hls.Events.FRAG_BUFFERED, () => {
            networkRecoveries = 0;
            intentarPlayAlTenerBuffer();
          });

          hls.on(Hls.Events.LEVEL_SWITCHED, (_, data) => {
            if (cancelado) return;
            const lvl = hls.levels?.[data?.level];
            if (lvl?.width && lvl?.height) {
              setResolucionEnVivo(`${lvl.width}x${lvl.height}`);
            }
          });

          hls.on(Hls.Events.ERROR, (_, data) => {
            if (cancelado || !data.fatal) return;

            if (data?.response?.code === 403) {
              let rejectedHost = "";
              let message = "Host bloqueado (403)";
              try {
                const rawBody =
                  typeof data.response.data === "string"
                    ? data.response.data
                    : data.networkDetails?.responseText || "";
                const parsed = JSON.parse(rawBody);
                if (parsed?.rejectedHost) rejectedHost = String(parsed.rejectedHost);
                if (parsed?.error) message = String(parsed.error);
              } catch {
                // ignorar si no es JSON
              }
              if (rejectedHost) {
                onRejectedHost?.({ rejectedHost, message });
              }
            }

            if (
              data.type === Hls.ErrorTypes.NETWORK_ERROR &&
              !hlsFullMode &&
              activeHlsUrlRef.current &&
              !activeHlsUrlRef.current.includes("full=1")
            ) {
              setHlsFullMode(true);
              setAutoSkipAviso("Optimizando ruta sin bloqueos...");
              return;
            }

            if (data.type === Hls.ErrorTypes.NETWORK_ERROR && hasPlayedHere && networkRecoveries < 2) {
              networkRecoveries += 1;
              setAutoSkipAviso("Reconectando señal en directo...");
              hls.startLoad(-1);
              return;
            }

            if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !recoveredMedia) {
              recoveredMedia = true;
              hls.recoverMediaError();
              return;
            }

            hls.destroy();
            hlsRef.current = null;
            saltarASiguienteServidor("Señal bloqueada");
          });
          return;
        }

        if (video.canPlayType("application/vnd.apple.mpegurl")) {
          video.src = streamUrl;
          intentarPlayDirecto();
          const handleNativeError = () => {
            if (!cancelado) {
              saltarASiguienteServidor("Flujo HLS no respondió");
            }
          };
          video.addEventListener("error", handleNativeError);
          return;
        }

        limpiarWatchdog();
        setHlsError("Tu navegador no soporta reproducción HLS.");
      })
      .catch(() => {
        if (!cancelado) {
          limpiarWatchdog();
          setHlsError("No se pudo iniciar el motor de vídeo.");
        }
      });

    return () => {
      cancelado = true;
      clearInterval(antiCorteInterval);
      limpiarWatchdog();
      video.removeEventListener("playing", marcarReproduciendo);
      video.removeEventListener("loadeddata", marcarReproduciendo);
      video.removeEventListener("pause", marcarPausado);
      video.removeEventListener("canplay", intentarPlayAlTenerBuffer);
      video.removeEventListener("loadedmetadata", actualizarResolucionVideo);
      video.removeEventListener("resize", actualizarResolucionVideo);
      video.removeEventListener("ended", alTerminarDirecto);
      if (hlsRef.current) {
        try {
          hlsRef.current.destroy();
        } catch {
          // ignorar
        }
        hlsRef.current = null;
      }
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
  }, [
    evento,
    fuenteActiva,
    hlsFullMode,
    reintentoNonce,
    limpiarWatchdog,
    onRejectedHost,
    saltarASiguienteServidor,
    isFreeLocked,
    fuentesFiltradas.length,
  ]);

  useEffect(() => {
    const needsFull = Boolean(
      fuenteActiva?.forceFullProxy || /^http:\/\//i.test(fuenteActiva?.rawUrl || "")
    );
    setHlsFullMode(needsFull);
  }, [fuenteActiva?.forceFullProxy, fuenteActiva?.rawUrl, fuenteBaseUrl, evento?.id]);

  const toggleFullscreen = useCallback(() => {
    const target = playerContainerRef.current || videoRef.current;
    if (!target) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      target.requestFullscreen?.().catch(() => {});
    }
    wakeTvOsd();
  }, [wakeTvOsd]);

  useEffect(() => {
    if ((!modoTv && !zappingMode) || !evento || (!fuenteActiva && !zappingMode) || autoFullscreenDoneRef.current) {
      return;
    }
    autoFullscreenDoneRef.current = true;
    const container = playerContainerRef.current;
    if (container && !document.fullscreenElement && typeof container.requestFullscreen === "function") {
      container.requestFullscreen().catch(() => {});
    }
    wakeTvOsd();
  }, [evento, fuenteActiva, modoTv, wakeTvOsd, zappingMode]);

  const restaurarSonidoSiAutoMute = useCallback(() => {
    if (!autoMutedByPolicyRef.current || silenciadoManualRef.current) return;
    autoMutedByPolicyRef.current = false;
    const video = videoRef.current;
    if (video) {
      video.muted = false;
    }
    setSilenciado(false);
  }, []);

  const togglePlayPause = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    restaurarSonidoSiAutoMute();
    if (video.paused) {
      reproduciendoIntentRef.current = true;
      const pauseMs = pausedAtRef.current ? Date.now() - pausedAtRef.current : 0;
      pausedAtRef.current = 0;

      if (hlsRef.current) {
        const hls = hlsRef.current;
        const livePos = hls.liveSyncPosition;
        const gapBehind = Number.isFinite(livePos) ? livePos - video.currentTime : pauseMs / 1000;
        if (pauseMs > 20000 || gapBehind > 25) {
          try {
            if (activeHlsUrlRef.current) {
              hls.stopLoad();
              hls.loadSource(activeHlsUrlRef.current);
            } else {
              hls.startLoad(-1);
            }
          } catch {
            hls.startLoad(-1);
          }
        } else {
          try {
            hls.startLoad(-1);
          } catch {
            // ignorar
          }
          if (Number.isFinite(livePos) && livePos > video.currentTime + 1) {
            try {
              video.currentTime = livePos;
            } catch {
              // ignorar
            }
          } else if (video.seekable && video.seekable.length > 0) {
            const liveEnd = video.seekable.end(video.seekable.length - 1);
            if (Number.isFinite(liveEnd) && liveEnd > video.currentTime + 1.5) {
              try {
                video.currentTime = Math.max(0, liveEnd - 1.5);
              } catch {
                // ignorar
              }
            }
          }
        }
      } else if (video.seekable && video.seekable.length > 0) {
        const liveEnd = video.seekable.end(video.seekable.length - 1);
        if (Number.isFinite(liveEnd) && liveEnd > video.currentTime + 1.5) {
          try {
            video.currentTime = Math.max(0, liveEnd - 1.5);
          } catch {
            // ignorar
          }
        }
      }

      const playRes = video.play();
      if (playRes && typeof playRes.then === "function") {
        playRes
          .then(() => setReproduciendo(true))
          .catch(() => {
            if (!silenciadoManualRef.current) {
              autoMutedByPolicyRef.current = true;
              video.muted = true;
              setSilenciado(true);
              video.play().then(() => setReproduciendo(true)).catch(() => setReproduciendo(false));
            } else {
              setReproduciendo(false);
            }
          });
      } else {
        setReproduciendo(true);
      }
    } else {
      reproduciendoIntentRef.current = false;
      pausedAtRef.current = Date.now();
      limpiarWatchdog();
      video.pause();
      setReproduciendo(false);
    }
    wakeTvOsd();
  }, [limpiarWatchdog, restaurarSonidoSiAutoMute, wakeTvOsd]);

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    const nextMuted = !video.muted;
    video.muted = nextMuted;
    autoMutedByPolicyRef.current = false;
    silenciadoManualRef.current = nextMuted;
    setSilenciado(nextMuted);
    wakeTvOsd();
  }, [wakeTvOsd]);

  const irAnteriorFuenteOCanal = useCallback(() => {
    wakeTvOsd();
    if (fuentesFiltradas.length > 1) {
      setAutoSkipAviso("");
      setHlsError("");
      setIndiceActivo((prev) => (prev - 1 + fuentesFiltradas.length) % fuentesFiltradas.length);
      return;
    }
    if (evento?.esCanalTv && onPrevChannel) {
      onPrevChannel();
    }
  }, [evento?.esCanalTv, fuentesFiltradas.length, onPrevChannel, wakeTvOsd]);

  const irSiguienteFuenteOCanal = useCallback(() => {
    wakeTvOsd();
    if (fuentesFiltradas.length > 1) {
      setAutoSkipAviso("");
      setHlsError("");
      setIndiceActivo((prev) => (prev + 1) % fuentesFiltradas.length);
      return;
    }
    if (evento?.esCanalTv && onNextChannel) {
      onNextChannel();
    }
  }, [evento?.esCanalTv, fuentesFiltradas.length, onNextChannel, wakeTvOsd]);

  const seleccionarCalidad = useCallback(
    (levelIdx) => {
      setNivelCalidad(levelIdx);
      if (hlsRef.current) {
        hlsRef.current.currentLevel = levelIdx;
        hlsRef.current.nextLevel = levelIdx;
      }
      wakeTvOsd();
    },
    [wakeTvOsd]
  );

  useEffect(() => {
    if (!evento) return;
    updateModalHandlers({
      zappingMode: Boolean(zappingMode),
      onPrevChannel,
      onNextChannel,
      onBack: (opts) => {
        if (settingsOpen) {
          setSettingsOpen(false);
          return;
        }
        if (typeof document !== "undefined") {
          if (document.pointerLockElement && document.exitPointerLock) {
            try {
              document.exitPointerLock();
            } catch {
              // ignorar
            }
          }
          if (document.fullscreenElement) {
            document.exitFullscreen?.().catch(() => {});
          }
        }
        liberarRecursosMedia();
        onClose?.(opts);
      },
      onPlayPause: togglePlayPause,
      onToggleMute: toggleMute,
      onToggleFullscreen: toggleFullscreen,
      onRemoteActivity: wakeTvOsd,
      onUserGesture: restaurarSonidoSiAutoMute,
      onPrevServer: irAnteriorFuenteOCanal,
      onNextServer: irSiguienteFuenteOCanal,
    });
  }, [
    evento,
    irAnteriorFuenteOCanal,
    irSiguienteFuenteOCanal,
    liberarRecursosMedia,
    onClose,
    onNextChannel,
    onPrevChannel,
    restaurarSonidoSiAutoMute,
    settingsOpen,
    toggleFullscreen,
    toggleMute,
    togglePlayPause,
    wakeTvOsd,
    zappingMode,
  ]);

  if (!evento) return null;

  const tituloEvento = evento.visitante
    ? `${evento.local} vs ${evento.visitante}`
    : evento.local;
  const enDirecto = evento.estado === "EN DIRECTO";

  const togglePip = () => {
    const video = videoRef.current;
    if (!video || !document.pictureInPictureEnabled) return;
    if (document.pictureInPictureElement) {
      document.exitPictureInPicture().catch(() => {});
    } else {
      video.requestPictureInPicture?.().catch(() => {});
    }
    wakeTvOsd();
  };

  const channelLabelNum = channelNumber > 0 ? `CH ${String(channelNumber).padStart(2, "0")}` : "";
  const activeChannelName = fuenteActiva
    ? fuenteActiva.canal && fuenteActiva.canal !== fuenteActiva.proveedor
      ? fuenteActiva.canal
      : fuenteActiva.proveedor
    : evento.liga;
  const activeResolutionText = resolucionEnVivo
    ? `${
        Number(resolucionEnVivo.split("x")[1] || 0) >= 1080
          ? "1080p"
          : Number(resolucionEnVivo.split("x")[1] || 0) >= 720
          ? "720p"
          : fuenteActiva?.calidad || "HD"
      }`
    : fuenteActiva?.calidad || "HD";

  const showControlsBar =
    tvOsdVisible ||
    settingsOpen ||
    !reproduciendo ||
    Boolean(hlsError) ||
    !reproduciendoConfirmado;

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center ${
        zappingMode ? "bg-black p-0" : "bg-black/85 p-3 sm:p-6 backdrop-blur-sm"
      }`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="stream-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div
        data-modal-content="true"
        className={`flex flex-col overflow-hidden bg-[#0B0F17] ${
          zappingMode
            ? "h-screen w-screen max-w-none rounded-none border-0 bg-black"
            : "max-h-[94vh] w-full max-w-5xl rounded-2xl border border-white/10 shadow-2xl"
        }`}
      >
        {!zappingMode && (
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

            <div className="flex shrink-0 items-center gap-2">
              {onOpenAccount && (
                <button
                  type="button"
                  data-focusable="true"
                  onClick={onOpenAccount}
                  className={`inline-flex h-10 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-xs font-bold tabular-nums transition-colors ${
                    hasUnlimitedAccess
                      ? "border-emerald-400/40 bg-emerald-400/15 text-emerald-300 hover:bg-emerald-400/25"
                      : "border-amber-400/35 bg-amber-400/10 text-amber-300 hover:bg-amber-400/20"
                  }`}
                >
                  {hasUnlimitedAccess ? (
                    <>
                      <Crown className="h-3.5 w-3.5" />
                      <span>{tierLabel}</span>
                    </>
                  ) : (
                    <span>
                      Gratis ·{" "}
                      {isFreeLocked
                        ? `Espera ${formatMmSs(freeCooldownLeftSec)}`
                        : formatMmSs(freeRemainingSec)}
                    </span>
                  )}
                </button>
              )}

              <button
                type="button"
                data-focusable="true"
                data-autofocus="true"
                onClick={handleClose}
                aria-label="Cerrar reproductor"
                className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-[#141A24] text-zinc-300 transition-colors hover:border-white/25 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>
        )}

        <div className={zappingMode ? "flex-1 overflow-hidden p-0" : "flex-1 overflow-y-auto p-4 sm:p-6"}>
          {!evento.esCanalTv && !zappingMode && (
            <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2.5">
              <div
                role="group"
                aria-label="Elegir idioma de transmisión"
                className="flex flex-wrap items-center gap-1 rounded-lg border border-white/8 bg-[#10151E] p-1"
              >
                {[
                  { id: "ALL", label: `Todos (${conteoIdiomas.ALL})` },
                  { id: "ES", label: `Español (${conteoIdiomas.ES})` },
                  { id: "AR", label: `Árabe (${conteoIdiomas.AR})` },
                  { id: "EN", label: `Inglés (${conteoIdiomas.EN})` },
                ].map((tab) => {
                  const activo = idiomaActivo === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      data-focusable="true"
                      onClick={() => seleccionarIdioma(tab.id)}
                      className={`min-h-[36px] cursor-pointer whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold tabular-nums transition-colors ${
                        activo
                          ? "bg-white text-zinc-950"
                          : "text-zinc-300 hover:bg-white/5 hover:text-white"
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {onRetry && (
                <button
                  type="button"
                  data-focusable="true"
                  onClick={() => onRetry(evento)}
                  disabled={cargando}
                  className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-[#141A24] px-3 py-1.5 text-xs font-semibold text-zinc-200 transition-colors hover:border-white/25 hover:text-white disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${cargando ? "animate-spin" : ""}`} />
                  Actualizar señales
                </button>
              )}
            </div>
          )}

          {autoSkipAviso && (
            <div className="mb-3 flex items-center gap-2 rounded-lg border border-emerald-400/25 bg-emerald-400/10 px-3.5 py-2 text-xs text-emerald-200">
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-emerald-300" />
              <span>{autoSkipAviso}</span>
            </div>
          )}

          {/* Reproductor Propio 100% HTML5/HLS Limpio Sin Anuncios + Menú Engranaje */}
          <div
            ref={playerContainerRef}
            tabIndex={zappingMode ? -1 : undefined}
            data-zapping-stage={zappingMode ? "true" : undefined}
            data-tv-player-viewport="true"
            onMouseMove={(e) => {
              const prev = lastMousePosRef.current;
              if (prev.x >= 0 && Math.abs(e.clientX - prev.x) < 10 && Math.abs(e.clientY - prev.y) < 10) {
                return;
              }
              lastMousePosRef.current = { x: e.clientX, y: e.clientY };
              wakeTvOsd();
            }}
            onPointerDown={restaurarSonidoSiAutoMute}
            onClick={(e) => {
              restaurarSonidoSiAutoMute();
              if (e.target.closest("button") || e.target.closest('[data-settings-popover="true"]')) {
                return;
              }
              if (settingsOpen) {
                setSettingsOpen(false);
                wakeTvOsd();
                return;
              }
              wakeTvOsd();
              if (zappingMode) {
                if ((modoTv || detectTvUserAgent()) && playerContainerRef.current?.requestPointerLock) {
                  try {
                    Promise.resolve(playerContainerRef.current.requestPointerLock()).catch(() => {});
                  } catch {
                    // ignorar
                  }
                }
                return;
              }
              if (fuenteActiva && !hlsError) {
                togglePlayPause();
              }
            }}
            onDoubleClick={(e) => {
              if (e.target.closest("button") || e.target.closest('[data-settings-popover="true"]')) {
                return;
              }
              if (!zappingMode && fuenteActiva) {
                toggleFullscreen();
              }
            }}
            className={
              zappingMode
                ? "relative h-full w-full overflow-hidden bg-black outline-none"
                : "relative aspect-video w-full overflow-hidden rounded-xl border border-white/10 bg-black"
            }
          >
            {zappingMode && (
              <span
                aria-hidden="true"
                className="pointer-events-none select-none absolute left-4 top-4 z-20 font-display text-xl font-extrabold tracking-[0.18em] text-red-600 drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)] sm:left-6 sm:top-5 sm:text-3xl"
              >
                BYHACHLAF
              </span>
            )}
            {zappingMode && !hasUnlimitedAccess && !isFreeLocked && (
              <div className="pointer-events-none select-none absolute right-4 top-4 z-20 rounded-md border border-amber-400/35 bg-black/75 px-2.5 py-1 font-mono text-xs font-bold text-amber-300 tabular-nums sm:right-6 sm:top-5">
                Gratis · {formatMmSs(freeRemainingSec)}
              </div>
            )}

            {isFreeLocked ? (
              <div className="absolute inset-0 z-40 flex flex-col items-center justify-center gap-4 bg-[#070A0F]/96 px-6 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-400/35 bg-amber-400/10 text-amber-300">
                  <Lock className="h-7 w-7" />
                </div>
                <div className="max-w-md space-y-1.5">
                  <h3 className="font-display text-xl font-extrabold text-white sm:text-2xl">
                    Límite gratuito de 10 minutos alcanzado
                  </h3>
                  <p className="text-xs leading-relaxed text-zinc-400 sm:text-sm">
                    Las cuentas sin suscripción hacen una pausa de 1 minuto cada 10 minutos en partidos y Canales TV.
                  </p>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#10151E] px-6 py-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Podrás continuar en
                  </p>
                  <p className="mt-0.5 font-mono text-3xl font-extrabold text-amber-400 tabular-nums">
                    {formatMmSs(freeCooldownLeftSec)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  {onOpenAccount && (
                    <button
                      type="button"
                      data-focusable="true"
                      onClick={() => {
                        if (typeof document !== "undefined" && document.fullscreenElement) {
                          document.exitFullscreen?.().catch(() => {});
                        }
                        onOpenAccount();
                      }}
                      className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg bg-white px-4 py-2 text-xs font-extrabold text-zinc-950 transition-colors hover:bg-zinc-200"
                    >
                      <Crown className="h-4 w-4" />
                      Entrar / Cuenta Premium
                    </button>
                  )}
                  {onOpenVipCode && (
                    <button
                      type="button"
                      data-focusable="true"
                      onClick={() => {
                        if (typeof document !== "undefined" && document.fullscreenElement) {
                          document.exitFullscreen?.().catch(() => {});
                        }
                        onOpenVipCode();
                      }}
                      className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg bg-emerald-400 px-4 py-2 text-xs font-extrabold text-zinc-950 transition-colors hover:bg-emerald-300"
                    >
                      <KeyRound className="h-4 w-4" />
                      Poner código familiar
                    </button>
                  )}
                  <button
                    type="button"
                    data-focusable="true"
                    onClick={handleClose}
                    className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border border-white/15 bg-[#141A24] px-4 py-2 text-xs font-bold text-zinc-200 hover:border-white/30 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                    {zappingMode ? "Salir canales" : "Cerrar"}
                  </button>
                </div>
              </div>
            ) : (cargando && fuentesCombinadas.length === 0) || Boolean(cargandoIdioma && fuentesFiltradas.length === 0) ? (
              <div className="flex h-full w-full flex-col items-center justify-center gap-3 px-6 text-center">
                <Loader2 className="h-8 w-8 animate-spin text-emerald-400" />
                <div>
                  <p className="text-sm font-semibold text-white">
                    {zappingMode
                      ? `Sintonizando ${channelLabelNum ? `${channelLabelNum} · ` : ""}${tituloEvento}`
                      : cargandoIdioma
                      ? `Cargando emisoras oficiales en ${formatearIdioma(cargandoIdioma)}...`
                      : "Extrayendo señal de vídeo limpia sin anuncios"}
                  </p>
                  <p className="mt-1 text-xs text-zinc-400">
                    {zappingMode
                      ? "Conectando flujo en directo · Pulsa Arriba o Abajo en el mando para cambiar de canal"
                      : "Filtrando bloqueos y verificando flujos directos en Español, Árabe e Inglés..."}
                  </p>
                </div>
              </div>
            ) : fuenteActiva ? (
              <>
                <video
                  ref={videoRef}
                  tabIndex={-1}
                  disablePictureInPicture={zappingMode}
                  playsInline
                  autoPlay
                  onPlay={() => setReproduciendo(true)}
                  onPause={() => setReproduciendo(false)}
                  className={`h-full w-full bg-black object-contain ${
                    zappingMode ? "pointer-events-none" : ""
                  }`}
                />

                {!reproduciendoConfirmado && !hlsError && (
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/45">
                    <Loader2 className="h-7 w-7 animate-spin text-emerald-400" />
                    <span className="rounded-md bg-black/80 px-3 py-1 text-xs font-medium text-zinc-200">
                      Conectando vídeo puro · {activeChannelName}
                    </span>
                  </div>
                )}

                {hlsError && (
                  <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-black/92 p-6 text-center">
                    <AlertCircle className="h-8 w-8 text-amber-400" />
                    <p className="max-w-md text-sm text-zinc-200">{hlsError}</p>
                    <div className="flex flex-wrap justify-center gap-2">
                      <button
                        type="button"
                        data-focusable="true"
                        onClick={() => {
                          fallidosRef.current = new Set();
                          setFallidos(new Set());
                          setHlsError("");
                          setReintentoNonce((n) => n + 1);
                        }}
                        className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg bg-white px-4 py-2 text-xs font-bold text-zinc-950 transition-colors hover:bg-zinc-200"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Reintentar espejo
                      </button>
                      {!evento.esCanalTv && (
                        <>
                          <button
                            type="button"
                            data-focusable="true"
                            onClick={() => cargarEmisorasIdioma(idiomaActivo === "ALL" ? "AR" : idiomaActivo)}
                            className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border border-emerald-400/35 bg-emerald-400/15 px-4 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-400/25"
                          >
                            Buscar emisoras oficiales
                          </button>
                          <button
                            type="button"
                            data-focusable="true"
                            onClick={() => setSettingsOpen(true)}
                            className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-lg border border-white/20 bg-[#141A24] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E2636]"
                          >
                            <Settings className="h-4 w-4" />
                            Ajustes
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-3 px-6 text-center">
                <Tv className="h-9 w-9 text-zinc-500" />
                <div className="max-w-md">
                  <p className="text-sm font-semibold text-white">
                    {idiomaActivo !== "ALL"
                      ? `Sin flujo directo en ${formatearIdioma(idiomaActivo)} todavía`
                      : "Sin flujos de vídeo verificados todavía"}
                  </p>
                  <p className="mt-1 text-xs text-zinc-400">
                    Puedes cargar las emisoras oficiales equivalentes (beIN Sports, Movistar, DAZN, SSC, Sky) o cambiar de idioma en Ajustes.
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  {!evento.esCanalTv && idiomaActivo !== "ALL" && (
                    <button
                      type="button"
                      data-focusable="true"
                      onClick={() => cargarEmisorasIdioma(idiomaActivo)}
                      className="min-h-[44px] cursor-pointer rounded-lg bg-emerald-400 px-4 py-2 text-xs font-extrabold text-zinc-950 transition-colors hover:bg-emerald-300"
                    >
                      Cargar canales en {formatearIdioma(idiomaActivo)}
                    </button>
                  )}
                  {idiomaActivo !== "ALL" && fuentesCombinadas.length > 0 && (
                    <button
                      type="button"
                      data-focusable="true"
                      onClick={() => seleccionarIdioma("ALL")}
                      className="min-h-[44px] cursor-pointer rounded-lg border border-white/20 bg-[#141A24] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E2636]"
                    >
                      Ver todos ({fuentesCombinadas.length})
                    </button>
                  )}
                  {onRetry && (
                    <button
                      type="button"
                      data-focusable="true"
                      onClick={() => onRetry(evento)}
                      className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border border-white/20 bg-[#141A24] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E2636]"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Reintentar extracción
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Menú desplegable del Icono de Engranaje (Idioma · Canal · Calidad) */}
            {settingsOpen && !isFreeLocked && (
              <div
                data-settings-popover="true"
                onClick={(e) => e.stopPropagation()}
                className="absolute bottom-16 right-3 z-40 max-h-[75%] w-[min(92vw,340px)] overflow-y-auto rounded-xl border border-white/15 bg-[#0F1520]/95 p-3.5 text-left shadow-2xl backdrop-blur-md sm:right-5 sm:bottom-20"
              >
                <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-2">
                  <span className="text-xs font-bold tracking-wide text-white">
                    Ajustes de emisión
                  </span>
                  <button
                    type="button"
                    data-focusable="true"
                    onClick={() => setSettingsOpen(false)}
                    aria-label="Cerrar ajustes"
                    className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-zinc-400 hover:bg-white/10 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {!evento.esCanalTv && (
                  <div className="mb-3.5">
                    <p className="mb-1.5 text-[11px] font-semibold text-zinc-400">
                      Idioma de comentarios
                    </p>
                    <div className="grid grid-cols-2 gap-1.5">
                      {[
                        { id: "ALL", label: "Todos", count: conteoIdiomas.ALL },
                        { id: "ES", label: "Español", count: conteoIdiomas.ES },
                        { id: "AR", label: "Árabe", count: conteoIdiomas.AR },
                        { id: "EN", label: "Inglés", count: conteoIdiomas.EN },
                      ].map((opt) => {
                        const active = idiomaActivo === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            data-focusable="true"
                            onClick={() => seleccionarIdioma(opt.id)}
                            className={`flex min-h-[38px] cursor-pointer items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs font-semibold tabular-nums transition-colors ${
                              active
                                ? "border-white bg-white text-zinc-950"
                                : "border-white/10 bg-[#151D2B] text-zinc-200 hover:border-white/25"
                            }`}
                          >
                            <span>{opt.label}</span>
                            <span className={active ? "text-zinc-700" : "text-zinc-400"}>
                              {opt.count}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {nivelesCalidad.length > 0 && (
                  <div className="mb-3.5">
                    <p className="mb-1.5 text-[11px] font-semibold text-zinc-400">
                      Calidad de vídeo
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        data-focusable="true"
                        onClick={() => seleccionarCalidad(-1)}
                        className={`min-h-[34px] cursor-pointer rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors ${
                          nivelCalidad === -1
                            ? "border-emerald-400 bg-emerald-400 text-zinc-950"
                            : "border-white/10 bg-[#151D2B] text-zinc-200 hover:border-white/25"
                        }`}
                      >
                        Auto
                      </button>
                      {nivelesCalidad.map((lvl) => {
                        const active = nivelCalidad === lvl.index;
                        return (
                          <button
                            key={lvl.index}
                            type="button"
                            data-focusable="true"
                            onClick={() => seleccionarCalidad(lvl.index)}
                            className={`min-h-[34px] cursor-pointer rounded-md border px-2.5 py-1 text-xs font-semibold tabular-nums transition-colors ${
                              active
                                ? "border-emerald-400 bg-emerald-400 text-zinc-950"
                                : "border-white/10 bg-[#151D2B] text-zinc-200 hover:border-white/25"
                            }`}
                          >
                            {lvl.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <p className="text-[11px] font-semibold text-zinc-400">
                      Canal / Espejo ({fuentesFiltradas.length})
                    </p>
                    {!evento.esCanalTv && (
                      <button
                        type="button"
                        data-focusable="true"
                        onClick={() =>
                          cargarEmisorasIdioma(idiomaActivo === "ALL" ? "ALL" : idiomaActivo)
                        }
                        disabled={Boolean(cargandoIdioma)}
                        className="cursor-pointer text-[11px] font-semibold text-emerald-400 hover:text-emerald-300 disabled:opacity-50"
                      >
                        {cargandoIdioma ? "Buscando..." : "+ Emisoras oficiales"}
                      </button>
                    )}
                  </div>
                  <div className="max-h-40 space-y-1 overflow-y-auto pr-1">
                    {fuentesFiltradas.map((src, idx) => {
                      const active = idx === indiceActivo;
                      const label =
                        src.canal && src.canal !== src.proveedor ? src.canal : src.proveedor;
                      return (
                        <button
                          key={`${src.proveedorId}-${src.url}-${idx}`}
                          type="button"
                          data-focusable="true"
                          onClick={() => {
                            setAutoSkipAviso("");
                            setHlsError("");
                            setIndiceActivo(idx);
                            setSettingsOpen(false);
                          }}
                          className={`flex min-h-[38px] w-full cursor-pointer items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors ${
                            active
                              ? "border-white/40 bg-white/15 font-bold text-white"
                              : "border-white/8 bg-[#151D2B] text-zinc-300 hover:border-white/20 hover:text-white"
                          }`}
                        >
                          <span className="truncate">{label}</span>
                          <span className="flex shrink-0 items-center gap-1.5 font-mono text-[11px] text-zinc-400 tabular-nums">
                            {src.calidad || "HD"} · {normalizarIdioma(src.idioma)}
                            {active && <Check className="h-3.5 w-3.5 text-emerald-400" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* Barra de Controles Propia (Escritorio, Táctil y Smart TV) */}
            {!isFreeLocked && (fuenteActiva || zappingMode) && showControlsBar && (
              <div
                data-tv-osd="true"
                onClick={(e) => e.stopPropagation()}
                className="absolute inset-x-0 bottom-0 z-30 bg-gradient-to-t from-black/95 via-black/75 to-transparent px-3 pb-3 pt-10 transition-opacity duration-150 sm:px-5 sm:pb-4"
              >
                {(zappingMode || modoTv || enPantallaCompleta) && (
                  <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-2 text-xs text-zinc-300">
                    <div className="flex min-w-0 items-baseline gap-2">
                      {channelLabelNum && (
                        <span className="shrink-0 font-mono text-sm font-bold text-amber-400 tabular-nums">
                          {channelLabelNum}
                          {channelTotal > 0 ? `/${channelTotal}` : ""}
                        </span>
                      )}
                      <span className="truncate font-display text-sm font-bold text-white sm:text-base">
                        {tituloEvento}
                      </span>
                      <span aria-hidden="true" className="text-zinc-500">
                        ·
                      </span>
                      <span className="hidden truncate text-xs text-zinc-300 sm:inline">
                        {activeChannelName}
                      </span>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {zappingMode && onPrevChannel && onNextChannel && (
                      <>
                        <button
                          type="button"
                          data-focusable="true"
                          data-tv-osd-first="true"
                          onClick={() => {
                            wakeTvOsd();
                            onPrevChannel();
                          }}
                          className="inline-flex min-h-[44px] cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg bg-white px-3.5 py-2 text-xs font-bold text-zinc-950"
                        >
                          ▲ Ant.
                        </button>
                        <button
                          type="button"
                          data-focusable="true"
                          onClick={() => {
                            wakeTvOsd();
                            onNextChannel();
                          }}
                          className="inline-flex min-h-[44px] cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg bg-white px-3.5 py-2 text-xs font-bold text-zinc-950"
                        >
                          ▼ Sig.
                        </button>
                      </>
                    )}

                    {fuenteActiva && (
                      <>
                        <button
                          type="button"
                          data-focusable="true"
                          data-tv-osd-first={!zappingMode ? "true" : undefined}
                          onClick={togglePlayPause}
                          aria-label={reproduciendo ? "Pausar" : "Reproducir"}
                          className="flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-lg bg-white/12 text-white transition-colors hover:bg-white/22"
                        >
                          {reproduciendo ? (
                            <Pause className="h-5 w-5" />
                          ) : (
                            <Play className="h-5 w-5 fill-current" />
                          )}
                        </button>

                        <button
                          type="button"
                          data-focusable="true"
                          onClick={toggleMute}
                          aria-label={silenciado ? "Activar sonido" : "Silenciar"}
                          className="flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-lg bg-white/10 text-white transition-colors hover:bg-white/20"
                        >
                          {silenciado ? (
                            <VolumeX className="h-5 w-5" />
                          ) : (
                            <Volume2 className="h-5 w-5" />
                          )}
                        </button>
                      </>
                    )}

                    {(fuentesFiltradas.length > 1 ||
                      (!zappingMode && evento.esCanalTv && (onPrevChannel || onNextChannel))) && (
                      <>
                        <button
                          type="button"
                          data-focusable="true"
                          onClick={irAnteriorFuenteOCanal}
                          aria-label={fuentesFiltradas.length > 1 ? "Espejo anterior" : "Canal anterior"}
                          className="flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-lg bg-white/10 text-white transition-colors hover:bg-white/20"
                        >
                          <ChevronLeft className="h-5 w-5" />
                        </button>
                        <button
                          type="button"
                          data-focusable="true"
                          onClick={irSiguienteFuenteOCanal}
                          aria-label={fuentesFiltradas.length > 1 ? "Siguiente espejo" : "Siguiente canal"}
                          className="flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-lg bg-white/10 text-white transition-colors hover:bg-white/20"
                        >
                          <ChevronRight className="h-5 w-5" />
                        </button>
                      </>
                    )}

                    <div className="hidden items-center gap-2 pl-1 text-xs text-zinc-200 sm:flex">
                      {enDirecto && (
                        <span className="inline-flex items-center gap-1 font-bold text-red-400">
                          <span className="h-1.5 w-1.5 rounded-full bg-red-500" />
                          DIRECTO
                        </span>
                      )}
                      <span className="max-w-[200px] truncate font-medium text-white">
                        {activeChannelName}
                      </span>
                      <span aria-hidden="true" className="text-zinc-500">
                        ·
                      </span>
                      <span className="font-mono font-semibold text-emerald-300 tabular-nums">
                        {activeResolutionText}
                      </span>
                      <span aria-hidden="true" className="text-zinc-500">
                        ·
                      </span>
                      <span className="font-mono text-zinc-300">
                        {normalizarIdioma(fuenteActiva?.idioma || "EN")}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {fuenteActiva && (
                      <button
                        type="button"
                        data-focusable="true"
                        onClick={() => {
                          setSettingsOpen((o) => !o);
                          wakeTvOsd();
                        }}
                        aria-expanded={settingsOpen}
                        aria-label="Ajustes de idioma, canal y calidad"
                        className={`flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-lg transition-colors ${
                          settingsOpen
                            ? "bg-white text-zinc-950"
                            : "bg-white/12 text-white hover:bg-white/22"
                        }`}
                      >
                        <Settings className="h-5 w-5" />
                      </button>
                    )}

                    {!zappingMode && fuenteActiva && typeof document !== "undefined" && document.pictureInPictureEnabled && (
                      <button
                        type="button"
                        data-focusable="true"
                        onClick={togglePip}
                        aria-label="Ventana flotante"
                        className="hidden min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-lg bg-white/10 text-white transition-colors hover:bg-white/20 sm:flex"
                      >
                        <PictureInPicture2 className="h-5 w-5" />
                      </button>
                    )}

                    <button
                      type="button"
                      data-focusable="true"
                      onClick={toggleFullscreen}
                      aria-label={enPantallaCompleta ? "Salir de pantalla completa" : "Pantalla completa"}
                      className="flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-lg bg-white/10 text-white transition-colors hover:bg-white/20"
                    >
                      {enPantallaCompleta ? (
                        <Minimize2 className="h-5 w-5" />
                      ) : (
                        <Maximize2 className="h-5 w-5" />
                      )}
                    </button>

                    {(zappingMode || modoTv || enPantallaCompleta) && (
                      <button
                        type="button"
                        data-focusable="true"
                        onClick={handleClose}
                        aria-label="Cerrar reproductor"
                        className="flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-lg border border-red-400/35 bg-red-500/25 text-red-100 hover:bg-red-500/40"
                      >
                        <X className="h-5 w-5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Resumen limpio de la señal activa fuera de zapping fullscreen */}
          {!zappingMode && fuenteActiva && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-b border-white/8 pb-3 text-xs text-zinc-300">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-white">{activeChannelName}</span>
                <span aria-hidden="true" className="text-zinc-600">
                  ·
                </span>
                <span className="font-mono font-bold text-emerald-400 tabular-nums">
                  {resolucionEnVivo ? `${activeResolutionText} (${resolucionEnVivo})` : activeResolutionText}
                </span>
                <span aria-hidden="true" className="text-zinc-600">
                  ·
                </span>
                <span>{formatearIdioma(fuenteActiva.idioma || "EN")}</span>
                {streamClass && (
                  <>
                    <span aria-hidden="true" className="text-zinc-600">
                      ·
                    </span>
                    <span className="font-mono text-[11px] text-zinc-400">
                      {streamClass === "C-drm" ? "Protegido" : "Vídeo puro"}
                    </span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-2">
                {fuentesFiltradas.length > 1 && (
                  <button
                    type="button"
                    data-focusable="true"
                    onClick={irSiguienteFuenteOCanal}
                    className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-[#141A24] px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:border-white/25 hover:text-white"
                  >
                    Siguiente espejo
                  </button>
                )}
                <button
                  type="button"
                  data-focusable="true"
                  onClick={() => setReintentoNonce((n) => n + 1)}
                  className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-[#141A24] px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:border-white/25 hover:text-white"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Recargar
                </button>
              </div>
            </div>
          )}

          {/* Selector rápido de canales y espejos verificados debajo del reproductor */}
          {!zappingMode && fuentesFiltradas.length > 0 && (
            <div className="mt-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-zinc-300">
                  Canales y espejos sin anuncios ({fuentesFiltradas.length})
                </h3>
                {(cargando || cargandoIdioma) && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-zinc-400">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Verificando flujos...
                  </span>
                )}
              </div>
              <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {fuentesFiltradas.map((src, idx) => {
                  const activa = idx === indiceActivo;
                  const estaCaido = fallidos.has(src.url);
                  const labelPrincipal =
                    src.canal && src.canal !== src.proveedor ? src.canal : src.proveedor;

                  return (
                    <button
                      key={`${src.proveedorId}-${src.url}-${idx}`}
                      type="button"
                      data-focusable="true"
                      onClick={() => {
                        setAutoSkipAviso("");
                        setHlsError("");
                        setIndiceActivo(idx);
                      }}
                      className={`flex min-h-[44px] cursor-pointer items-center justify-between gap-2 rounded-lg border px-3.5 py-2 text-left transition-colors ${
                        activa
                          ? "border-white bg-white text-zinc-950"
                          : estaCaido
                          ? "border-white/5 bg-[#0D1119] text-zinc-500 hover:border-white/15"
                          : "border-white/8 bg-[#121822] text-zinc-200 hover:border-white/20 hover:bg-[#171F2C]"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold">{labelPrincipal}</p>
                        <p
                          className={`mt-0.5 truncate text-[11px] tabular-nums ${
                            activa
                              ? "text-zinc-700"
                              : estaCaido
                              ? "text-zinc-600"
                              : "text-zinc-400"
                          }`}
                        >
                          {estaCaido ? "Sin respuesta" : src.esCanalEquivalente ? "Emisora oficial" : "Vídeo directo"} ·{" "}
                          {src.resolucionExacta || src.calidad || "HD"} · {normalizarIdioma(src.idioma)}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 font-mono text-[11px] font-semibold tabular-nums ${
                          activa
                            ? "text-zinc-950"
                            : estaCaido
                            ? "text-red-400/70"
                            : "text-emerald-400"
                        }`}
                      >
                        {src.calidad || "HD"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
