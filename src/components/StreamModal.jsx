import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Crown,
  ExternalLink,
  Focus,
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
  Tv,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { PROVEEDORES, buscarFuentesEvento, porDeporte } from "../providers/index.js";
import { probeHlsSource } from "../providers/_extractor.js";
import { TV_CHANNELS_24_7, checkRelayHealth, getRelayBaseUrl, resolverCanalTv24 } from "../services/tvChannels.js";
import {
  fetchProviderRanking,
  fetchWithTimeout,
  getWorkerOrigin,
  isLowResourceDevice,
} from "../utils/network.js";
import { detectTvUserAgent, updateModalHandlers } from "../utils/tv-nav.js";
import {
  VideoQualitySvgDefs,
  WebGlCasCanvas,
  formatEnhanceButtonLabel,
  getNextEnhanceMode,
  isFuente1080Candidate,
  loadEnhanceMode,
  parseStreamHeight,
  saveEnhanceMode,
  shouldAutoEnhance,
} from "./VideoEnhancer.jsx";

const FAILOVER_TIMEOUT_MS = 5000;

function formatMmSs(totalSeconds) {
  const sec = Math.max(0, Math.trunc(Number(totalSeconds) || 0));
  const m = String(Math.floor(sec / 60)).padStart(2, "0");
  const s = String(sec % 60).padStart(2, "0");
  return `${m}:${s}`;
}

function normalizarHlsRelativa(url, fullMode = false, directPlay = false) {
  if (!url) return "";
  if (directPlay && /^https?:\/\//i.test(url)) {
    return url;
  }
  let base = url;
  if (!url.startsWith("/api/hls") && !url.startsWith("/api/proxy")) {
    base = `/api/hls?url=${encodeURIComponent(url)}`;
  }
  if (fullMode && base.startsWith("/api/hls") && !/[?&]full=1(?:&|$)/.test(base)) {
    base += `${base.includes("?") ? "&" : "?"}full=1`;
  }
  return base;
}

function extraerHostSeguro(rawUrl = "") {
  try {
    return new URL(rawUrl).hostname || "";
  } catch {
    return "";
  }
}

function buildHlsProxyUrl(rawStreamUrl, referer = "") {
  if (!rawStreamUrl || !/^https?:\/\//i.test(rawStreamUrl)) return "";
  const refParam = referer ? `&ref=${encodeURIComponent(referer)}` : "";
  return `/api/hls?url=${encodeURIComponent(rawStreamUrl)}${refParam}`;
}

function buildSafeProxyEmbedUrl(fuente) {
  const raw = fuente?.rawUrl || fuente?.url || "";
  if (!/^https?:\/\//i.test(raw)) return null;
  try {
    const parsed = new URL(raw);
    if (typeof window !== "undefined" && parsed.origin === window.location.origin) {
      return null;
    }
    return `/api/proxy?url=${encodeURIComponent(raw)}&ref=${encodeURIComponent(
      fuente?.referer || ""
    )}&embed=1`;
  } catch {
    return null;
  }
}

function normalizarIdioma(code = "EN") {
  const upper = String(code || "EN").toUpperCase();
  if (upper === "ES" || upper === "AR" || upper === "EN") return upper;
  return "EN";
}

function formatearIdioma(code = "EN") {
  switch (normalizarIdioma(code)) {
    case "AR":
      return "Árabe (AR)";
    case "ES":
      return "Español (ES)";
    default:
      return "Inglés (EN)";
  }
}

export default function StreamModal({
  evento,
  fuentes = [],
  cargando = false,
  rejectedHosts = [],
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
  const [iframeAviso, setIframeAviso] = useState("");
  const [proxyBlockedHost, setProxyBlockedHost] = useState(null);
  const [hlsFullMode, setHlsFullMode] = useState(false); // Siempre desactivado por defecto
  const [streamClass, setStreamClass] = useState("");
  const [reintentoNonce, setReintentoNonce] = useState(0);
  const [reproduciendo, setReproduciendo] = useState(true);
  const [reproduciendoConfirmado, setReproduciendoConfirmado] = useState(false);
  const [silenciado, setSilenciado] = useState(false);
  const [fallidos, setFallidos] = useState(() => new Set());
  const [nivelesCalidad, setNivelesCalidad] = useState([]);
  const [nivelCalidad, setNivelCalidad] = useState(-1);
  const [modoEmbedOverride, setModoEmbedOverride] = useState(null);
  const [promotedHls, setPromotedHls] = useState(null);
  const [demotedPromotedKeys, setDemotedPromotedKeys] = useState(() => new Set());
  const [iframeReloadKey, setIframeReloadKey] = useState(0);
  const [resolucionEnVivo, setResolucionEnVivo] = useState("");
  const [enPantallaCompleta, setEnPantallaCompleta] = useState(false);
  const [tvOsdVisible, setTvOsdVisible] = useState(true);
  const [enhanceMode, setEnhanceMode] = useState(() => loadEnhanceMode());
  const [webglReadyKey, setWebglReadyKey] = useState("");
  const [webglBlockedKeys, setWebglBlockedKeys] = useState(() => new Set());
  const [upgrade1080Status, setUpgrade1080Status] = useState("idle");
  const [extra1080Sources, setExtra1080Sources] = useState([]);
  const [enhanceNotice, setEnhanceNotice] = useState("");
  const [relayHealth, setRelayHealth] = useState({ status: "idle", detail: "" });
  const [bypassRelayGate, setBypassRelayGate] = useState(false);
  const [relayGateNonce, setRelayGateNonce] = useState(0);
  const [iframeGate, setIframeGate] = useState({ key: "", status: "loading", reason: "" });
  const [iframeAutoDirectKeys, setIframeAutoDirectKeys] = useState(() => new Set());
  const [iframeFailoverExhausted, setIframeFailoverExhausted] = useState(false);

  const playerContainerRef = useRef(null);
  const videoRef = useRef(null);
  const iframeRef = useRef(null);
  const activeIframeKeyRef = useRef("");
  const hlsRef = useRef(null);
  const watchdogRef = useRef(null);
  const iframeTimerRef = useRef(null);
  const osdTimerRef = useRef(null);
  const autoFullscreenDoneRef = useRef(false);
  const lastMousePosRef = useRef({ x: -1, y: -1 });
  const reproduciendoIntentRef = useRef(true);
  const autoMutedByPolicyRef = useRef(false);
  const silenciadoManualRef = useRef(false);
  const pausedAtRef = useRef(0);
  const activeHlsUrlRef = useRef("");
  const everConfirmedRef = useRef(false);
  const autoCycleCountRef = useRef(0);
  const attempted1080KeysRef = useRef(new Set());
  const autoSkippedIframeKeysRef = useRef(new Set());
  const enhanceNoticeTimerRef = useRef(null);

  const limpiarWatchdog = useCallback(() => {
    if (watchdogRef.current) {
      clearTimeout(watchdogRef.current);
      watchdogRef.current = null;
    }
  }, []);

  const limpiarIframeTimer = useCallback(() => {
    if (iframeTimerRef.current) {
      clearTimeout(iframeTimerRef.current);
      iframeTimerRef.current = null;
    }
  }, []);

  const liberarRecursosMedia = useCallback(() => {
    limpiarWatchdog();
    limpiarIframeTimer();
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
    const iframe = iframeRef.current;
    if (iframe) {
      try {
        iframe.src = "about:blank";
      } catch {
        // ignorar
      }
    }
  }, [limpiarIframeTimer, limpiarWatchdog]);

  const wakeTvOsd = useCallback(() => {
    setTvOsdVisible(true);
    if (osdTimerRef.current) {
      clearTimeout(osdTimerRef.current);
      osdTimerRef.current = null;
    }
    osdTimerRef.current = setTimeout(() => {
      setTvOsdVisible(false);
    }, zappingMode ? 4000 : 6000);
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
    const hideCursor = Boolean(zappingMode && (modoTv || detectTvUserAgent() || !tvOsdVisible));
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
  }, [modoTv, tvOsdVisible, zappingMode]);

  useEffect(() => {
    setIdiomaActivo("ALL");
    setIndiceActivo(0);
    setHlsError("");
    setAutoSkipAviso("");
    setIframeAviso("");
    setProxyBlockedHost(null);
    setHlsFullMode(false);
    setStreamClass("");
    reproduciendoIntentRef.current = true;
    pausedAtRef.current = 0;
    everConfirmedRef.current = false;
    autoCycleCountRef.current = 0;
    setReproduciendo(true);
    setReproduciendoConfirmado(false);
    setFallidos(new Set());
    setNivelesCalidad([]);
    setNivelCalidad(-1);
    setModoEmbedOverride(null);
    setPromotedHls(null);
    setDemotedPromotedKeys(new Set());
    setResolucionEnVivo("");
    setWebglReadyKey("");
    setUpgrade1080Status("idle");
    setExtra1080Sources([]);
    setEnhanceNotice("");
    setRelayHealth({ status: "idle", detail: "" });
    setBypassRelayGate(false);
    setRelayGateNonce(0);
    setIframeGate({ key: "", status: "loading", reason: "" });
    setIframeAutoDirectKeys(new Set());
    setIframeFailoverExhausted(false);
    attempted1080KeysRef.current = new Set();
    autoSkippedIframeKeysRef.current = new Set();
    if (enhanceNoticeTimerRef.current) {
      clearTimeout(enhanceNoticeTimerRef.current);
      enhanceNoticeTimerRef.current = null;
    }
    if (!zappingMode) {
      autoFullscreenDoneRef.current = false;
    }
    wakeTvOsd();
    limpiarWatchdog();
    limpiarIframeTimer();
  }, [evento?.id, limpiarIframeTimer, limpiarWatchdog, wakeTvOsd, zappingMode]);

  // Limpieza al desmontar (las teclas Escape/Backspace/461/10009 las gestiona tv-nav.js)
  useEffect(() => {
    if (!evento) return undefined;
    return () => {
      liberarRecursosMedia();
    };
  }, [evento, liberarRecursosMedia]);

  // Cortar inmediatamente vídeo/HLS/iframe al alcanzar el límite gratuito de 10 minutos
  useEffect(() => {
    if (isFreeLocked) {
      liberarRecursosMedia();
    }
  }, [isFreeLocked, liberarRecursosMedia]);

  const relayBaseConfig = useMemo(
    () => getRelayBaseUrl(evento?.channelOverride),
    [evento?.channelOverride]
  );
  const hasVerifiedHlsSource = useMemo(
    () => fuentes.some((f) => f && f.tipo === "hls" && f.verificado),
    [fuentes]
  );
  const isRelayGateCandidate = Boolean(
    evento?.requiresRelay && !hasVerifiedHlsSource && !bypassRelayGate
  );
  const allRelayBackupsFailed = Boolean(
    !cargando &&
      (fuentes.length === 0 ||
        Boolean(hlsError) ||
        (fuentes.length > 0 && fallidos.size >= fuentes.length) ||
        iframeFailoverExhausted)
  );
  // No bloquear de entrada si existen respaldos web/HLS disponibles: hacer auto-failover primero
  // y mostrar "Este canal requiere relay externo" solo cuando no quedan respaldos vivos.
  const shouldBlockForRelayGate = Boolean(
    isRelayGateCandidate && relayHealth.status !== "ready" && allRelayBackupsFailed
  );

  // Puerta doble de salud para canales requiresRelay: exige VITE_RELAY_BASE no vacía Y /health == 200
  useEffect(() => {
    if (!evento?.id || !isRelayGateCandidate || cargando || isFreeLocked) {
      if (!isRelayGateCandidate) {
        setRelayHealth({ status: "idle", detail: "" });
      }
      return undefined;
    }

    let cancelled = false;
    const ctrl = new AbortController();
    setRelayHealth({ status: "checking", detail: "" });

    const verifyRelayOrDirectHealth = async () => {
      let relayErrDetail = "";
      if (relayBaseConfig) {
        const rHealth = await checkRelayHealth(relayBaseConfig, ctrl.signal);
        if (cancelled || ctrl.signal.aborted) return;
        if (rHealth.ok) {
          setRelayHealth({ status: "ready", detail: "" });
          return;
        }
        relayErrDetail = rHealth.reason || "";
      } else {
        const prevRelayErr = fuentes.find((f) => f?.relayHealthError?.reason)?.relayHealthError;
        if (prevRelayErr?.reason) relayErrDetail = prevRelayErr.reason;
      }

      const probeErrors = [];
      const unverifiedHls = fuentes.filter((f) => f && f.tipo === "hls" && !f.verificado).slice(0, 2);
      for (const cand of unverifiedHls) {
        if (cancelled || ctrl.signal.aborted) return;
        const probed = await probeHlsSource(cand, { signal: ctrl.signal, onRejectedHost }).catch(
          () => null
        );
        if (!cancelled && probed?.verificado) {
          setRelayHealth({ status: "ready", detail: "" });
          return;
        }
        if (probed?.probeError?.reason) {
          probeErrors.push(probed.probeError.reason);
        }
      }

      const [healthRes, rankingRes] = await Promise.allSettled([
        fetchWithTimeout("/api/health", {}, 2500, ctrl.signal).then((r) =>
          r.ok ? { ok: true, status: r.status } : { ok: false, status: r.status }
        ),
        fetchProviderRanking(ctrl.signal),
      ]);

      if (cancelled || ctrl.signal.aborted) return;

      const healthVal = healthRes.status === "fulfilled" ? healthRes.value : null;
      const rankingJson = rankingRes.status === "fulfilled" ? rankingRes.value : null;
      const daddyTarget = rankingJson?.targets?.daddylive;
      const extractorDiag = fuentes.find((f) => f?.extractorDiagnostics)?.extractorDiagnostics || "";

      const parts = [
        relayErrDetail,
        ...Array.from(new Set(probeErrors)),
        extractorDiag,
        daddyliveStatusText(daddyTarget),
      ].filter(Boolean);

      let detail = parts.join(" · ");
      if (!detail) {
        detail = healthVal?.ok
          ? "Origen directo bloqueado (HTTP 403 / Turnstile en dlstreams.pk) — sin relay activo."
          : `Error en /api/health (${healthVal?.status || "CORS/Red"}) — sin relay activo.`;
      }

      setRelayHealth({ status: "blocked", detail });
    };

    verifyRelayOrDirectHealth();

    return () => {
      cancelled = true;
      ctrl.abort();
    };
  }, [
    cargando,
    evento?.id,
    fuentes,
    isFreeLocked,
    isRelayGateCandidate,
    onRejectedHost,
    relayBaseConfig,
    relayGateNonce,
  ]);

  const fuentesConUpgrade = useMemo(() => {
    if (extra1080Sources.length === 0) return fuentes;
    const seen = new Set(fuentes.map((f) => f.rawUrl || f.url));
    const extras = extra1080Sources.filter((f) => {
      const k = f.rawUrl || f.url;
      if (!k || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    return extras.length > 0 ? [...fuentes, ...extras] : fuentes;
  }, [extra1080Sources, fuentes]);

  const conteoIdiomas = useMemo(() => {
    const counts = { ALL: fuentesConUpgrade.length, ES: 0, AR: 0, EN: 0 };
    for (const f of fuentesConUpgrade) {
      const lang = normalizarIdioma(f.idioma);
      counts[lang] += 1;
    }
    return counts;
  }, [fuentesConUpgrade]);

  const fuentesFiltradas = useMemo(() => {
    if (idiomaActivo === "ALL") return fuentesConUpgrade;
    return fuentesConUpgrade.filter((f) => normalizarIdioma(f.idioma) === idiomaActivo);
  }, [fuentesConUpgrade, idiomaActivo]);

  useEffect(() => {
    setIndiceActivo(0);
    setHlsError("");
    setAutoSkipAviso("");
    setReproduciendoConfirmado(false);
    setFallidos(new Set());
    setPromotedHls(null);
    setIframeAutoDirectKeys(new Set());
    setIframeFailoverExhausted(false);
    autoSkippedIframeKeysRef.current = new Set();
    everConfirmedRef.current = false;
    autoCycleCountRef.current = 0;
  }, [idiomaActivo]);

  useEffect(() => {
    if (indiceActivo >= fuentesFiltradas.length && fuentesFiltradas.length > 0) {
      setIndiceActivo(0);
    }
  }, [fuentesFiltradas.length, indiceActivo]);

  const fuenteBase = fuentesFiltradas[indiceActivo] || null;
  const fuenteBaseUrl = fuenteBase?.url || "";
  const activePromoted =
    promotedHls &&
    fuenteBase &&
    promotedHls.forKey === fuenteBaseUrl &&
    !demotedPromotedKeys.has(`${fuenteBaseUrl}::${promotedHls.streamUrl}`)
      ? promotedHls
      : null;

  const fuenteActiva = useMemo(() => {
    if (!fuenteBase) return null;
    if (!activePromoted) return fuenteBase;
    const hlsUrl = buildHlsProxyUrl(
      activePromoted.streamUrl,
      activePromoted.referer || fuenteBase.referer || fuenteBase.rawUrl || ""
    );
    if (!hlsUrl) return fuenteBase;
    return {
      ...fuenteBase,
      tipo: "hls",
      url: hlsUrl,
      rawUrl: activePromoted.streamUrl,
      referer: activePromoted.referer || fuenteBase.referer,
      verificado: true,
      promotedFromTunnel: true,
    };
  }, [activePromoted, fuenteBase]);

  const esReproductorHtml5 =
    fuenteActiva &&
    (fuenteActiva.tipo === "hls" || fuenteActiva.tipo === "html5");

  const activeSourceStreamKey = fuenteActiva?.rawUrl || fuenteActiva?.url || "";
  const effectiveHeight = useMemo(
    () => parseStreamHeight(resolucionEnVivo, fuenteActiva),
    [resolucionEnVivo, fuenteActiva]
  );
  const enhanceActive = Boolean(
    esReproductorHtml5 &&
      !isFreeLocked &&
      shouldAutoEnhance(effectiveHeight, enhanceMode)
  );
  const canUseWebglCas = Boolean(
    enhanceActive &&
      activeSourceStreamKey &&
      !modoTv &&
      !isLowResourceDevice() &&
      !webglBlockedKeys.has(activeSourceStreamKey)
  );
  const webglDrawingLive = Boolean(canUseWebglCas && webglReadyKey === activeSourceStreamKey);

  const showEnhanceNotice = useCallback((msg) => {
    setEnhanceNotice(msg);
    if (enhanceNoticeTimerRef.current) {
      clearTimeout(enhanceNoticeTimerRef.current);
    }
    enhanceNoticeTimerRef.current = setTimeout(() => {
      setEnhanceNotice("");
      enhanceNoticeTimerRef.current = null;
    }, 3400);
  }, []);

  const cycleEnhanceMode = useCallback(() => {
    setEnhanceMode((prev) => {
      const next = getNextEnhanceMode(prev);
      saveEnhanceMode(next);
      return next;
    });
    wakeTvOsd();
  }, [wakeTvOsd]);

  const handleWebglReady = useCallback(
    () => {
      setWebglReadyKey(activeSourceStreamKey);
    },
    [activeSourceStreamKey]
  );

  const handleWebglFallback = useCallback(() => {
    setWebglReadyKey("");
    if (!activeSourceStreamKey) return;
    setWebglBlockedKeys((prev) => {
      if (prev.has(activeSourceStreamKey)) return prev;
      const next = new Set(prev);
      next.add(activeSourceStreamKey);
      return next;
    });
  }, [activeSourceStreamKey]);

  // Limpiar timer de aviso al desmontar
  useEffect(() => {
    return () => {
      if (enhanceNoticeTimerRef.current) {
        clearTimeout(enhanceNoticeTimerRef.current);
        enhanceNoticeTimerRef.current = null;
      }
    };
  }, []);

  // Búsqueda y salto automático silencioso a 1080p cuando la señal activa es <= 720p
  useEffect(() => {
    if (
      !evento?.id ||
      !fuenteActiva ||
      !esReproductorHtml5 ||
      !reproduciendoConfirmado ||
      isFreeLocked ||
      effectiveHeight <= 0 ||
      effectiveHeight > 720
    ) {
      return undefined;
    }

    const attemptKey = `${evento.id}::${activeSourceStreamKey}`;
    if (attempted1080KeysRef.current.has(attemptKey)) return undefined;

    // Paso 1: Si el manifiesto HLS actual ya contiene un nivel >= 1080p y está en Auto, fijarlo
    const hls = hlsRef.current;
    if (hls && Array.isArray(hls.levels) && hls.levels.length > 1 && nivelCalidad === -1) {
      const best1080Idx = hls.levels.findIndex((lvl) => (lvl?.height || 0) >= 1080);
      if (best1080Idx >= 0) {
        try {
          attempted1080KeysRef.current.add(attemptKey);
          hls.currentLevel = best1080Idx;
          hls.nextLevel = best1080Idx;
          setNivelCalidad(best1080Idx);
          setUpgrade1080Status("upgraded");
          showEnhanceNotice("Señal subida automáticamente a 1080p");
          return undefined;
        } catch {
          // continuar buscando espejos 1080p
        }
      }
    }

    let cancelled = false;
    const ctrl = new AbortController();

    const runAuto1080Upgrade = async () => {
      if (cancelled || attempted1080KeysRef.current.has(attemptKey)) return;
      attempted1080KeysRef.current.add(attemptKey);
      setUpgrade1080Status("checking");

      const activeLang = normalizarIdioma(fuenteActiva.idioma);
      const requireSameLang = idiomaActivo !== "ALL";

      const tryUpgradeList = async (list) => {
        const candidates = list
          .filter((src) => {
            if (!src || src.tipo !== "hls") return false;
            const k = src.rawUrl || src.url;
            if (!k || k === activeSourceStreamKey) return false;
            if (fallidos.has(src.url) || fallidos.has(k)) return false;
            if (requireSameLang && normalizarIdioma(src.idioma) !== idiomaActivo) {
              return false;
            }
            return isFuente1080Candidate(src);
          })
          .sort((a, b) => {
            const sameA = normalizarIdioma(a.idioma) === activeLang ? 0 : 1;
            const sameB = normalizarIdioma(b.idioma) === activeLang ? 0 : 1;
            if (sameA !== sameB) return sameA - sameB;
            return (b.verificado ? 1 : 0) - (a.verificado ? 1 : 0);
          });

        for (const cand of candidates.slice(0, 3)) {
          if (cancelled || ctrl.signal.aborted) return false;
          const probed = await Promise.race([
            probeHlsSource(cand, { signal: ctrl.signal, onRejectedHost }),
            new Promise((resolve) => setTimeout(() => resolve(null), 3500)),
          ]);
          if (cancelled || ctrl.signal.aborted) return false;
          if (probed && probed.verificado && parseStreamHeight("", probed) >= 1080) {
            const probedKey = probed.rawUrl || probed.url;
            const existingIdx = fuentesFiltradas.findIndex(
              (f) => (f.rawUrl || f.url) === probedKey
            );
            if (existingIdx >= 0) {
              setIndiceActivo(existingIdx);
            } else {
              const targetIdx = fuentesFiltradas.length;
              setExtra1080Sources((prev) =>
                prev.some((f) => (f.rawUrl || f.url) === probedKey) ? prev : [...prev, probed]
              );
              setIndiceActivo(targetIdx);
            }
            setUpgrade1080Status("upgraded");
            showEnhanceNotice(`Mejora automática: ${probed.resolucionExacta || "1080p"} real`);
            return true;
          }
        }
        return false;
      };

      // Paso 2: Probar espejos 1080p ya disponibles en el evento/canal
      if (await tryUpgradeList(fuentesFiltradas)) return;

      // Paso 3: Búsqueda silenciosa en segundo plano de una fuente 1080p verificada
      if (cancelled || ctrl.signal.aborted) return;
      try {
        let discovered = [];
        if (evento.esCanalTv) {
          if (evento.channelOverride?.paused || evento.channelOverride?.customUrl) {
            setUpgrade1080Status("none");
            return;
          }
          const canalObj = TV_CHANNELS_24_7.find((c) => c.id === evento.id);
          if (canalObj) {
            discovered = await Promise.race([
              resolverCanalTv24(canalObj, { signal: ctrl.signal, onRejectedHost }),
              new Promise((resolve) => setTimeout(() => resolve([]), 5500)),
            ]);
          }
        } else {
          discovered = await Promise.race([
            buscarFuentesEvento(evento, {
              signal: ctrl.signal,
              onRejectedHost,
            }),
            new Promise((resolve) => setTimeout(() => resolve([]), 6000)),
          ]);
        }
        if (cancelled || ctrl.signal.aborted) return;
        const upgraded = await tryUpgradeList(Array.isArray(discovered) ? discovered : []);
        if (!upgraded && !cancelled) {
          setUpgrade1080Status("none");
        }
      } catch {
        if (!cancelled) setUpgrade1080Status("none");
      }
    };

    const timer = setTimeout(() => {
      runAuto1080Upgrade();
    }, 900);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [
    evento,
    fuenteActiva,
    esReproductorHtml5,
    reproduciendoConfirmado,
    isFreeLocked,
    effectiveHeight,
    activeSourceStreamKey,
    nivelCalidad,
    idiomaActivo,
    fuentesFiltradas,
    fallidos,
    onRejectedHost,
    showEnhanceNotice,
  ]);

  const saltarASiguienteServidor = useCallback(
    (razon) => {
      limpiarWatchdog();
      if (!fuenteActiva) return;

      // Si el flujo fue promovido desde Túnel Proxy Pro y falla, regresar suavemente al túnel sin saltar de servidor
      if (fuenteActiva.promotedFromTunnel && fuenteBase) {
        const demoteKey = `${fuenteBase.url || ""}::${fuenteActiva.rawUrl || ""}`;
        setDemotedPromotedKeys((prev) => {
          const next = new Set(prev);
          next.add(demoteKey);
          return next;
        });
        setPromotedHls(null);
        setHlsError("");
        setAutoSkipAviso(`${razon} — usando reproductor del túnel limpio...`);
        return;
      }

      setFallidos((prev) => {
        const nextSet = new Set(prev);
        nextSet.add(fuenteActiva.url);

        const nextIdx = fuentesFiltradas.findIndex(
          (src, idx) => idx !== indiceActivo && !nextSet.has(src.url)
        );

        if (nextIdx !== -1) {
          const destino = fuentesFiltradas[nextIdx];
          const nombreDestino =
            destino.canal && destino.canal !== destino.proveedor
              ? destino.canal
              : destino.proveedor;
          setAutoSkipAviso(`${razon} — pasando a ${nombreDestino}...`);
          setHlsError("");
          setReproduciendoConfirmado(false);
          setIndiceActivo(nextIdx);
          return nextSet;
        }

        // Si el canal ya estaba emitiendo en directo y se cortó en mitad de un partido,
        // reiniciar el ciclo sobre los respaldos en lugar de quedarse bloqueado.
        if (everConfirmedRef.current && autoCycleCountRef.current < 3 && fuentesFiltradas.length > 0) {
          autoCycleCountRef.current += 1;
          const altIdx = fuentesFiltradas.findIndex((_, idx) => idx !== indiceActivo);
          const destinoIdx = altIdx !== -1 ? altIdx : 0;
          const destino = fuentesFiltradas[destinoIdx];
          const nombreDestino =
            destino.canal && destino.canal !== destino.proveedor
              ? destino.canal
              : destino.proveedor;
          setAutoSkipAviso(`${razon} — reconectando con ${nombreDestino}...`);
          setHlsError("");
          setReproduciendoConfirmado(false);
          if (destinoIdx === indiceActivo) {
            setReintentoNonce((n) => n + 1);
          } else {
            setIndiceActivo(destinoIdx);
          }
          return fuentesFiltradas.length > 1 ? new Set([fuenteActiva.url]) : new Set();
        }

        setAutoSkipAviso("");
        setHlsError(
          "Los servidores HTML5 probados no respondieron desde esta red. Cambia de idioma o abre una fuente alternativa."
        );
        return nextSet;
      });
    },
    [fuenteActiva, fuenteBase, fuentesFiltradas, indiceActivo, limpiarWatchdog]
  );

  useEffect(() => {
    limpiarWatchdog();
    limpiarIframeTimer();
    if (hlsRef.current) {
      try {
        hlsRef.current.destroy();
      } catch {
        // ignorar
      }
      hlsRef.current = null;
    }
    setHlsError("");
    setIframeAviso("");
    setProxyBlockedHost(null);
    setStreamClass(fuenteActiva?.streamClass || "");
    setReproduciendoConfirmado(false);
    setNivelesCalidad([]);
    setNivelCalidad(-1);
    setResolucionEnVivo("");

    if (!evento || !fuenteActiva || !esReproductorHtml5 || isFreeLocked || shouldBlockForRelayGate) {
      return undefined;
    }

    const video = videoRef.current;
    if (!video) return undefined;

    const nowMs = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
    const INITIAL_GRACE_MS = 12000;
    let cancelado = false;
    let hasPlayedHere = false;
    let lastVideoTime = Number(video.currentTime || 0);
    let ultimoFrame = nowMs();
    let graceUntil = ultimoFrame + INITIAL_GRACE_MS;
    let waitingStartedAt = 0;
    let lastBufferStallAt = 0;
    let rvfcHandle = 0;
    let networkRetryTimer = null;
    let softRecoveryTried = false;
    let softRecoveringMsg = false;
    let fragRetryCount = 0;
    let networkRetryStep = 0;
    let recentFatalTimes = [];

    const resetWatchdogCounters = () => {
      ultimoFrame = nowMs();
      waitingStartedAt = 0;
      lastBufferStallAt = 0;
      softRecoveryTried = false;
      softRecoveringMsg = false;
      fragRetryCount = 0;
      networkRetryStep = 0;
      recentFatalTimes = [];
    };

    const enSegundoPlano = () =>
      typeof document !== "undefined" && document.visibilityState !== "visible";
    const supportsRvfc = typeof video.requestVideoFrameCallback === "function";

    const initialWatchdogMs =
      fuenteActiva?.forceFullProxy || fuentesFiltradas.length <= 1
        ? 12000
        : Math.max(12000, FAILOVER_TIMEOUT_MS);

    // Ventana de gracia inicial de 12 s en carga / arranque
    watchdogRef.current = setTimeout(() => {
      if (!cancelado) {
        saltarASiguienteServidor("Servidor lento (sin respuesta de vídeo)");
      }
    }, initialWatchdogMs);

    const marcarReproduciendo = () => {
      if (cancelado) return;
      limpiarWatchdog();
      hasPlayedHere = true;
      everConfirmedRef.current = true;
      autoCycleCountRef.current = 0;
      lastVideoTime = Number(video.currentTime || 0);
      resetWatchdogCounters();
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

    const onWaitingSignal = () => {
      if (!cancelado && !waitingStartedAt) {
        waitingStartedAt = nowMs();
      }
    };

    const onTimeUpdateSignal = () => {
      if (cancelado) return;
      waitingStartedAt = 0;
      if (!supportsRvfc) {
        ultimoFrame = nowMs();
      }
    };

    const onVisibilityChange = () => {
      resetWatchdogCounters();
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        graceUntil = Math.max(graceUntil, nowMs() + 4000);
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

    if (supportsRvfc) {
      const onVideoFrame = () => {
        if (cancelado) return;
        ultimoFrame = nowMs();
        waitingStartedAt = 0;
        softRecoveryTried = false;
        if (softRecoveringMsg) {
          softRecoveringMsg = false;
          setAutoSkipAviso("");
        }
        try {
          rvfcHandle = video.requestVideoFrameCallback(onVideoFrame);
        } catch {
          rvfcHandle = 0;
        }
      };
      try {
        rvfcHandle = video.requestVideoFrameCallback(onVideoFrame);
      } catch {
        rvfcHandle = 0;
      }
    }

    // Monitor anti-cortes con rVFC + ventana de gracia 12 s + guarda de segundo plano con reset de contadores
    const antiCorteInterval = setInterval(() => {
      if (cancelado || !hasPlayedHere) return;
      if (enSegundoPlano() || video.paused || !reproduciendoIntentRef.current) {
        resetWatchdogCounters();
        return;
      }
      const currentTs = nowMs();
      if (currentTs < graceUntil) {
        ultimoFrame = currentTs;
        return;
      }
      const curTime = Number(video.currentTime || 0);
      if (curTime > lastVideoTime + 0.05) {
        lastVideoTime = curTime;
        if (!supportsRvfc) {
          ultimoFrame = currentTs;
          softRecoveryTried = false;
          if (softRecoveringMsg) {
            softRecoveringMsg = false;
            setAutoSkipAviso("");
          }
        }
      }

      const frozenMs = currentTs - ultimoFrame;
      const waitingMs = waitingStartedAt ? currentTs - waitingStartedAt : 0;
      const hasStallSignal =
        waitingMs >= 2000 || (lastBufferStallAt > 0 && currentTs - lastBufferStallAt < 5000);

      if (frozenMs >= 3500 && !softRecoveryTried && (hasStallSignal || frozenMs >= 4500)) {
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
    video.addEventListener("waiting", onWaitingSignal);
    video.addEventListener("stalled", onWaitingSignal);
    video.addEventListener("timeupdate", onTimeUpdateSignal);
    video.addEventListener("canplay", intentarPlayAlTenerBuffer);
    video.addEventListener("loadedmetadata", actualizarResolucionVideo);
    video.addEventListener("resize", actualizarResolucionVideo);
    video.addEventListener("ended", alTerminarDirecto);
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", onVisibilityChange);
    }

    const cleanupMediaListeners = () => {
      cancelado = true;
      clearInterval(antiCorteInterval);
      if (networkRetryTimer) {
        clearTimeout(networkRetryTimer);
        networkRetryTimer = null;
      }
      if (rvfcHandle && typeof video.cancelVideoFrameCallback === "function") {
        try {
          video.cancelVideoFrameCallback(rvfcHandle);
        } catch {
          // ignorar
        }
        rvfcHandle = 0;
      }
      limpiarWatchdog();
      video.removeEventListener("playing", marcarReproduciendo);
      video.removeEventListener("loadeddata", marcarReproduciendo);
      video.removeEventListener("pause", marcarPausado);
      video.removeEventListener("waiting", onWaitingSignal);
      video.removeEventListener("stalled", onWaitingSignal);
      video.removeEventListener("timeupdate", onTimeUpdateSignal);
      video.removeEventListener("canplay", intentarPlayAlTenerBuffer);
      video.removeEventListener("loadedmetadata", actualizarResolucionVideo);
      video.removeEventListener("resize", actualizarResolucionVideo);
      video.removeEventListener("ended", alTerminarDirecto);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVisibilityChange);
      }
    };

    if (fuenteActiva.tipo === "html5") {
      activeHlsUrlRef.current = "";
      video.src = fuenteActiva.url;
      intentarPlayDirecto();
      const onError = () => {
        if (!cancelado) {
          saltarASiguienteServidor("Error al cargar HTML5");
        }
      };
      video.addEventListener("error", onError);
      return () => {
        cleanupMediaListeners();
        video.removeEventListener("error", onError);
        video.pause();
        video.removeAttribute("src");
        video.load();
      };
    }

    const effectiveFullMode = fuenteActiva?.directPlay
      ? false
      : Boolean(
          hlsFullMode ||
            fuenteActiva?.forceFullProxy ||
            /^http:\/\//i.test(fuenteActiva?.rawUrl || "")
        );
    const streamUrl = normalizarHlsRelativa(
      fuenteActiva.url,
      effectiveFullMode,
      Boolean(fuenteActiva.directPlay)
    );
    activeHlsUrlRef.current = streamUrl;

    // Carga diferida real de hls.js: no entra en el bundle inicial
    import("hls.js")
      .then((mod) => {
        if (cancelado) return;
        const Hls = mod?.default || mod;
        if (Hls && Hls.isSupported()) {
          const lowMem = isLowResourceDevice();
          const hls = new Hls({
            enableWorker: !lowMem,
            lowLatencyMode: Boolean(fuenteActiva?.lowLatencyMode),
            maxBufferLength: lowMem ? 20 : 30,
            maxMaxBufferLength: lowMem ? 36 : 60,
            maxBufferSize: 60 * 1000 * 1000,
            backBufferLength: lowMem ? 15 : 30,
            liveSyncDurationCount: 3,
            liveMaxLatencyDurationCount: 10,
            manifestLoadingTimeOut: 8000,
            manifestLoadingMaxRetry: 4,
            manifestLoadingRetryDelay: 500,
            levelLoadingTimeOut: 8000,
            levelLoadingMaxRetry: 4,
            levelLoadingRetryDelay: 500,
            fragLoadingTimeOut: 9000,
            fragLoadingMaxRetry: 6,
            fragLoadingRetryDelay: 500,
            fragLoadingMaxRetryTimeout: 8000,
            abrEwmaDefaultEstimate: 1_500_000,
            capLevelToPlayerSize: true,
            startLevel: -1,
            maxBufferHole: 0.8,
            nudgeOffset: 0.25,
            nudgeMaxRetry: 5,
          });
          hlsRef.current = hls;

          const NETWORK_BACKOFF_MS = [500, 1000, 2000];
          let recoveredMedia = false;

          hls.loadSource(streamUrl);
          hls.attachMedia(video);

          hls.on(Hls.Events.MANIFEST_LOADED, (_, data) => {
            if (cancelado) return;
            const cls = data?.networkDetails?.getResponseHeader?.("X-BM-Stream-Class");
            if (cls) setStreamClass(cls);
          });

          hls.on(Hls.Events.MANIFEST_PARSED, (_, data) => {
            if (cancelado) return;
            // El manifiesto respondió vivo: dar ventana de gracia real (12 s) para claves AES-128 y primer segmento
            limpiarWatchdog();
            graceUntil = Math.max(graceUntil, nowMs() + INITIAL_GRACE_MS);
            watchdogRef.current = setTimeout(() => {
              if (!cancelado) {
                saltarASiguienteServidor("El flujo tardó demasiado en entregar vídeo");
              }
            }, INITIAL_GRACE_MS);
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
            setNivelCalidad(-1);
            if (parsedLevels.length > 0) {
              const topLevel = parsedLevels[0];
              if (topLevel.width > 0 && topLevel.height > 0) {
                setResolucionEnVivo(`${topLevel.width}x${topLevel.height}`);
              }
            }
            intentarPlayDirecto();
          });

          hls.on(Hls.Events.FRAG_LOADED, () => {
            fragRetryCount = 0;
            networkRetryStep = 0;
            lastBufferStallAt = 0;
          });

          hls.on(Hls.Events.FRAG_BUFFERED, () => {
            fragRetryCount = 0;
            networkRetryStep = 0;
            lastBufferStallAt = 0;
            intentarPlayAlTenerBuffer();
          });

          hls.on(Hls.Events.LEVEL_LOADED, () => {
            networkRetryStep = 0;
            recentFatalTimes = [];
          });

          hls.on(Hls.Events.LEVEL_SWITCHED, (_, data) => {
            if (cancelado) return;
            const lvl = hls.levels?.[data?.level];
            if (lvl?.width && lvl?.height) {
              setResolucionEnVivo(`${lvl.width}x${lvl.height}`);
            }
          });

          hls.on(Hls.Events.ERROR, (_, data) => {
            if (cancelado) return;

            if (data?.details === Hls.ErrorDetails?.BUFFER_STALLED_ERROR) {
              lastBufferStallAt = nowMs();
            }
            if (data?.details === Hls.ErrorDetails?.FRAG_LOAD_ERROR) {
              fragRetryCount += 1;
            }

            if (!data.fatal) return;

            // Mostrar rejectedHost si el Worker rechazó un CDN secundario con 403
            if (data?.response?.code === 403) {
              let rejectedHost = "";
              let message = "Host bloqueado por ALLOWED_HOSTS (403)";
              try {
                const rawBody =
                  typeof data.response.data === "string"
                    ? data.response.data
                    : data.networkDetails?.responseText || "";
                const parsed = JSON.parse(rawBody);
                if (parsed?.rejectedHost) rejectedHost = String(parsed.rejectedHost);
                if (parsed?.error) message = String(parsed.error);
              } catch {
                // ignorar si el 403 no es JSON del Worker
              }
              if (rejectedHost) {
                console.warn(
                  `[BYMONTANA][hls] 403 bloqueado — rejectedHost: "${rejectedHost}" (${message})`,
                  data.response.url || streamUrl
                );
                const info = { rejectedHost, message };
                setProxyBlockedHost(info);
                onRejectedHost?.(info);
              }
            }

            if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
              const isBufferAppendError =
                data?.details === Hls.ErrorDetails?.BUFFER_APPEND_ERROR;
              if (!recoveredMedia) {
                recoveredMedia = true;
                hls.recoverMediaError();
                if (!isBufferAppendError) return;
              }
              hls.destroy();
              hlsRef.current = null;
              saltarASiguienteServidor(
                isBufferAppendError
                  ? "Error de buffer multimedia"
                  : "Señal HLS dañada o incompatible"
              );
              return;
            }

            if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
              const ts = Date.now();
              recentFatalTimes = recentFatalTimes.filter((t) => ts - t < 10000);
              recentFatalTimes.push(ts);

              if (networkRetryStep < NETWORK_BACKOFF_MS.length) {
                const delay = NETWORK_BACKOFF_MS[networkRetryStep];
                networkRetryStep += 1;
                setAutoSkipAviso("Reconexión automática en directo...");
                if (networkRetryTimer) clearTimeout(networkRetryTimer);
                networkRetryTimer = setTimeout(() => {
                  networkRetryTimer = null;
                  if (!cancelado && hlsRef.current === hls) {
                    try {
                      hls.startLoad(-1);
                    } catch {
                      // ignorar
                    }
                  }
                }, delay);
                return;
              }

              if (recentFatalTimes.length >= 2) {
                hls.destroy();
                hlsRef.current = null;
                saltarASiguienteServidor("Señal HLS bloqueada o caída");
                return;
              }
            }

            hls.destroy();
            hlsRef.current = null;
            saltarASiguienteServidor("Señal HLS bloqueada o caída");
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
          setHlsError("No se pudo cargar el motor HLS.");
        }
      });

    return () => {
      cleanupMediaListeners();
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
    esReproductorHtml5,
    hlsFullMode,
    reintentoNonce,
    limpiarIframeTimer,
    limpiarWatchdog,
    onRejectedHost,
    saltarASiguienteServidor,
    isFreeLocked,
    shouldBlockForRelayGate,
  ]);

  // Activar proxy de segmentos solo cuando es necesario (orígenes HTTP o sin CORS; nunca para directPlay/relay)
  useEffect(() => {
    const needsFull = Boolean(
      !fuenteBase?.directPlay &&
        (fuenteBase?.forceFullProxy || /^http:\/\//i.test(fuenteBase?.rawUrl || ""))
    );
    setHlsFullMode(needsFull);
  }, [fuenteBase?.directPlay, fuenteBase?.forceFullProxy, fuenteBase?.rawUrl, fuenteBaseUrl, evento?.id]);

  const fuenteUrlKey = fuenteBase?.url || "";
  const fuenteRawKey = fuenteBase?.rawUrl || "";
  const fuenteRefererKey = fuenteBase?.referer || "";
  const fuenteTipoKey = fuenteBase?.tipo || "";
  const fuenteProvKey = fuenteBase?.proveedorId || "";

  const isDaddyLikeEmbed =
    fuenteProvKey === "daddylive" ||
    /dembed\.st|thedaddy\.|dlstreams\./i.test(fuenteRawKey || fuenteUrlKey);
  const defaultModoEmbed = fuenteBase?.directEmbed
    ? "direct"
    : isDaddyLikeEmbed || fuenteBase?.proxyBlocked
    ? "sandbox"
    : "proxy";
  const modoEmbed =
    modoEmbedOverride && modoEmbedOverride.key === fuenteUrlKey
      ? modoEmbedOverride.mode
      : defaultModoEmbed;
  const setModoEmbed = useCallback(
    (mode) => {
      setModoEmbedOverride({ key: fuenteUrlKey, mode });
    },
    [fuenteUrlKey]
  );

  const activeIframeKey = `${fuenteUrlKey}-${modoEmbed}-${iframeReloadKey}`;
  activeIframeKeyRef.current = activeIframeKey;
  const embedHostLabel = extraerHostSeguro(fuenteRawKey || fuenteUrlKey) || "servidor externo";

  // Auto-failover de iframes: si Túnel Proxy Pro falla (403/timeout/about:blank), probar modo directo
  // y si también falla, saltar automáticamente al siguiente servidor disponible antes de mostrar error.
  useEffect(() => {
    if (
      !evento?.id ||
      !fuenteUrlKey ||
      esReproductorHtml5 ||
      isFreeLocked ||
      shouldBlockForRelayGate
    ) {
      return undefined;
    }
    if (iframeGate.key !== activeIframeKey || iframeGate.status !== "error") {
      return undefined;
    }

    if (modoEmbed === "proxy" && !iframeAutoDirectKeys.has(fuenteUrlKey)) {
      setIframeAutoDirectKeys((prev) => {
        const next = new Set(prev);
        next.add(fuenteUrlKey);
        return next;
      });
      setModoEmbed("direct");
      setProxyBlockedHost(null);
      setAutoSkipAviso(
        `${iframeGate.reason || `Fallo en ${embedHostLabel}`} — cambiando a modo directo...`
      );
      return undefined;
    }

    const hasNextUntried = fuentesFiltradas.some(
      (src, idx) => idx !== indiceActivo && !fallidos.has(src.url)
    );
    if (hasNextUntried && !autoSkippedIframeKeysRef.current.has(fuenteUrlKey)) {
      autoSkippedIframeKeysRef.current.add(fuenteUrlKey);
      saltarASiguienteServidor(iframeGate.reason || `Fallo en ${embedHostLabel}`);
      return undefined;
    }

    setIframeFailoverExhausted(true);
    return undefined;
  }, [
    activeIframeKey,
    embedHostLabel,
    esReproductorHtml5,
    evento?.id,
    fallidos,
    fuenteUrlKey,
    fuentesFiltradas,
    iframeAutoDirectKeys,
    iframeGate.key,
    iframeGate.reason,
    iframeGate.status,
    indiceActivo,
    isFreeLocked,
    modoEmbed,
    saltarASiguienteServidor,
    setModoEmbed,
    shouldBlockForRelayGate,
  ]);

  // Wrapper anti-fallos para embeds iframe: timeout 8 s + comprobación de red + postMessage
  useEffect(() => {
    limpiarIframeTimer();
    setIframeAviso("");
    setProxyBlockedHost(null);

    if (!evento?.id || !fuenteUrlKey || esReproductorHtml5 || isFreeLocked || shouldBlockForRelayGate) {
      return undefined;
    }

    let cancelled = false;
    const probeCtrl = new AbortController();
    setIframeGate({ key: activeIframeKey, status: "loading", reason: "" });

    iframeTimerRef.current = setTimeout(() => {
      if (cancelled) return;
      setIframeGate((prev) => {
        if (prev.key !== activeIframeKey || prev.status === "ready" || prev.status === "error") {
          return prev;
        }
        return {
          key: activeIframeKey,
          status: "error",
          reason: `Timeout (8 s) sin respuesta desde ${embedHostLabel}`,
        };
      });
    }, 8000);

    // Sondeo de red real hacia el host embed para detectar DNS bloqueado o caída antes de dejar el lienzo gris
    if (modoEmbed !== "proxy" && /^https?:\/\//i.test(fuenteRawKey || fuenteUrlKey)) {
      const targetReachUrl = fuenteRawKey || fuenteUrlKey;
      fetchWithTimeout(targetReachUrl, { mode: "no-cors" }, 5000, probeCtrl.signal).catch(
        (err) => {
          if (cancelled || probeCtrl.signal.aborted || err?.name === "AbortError") return;
          limpiarIframeTimer();
          setIframeGate((prev) =>
            prev.key === activeIframeKey && prev.status !== "ready"
              ? {
                  key: activeIframeKey,
                  status: "error",
                  reason: `CORS / bloqueo de red o DNS hacia ${embedHostLabel}`,
                }
              : prev
          );
        }
      );
    }

    const proxyUrl = buildSafeProxyEmbedUrl({
      url: fuenteUrlKey,
      rawUrl: fuenteRawKey,
      referer: fuenteRefererKey,
    });
    let expectedWorkerOrigin = getWorkerOrigin();
    if (proxyUrl && typeof window !== "undefined") {
      try {
        expectedWorkerOrigin = new URL(proxyUrl, window.location.origin).origin;
      } catch {
        // conservar getWorkerOrigin()
      }
    }

    const onMessage = (ev) => {
      if (typeof window === "undefined") return;
      const configuredWorkerOrigin = getWorkerOrigin();
      const originOk =
        ev.origin === expectedWorkerOrigin ||
        ev.origin === configuredWorkerOrigin ||
        ev.origin === window.location.origin;
      if (!originOk) return;
      if (iframeRef.current && ev.source !== iframeRef.current.contentWindow) return;
      const data = ev.data;
      if (!data || typeof data !== "object") return;

      if (data.type === "bm:hls-discovered") {
        const discoveredUrl = String(data.streamUrl || "").trim();
        if (
          /^https?:\/\//i.test(discoveredUrl) &&
          /\.m3u8(?:$|\?|#)/i.test(discoveredUrl) &&
          !demotedPromotedKeys.has(`${fuenteUrlKey}::${discoveredUrl}`)
        ) {
          setPromotedHls({
            forKey: fuenteUrlKey,
            streamUrl: discoveredUrl,
            referer:
              typeof data.referer === "string" && /^https?:\/\//i.test(data.referer)
                ? data.referer
                : fuenteRefererKey || fuenteRawKey || fuenteUrlKey,
          });
          setAutoSkipAviso("Flujo directo detectado — reproduciendo en HTML5 propio sin anuncios.");
          limpiarIframeTimer();
          setIframeAviso("");
        }
        return;
      }

      if (data.type !== "bm:proxy-blocked") return;
      const rejectedHost = String(data.rejectedHost || "").trim();
      const message = String(data.error || "Host bloqueado por ALLOWED_HOSTS (403)");
      if (rejectedHost) {
        console.warn(
          `[BYMONTANA][iframe-proxy] 403 bloqueado — rejectedHost: "${rejectedHost}" (${message})`,
          fuenteRawKey || fuenteUrlKey
        );
      }
      onRejectedHost?.({ rejectedHost: rejectedHost || "(desconocido)", message });
      if (modoEmbed === "proxy") {
        setModoEmbed("sandbox");
        setProxyBlockedHost(null);
        setAutoSkipAviso(
          `HTTP 403 (${rejectedHost || embedHostLabel}) en túnel proxy — cambiando a Anti-Popups...`
        );
      } else {
        setProxyBlockedHost({ rejectedHost: rejectedHost || "(desconocido)", message });
        setIframeGate({
          key: activeIframeKey,
          status: "error",
          reason: `HTTP 403 en ${rejectedHost || embedHostLabel} (${message})`,
        });
      }
      limpiarIframeTimer();
      setIframeAviso("");
    };

    let postCheckTimer1 = null;
    let postCheckTimer2 = null;
    if (modoEmbed === "proxy") {
      const checkProxiedEmbedError = () => {
        if (cancelled || activeIframeKeyRef.current !== activeIframeKey) return;
        try {
          const txt = iframeRef.current?.contentDocument?.body?.innerText || "";
          const failMatch = txt.match(
            /(Verification failed|Remove sandbox attributes|Direct access blocked|Referrer check failed|HTTP\s*(?:403|404|502|503|504)|Host\s+bloqueado)/i
          );
          if (failMatch) {
            limpiarIframeTimer();
            setIframeGate((prev) =>
              prev.key === activeIframeKey && prev.status !== "error"
                ? {
                    key: activeIframeKey,
                    status: "error",
                    reason: `${failMatch[1]} en ${embedHostLabel} vía túnel proxy`,
                  }
                : prev
            );
          }
        } catch {
          // Cross-origin frame: no inspeccionar DOM
        }
      };
      postCheckTimer1 = setTimeout(checkProxiedEmbedError, 1200);
      postCheckTimer2 = setTimeout(checkProxiedEmbedError, 3000);
    }

    window.addEventListener("message", onMessage);

    return () => {
      cancelled = true;
      probeCtrl.abort();
      if (postCheckTimer1) clearTimeout(postCheckTimer1);
      if (postCheckTimer2) clearTimeout(postCheckTimer2);
      window.removeEventListener("message", onMessage);
      limpiarIframeTimer();
    };
  }, [
    activeIframeKey,
    embedHostLabel,
    evento?.id,
    fuenteUrlKey,
    fuenteRawKey,
    fuenteRefererKey,
    fuenteTipoKey,
    esReproductorHtml5,
    modoEmbed,
    demotedPromotedKeys,
    limpiarIframeTimer,
    onRejectedHost,
    setModoEmbed,
    isFreeLocked,
    shouldBlockForRelayGate,
  ]);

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

  // En Modo TV o Modo Canales, pasar automáticamente a pantalla completa al tener señal lista
  useEffect(() => {
    if ((!modoTv && !zappingMode) || !evento || (!fuenteActiva && !zappingMode) || autoFullscreenDoneRef.current) {
      return;
    }
    autoFullscreenDoneRef.current = true;
    const container = playerContainerRef.current;
    if (container && !document.fullscreenElement && typeof container.requestFullscreen === "function") {
      container.requestFullscreen().catch(() => {
        // Algunos navegadores bloquean fullscreen automático si pasó el gesto inicial; en Modo Canales se muestra a pantalla completa CSS 100vw×100vh igualmente
      });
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
      setIframeFailoverExhausted(false);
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
      setIframeFailoverExhausted(false);
      setIndiceActivo((prev) => (prev + 1) % fuentesFiltradas.length);
      return;
    }
    if (evento?.esCanalTv && onNextChannel) {
      onNextChannel();
    }
  }, [evento?.esCanalTv, fuentesFiltradas.length, onNextChannel, wakeTvOsd]);

  const cycleQualityLevel = useCallback(() => {
    if (!hlsRef.current || nivelesCalidad.length === 0) return;
    const options = [-1, ...nivelesCalidad.map((l) => l.index)];
    const curPos = options.indexOf(nivelCalidad);
    const nextVal = options[(curPos + 1) % options.length];
    setNivelCalidad(nextVal);
    hlsRef.current.currentLevel = nextVal;
    wakeTvOsd();
  }, [nivelCalidad, nivelesCalidad, wakeTvOsd]);

  // Conectar botones multimedia, color, zapping Arriba/Abajo y cambio de canal/servidor del mando Smart TV
  useEffect(() => {
    if (!evento) return;
    updateModalHandlers({
      zappingMode: Boolean(zappingMode),
      onPrevChannel,
      onNextChannel,
      onBack: (opts) => {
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
    toggleFullscreen,
    toggleMute,
    togglePlayPause,
    wakeTvOsd,
    zappingMode,
  ]);

  const servidoresPorIdioma = useMemo(() => {
    if (!evento || evento.esCanalTv) return { ES: [], AR: [], EN: [] };
    const compatibles = porDeporte(evento.deporte);
    const combinar = (lang) => {
      const primarios = compatibles.filter(
        (p) => (p.idiomaDefault || "EN") === lang
      );
      const extras = PROVEEDORES.filter(
        (p) =>
          (p.idiomaDefault || "EN") === lang &&
          !primarios.some((x) => x.id === p.id)
      );
      return [...primarios, ...extras];
    };
    return {
      ES: combinar("ES"),
      AR: combinar("AR"),
      EN: combinar("EN"),
    };
  }, [evento]);

  if (!evento) return null;

  const tituloEvento = evento.visitante
    ? `${evento.local} vs ${evento.visitante}`
    : evento.local;
  const queryEvento = [evento.local, evento.visitante].filter(Boolean).join(" ");
  const enDirecto = evento.estado === "EN DIRECTO";

  const togglePip = () => {
    const video = videoRef.current;
    if (!video || !document.pictureInPictureEnabled) return;
    if (document.pictureInPictureElement) {
      document.exitPictureInPicture().catch(() => {});
    } else {
      video.requestPictureInPicture?.().catch(() => {});
    }
  };

  const channelLabelNum = channelNumber > 0 ? `CH ${String(channelNumber).padStart(2, "0")}` : "";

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
      <VideoQualitySvgDefs />
      <div
        data-modal-content="true"
        className={`flex flex-col overflow-hidden bg-[#0B0F17] ${
          zappingMode
            ? "h-screen w-screen max-w-none rounded-none border-0 bg-black"
            : "max-h-[94vh] w-full max-w-5xl rounded-2xl border border-white/10 shadow-2xl"
        }`}
      >
        {/* Modal Header (oculto en Modo Canales zapping para pantalla completa limpia) */}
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

        {/* Scrollable Body */}
        <div className={zappingMode ? "flex-1 overflow-hidden p-0" : "flex-1 overflow-y-auto p-4 sm:p-6"}>
          {/* Language Selector (3 Idiomas: Español, Árabe, Inglés + Todos) */}
          {!evento.esCanalTv && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div
                role="group"
                aria-label="Elegir idioma de transmisión"
                className="flex flex-wrap items-center gap-1.5 rounded-lg border border-white/8 bg-[#10151E] p-1"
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
                      onClick={() => setIdiomaActivo(tab.id)}
                      className={`cursor-pointer whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold tabular-nums transition-colors ${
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
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-[#141A24] px-3 py-1.5 text-xs font-semibold text-zinc-200 transition-colors hover:border-white/25 hover:text-white disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${cargando ? "animate-spin" : ""}`}
                  />
                  Buscar más servidores
                </button>
              )}
            </div>
          )}

          {/* Auto-failover / Iframe timeout / 403 rejectedHost Notices */}
          {autoSkipAviso && (
            <div className="mb-3 flex items-center justify-between gap-3 rounded-lg border border-amber-400/25 bg-amber-400/10 px-3.5 py-2 text-xs text-amber-200">
              <span className="inline-flex items-center gap-2">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-300" />
                {autoSkipAviso}
              </span>
            </div>
          )}

          {proxyBlockedHost?.rejectedHost && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-400/25 bg-red-400/10 px-3.5 py-2 text-xs text-red-200">
              <span className="inline-flex flex-wrap items-center gap-1.5">
                <AlertCircle className="h-3.5 w-3.5 shrink-0 text-red-300" />
                <span>
                  Señal actual bloqueada (403) — añade a{" "}
                  <code className="font-mono text-red-100">ALLOWED_HOSTS</code>:
                </span>
                <strong className="font-mono text-white">
                  {proxyBlockedHost.rejectedHost}
                </strong>
              </span>
            </div>
          )}

          {!proxyBlockedHost?.rejectedHost && rejectedHosts.length > 0 && (
            <details className="mb-3 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-1.5 text-[11px] text-zinc-400">
              <summary className="cursor-pointer select-none font-medium text-zinc-300">
                {rejectedHosts.length} dominio(s) externo(s) omitido(s) por{" "}
                <code className="font-mono text-zinc-200">ALLOWED_HOSTS</code>
              </summary>
              <p className="mt-1 break-all font-mono text-zinc-400">
                {rejectedHosts.join(", ")}
              </p>
            </details>
          )}

          {iframeAviso && !esReproductorHtml5 && !proxyBlockedHost && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-400/25 bg-sky-400/10 px-3.5 py-2 text-xs text-sky-200">
              <span>{iframeAviso}</span>
              <div className="flex flex-wrap items-center gap-1.5">
                {fuentesFiltradas.length > 1 && (
                  <button
                    type="button"
                    data-focusable="true"
                    onClick={irSiguienteFuenteOCanal}
                    className="cursor-pointer rounded bg-white px-2.5 py-1 font-bold text-zinc-950 hover:bg-zinc-200"
                  >
                    Siguiente servidor
                  </button>
                )}
                {modoEmbed !== "direct" && (
                  <button
                    type="button"
                    onClick={() => setModoEmbed("direct")}
                    className="cursor-pointer rounded bg-white/15 px-2 py-1 font-semibold text-white hover:bg-white/25"
                  >
                    Directo
                  </button>
                )}
                {modoEmbed !== "proxy" && buildSafeProxyEmbedUrl(fuenteActiva) && (
                  <button
                    type="button"
                    onClick={() => setModoEmbed("proxy")}
                    className="cursor-pointer rounded bg-emerald-400/20 px-2 py-1 font-semibold text-emerald-200 hover:bg-emerald-400/30"
                  >
                    Túnel Proxy Pro
                  </button>
                )}
              </div>
            </div>
          )}

          {/* HTML5 + Embed Player Viewport (Fullscreen & Smart TV OSD Dock Container) */}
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
            onClick={
              zappingMode
                ? (e) => {
                    restaurarSonidoSiAutoMute();
                    if (e.target.closest("button")) return;
                    wakeTvOsd();
                    if ((modoTv || detectTvUserAgent()) && playerContainerRef.current?.requestPointerLock) {
                      try {
                        Promise.resolve(playerContainerRef.current.requestPointerLock()).catch(() => {});
                      } catch {
                        // ignorar si el navegador bloquea pointer lock
                      }
                    }
                  }
                : restaurarSonidoSiAutoMute
            }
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
                    Las cuentas sin suscripción hacen una pausa de 1 minuto cada
                    10 minutos en partidos y Canales TV.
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
            ) : cargando && fuentes.length === 0 ? (
              <div className="flex h-full w-full flex-col items-center justify-center gap-3 px-6 text-center">
                <Loader2 className="h-8 w-8 animate-spin text-emerald-400" />
                <div>
                  <p className="text-sm font-semibold text-white">
                    {zappingMode
                      ? `Sintonizando ${channelLabelNum ? `${channelLabelNum} · ` : ""}${tituloEvento}`
                      : "Verificando señales exactas para este partido"}
                  </p>
                  <p className="mt-1 text-xs text-zinc-400">
                    {zappingMode
                      ? "Conectando flujo en directo · Pulsa Arriba o Abajo en el mando para cambiar de canal"
                      : "Comprobando disponibilidad HTML5 y embeds en Español, Árabe e Inglés..."}
                  </p>
                </div>
              </div>
            ) : shouldBlockForRelayGate ? (
              relayHealth.status === "checking" || relayHealth.status === "idle" ? (
                <div className="flex h-full w-full flex-col items-center justify-center gap-3 px-6 text-center">
                  <Loader2 className="h-8 w-8 animate-spin text-amber-400" />
                  <div>
                    <p className="text-sm font-semibold text-white">
                      Comprobando disponibilidad de {tituloEvento}
                    </p>
                    <p className="mt-1 text-xs text-zinc-400">
                      Verificando si existe flujo HLS directo antes de abrir el reproductor...
                    </p>
                  </div>
                </div>
              ) : (
                <div
                  className={`relative z-10 flex h-full w-full flex-col items-center justify-center gap-3.5 bg-[#090D14] px-6 text-center ${
                    zappingMode ? "pb-24" : ""
                  }`}
                >
                  <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-amber-400/35 bg-amber-400/10 text-amber-300">
                    <AlertCircle className="h-6 w-6" />
                  </div>
                  <div className="max-w-lg space-y-1.5">
                    <h3 className="font-display text-base font-bold text-white sm:text-lg">
                      Este canal requiere relay externo
                    </h3>
                    <p className="text-xs leading-relaxed text-zinc-300 sm:text-sm">
                      El origen directo está bloqueado por operadora o protegido con Turnstile / IP
                      fija. Configura <code className="rounded bg-white/10 px-1.5 py-0.5 text-amber-300">VITE_RELAY_BASE</code> o pega tu URL propia en Cuenta → Propietario → Canales, o prueba con DNS 1.1.1.1 / VPN en España.
                    </p>
                    {relayHealth.detail && (
                      <p className="text-[11px] text-zinc-400">{relayHealth.detail}</p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      data-focusable="true"
                      onClick={() => {
                        setFallidos(new Set());
                        setHlsError("");
                        setIframeFailoverExhausted(false);
                        setIframeAutoDirectKeys(new Set());
                        setIframeGate({ key: "", status: "loading", reason: "" });
                        autoSkippedIframeKeysRef.current = new Set();
                        setIndiceActivo(0);
                        setRelayGateNonce((n) => n + 1);
                        onRetry?.(evento);
                      }}
                      className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-bold text-zinc-950 transition-colors hover:bg-zinc-200"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Reintentar
                    </button>
                    {fuentes.length > 0 && (
                      <button
                        type="button"
                        data-focusable="true"
                        onClick={() => {
                          setBypassRelayGate(true);
                          setFallidos(new Set());
                          setHlsError("");
                          setIframeFailoverExhausted(false);
                          setIframeAutoDirectKeys(new Set());
                          setIframeGate({ key: "", status: "loading", reason: "" });
                          autoSkippedIframeKeysRef.current = new Set();
                          setIndiceActivo(0);
                          setIframeReloadKey((k) => k + 1);
                          setReintentoNonce((n) => n + 1);
                        }}
                        className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-white/20 bg-[#141A24] px-4 py-2 text-xs font-semibold text-white transition-colors hover:border-white/35 hover:bg-[#1C2434]"
                      >
                        Probar respaldo web
                      </button>
                    )}
                  </div>
                </div>
              )
            ) : fuenteActiva ? (
              esReproductorHtml5 ? (
                <>
                  <video
                    ref={videoRef}
                    controls={!zappingMode && !modoTv && !enPantallaCompleta}
                    tabIndex={zappingMode || modoTv || enPantallaCompleta ? -1 : undefined}
                    disablePictureInPicture={zappingMode}
                    playsInline
                    autoPlay
                    onPlay={() => setReproduciendo(true)}
                    onPause={() => setReproduciendo(false)}
                    className={`h-full w-full bg-black object-contain ${
                      zappingMode ? "pointer-events-none" : ""
                    } ${
                      webglDrawingLive
                        ? "opacity-0"
                        : enhanceActive && !canUseWebglCas
                        ? "bm-gpu-enhance"
                        : ""
                    }`}
                  />
                  <WebGlCasCanvas
                    videoRef={videoRef}
                    active={canUseWebglCas}
                    sharpness={0.72}
                    onReady={handleWebglReady}
                    onFallback={handleWebglFallback}
                  />
                  {enhanceNotice && (
                    <div className="pointer-events-none absolute right-3 top-3 z-30 rounded-md border border-emerald-400/35 bg-black/85 px-3 py-1.5 text-xs font-semibold text-emerald-300">
                      {enhanceNotice}
                    </div>
                  )}
                  {!reproduciendoConfirmado && !hlsError && (
                    <div className="pointer-events-none absolute bottom-16 left-3 rounded-md bg-black/80 px-2.5 py-1 text-[11px] font-medium text-zinc-200">
                      Conectando señal HTML5 (salto automático si no responde)...
                    </div>
                  )}
                  {hlsError && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/90 p-6 text-center">
                      <AlertCircle className="h-8 w-8 text-amber-400" />
                      <p className="max-w-md text-sm text-zinc-200">{hlsError}</p>
                      <div className="flex flex-wrap justify-center gap-2">
                        <button
                          type="button"
                          data-focusable="true"
                          onClick={() => {
                            setFallidos(new Set());
                            setReintentoNonce((n) => n + 1);
                          }}
                          className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-white px-4 py-2 text-xs font-bold text-zinc-950 transition-colors hover:bg-zinc-200"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          Reintentar
                        </button>
                        {idiomaActivo !== "ALL" && conteoIdiomas.EN > 0 && (
                          <button
                            type="button"
                            data-focusable="true"
                            onClick={() => setIdiomaActivo("EN")}
                            className="cursor-pointer rounded-lg border border-white/20 bg-[#141A24] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E2636]"
                          >
                            Cambiar a Inglés ({conteoIdiomas.EN})
                          </button>
                        )}
                        <a
                          href={fuenteActiva.rawUrl || fuenteActiva.url}
                          data-focusable="true"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-[#141A24] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E2636]"
                        >
                          Abrir fuente original
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      </div>
                    </div>
                  )}
                </>
              ) : iframeGate.key === activeIframeKey && iframeGate.status === "error" ? (
                <div
                  className={`relative z-10 flex h-full w-full flex-col items-center justify-center gap-3.5 bg-[#090D14] px-6 text-center ${
                    zappingMode ? "pb-24" : ""
                  }`}
                >
                  <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-red-400/35 bg-red-400/10 text-red-300">
                    <AlertCircle className="h-6 w-6" />
                  </div>
                  <div className="max-w-lg space-y-1.5">
                    <h3 className="font-display text-base font-bold text-white sm:text-lg">
                      No se pudo abrir el reproductor externo ({embedHostLabel})
                    </h3>
                    <p className="text-xs leading-relaxed text-zinc-300 sm:text-sm">
                      {iframeGate.reason}
                    </p>
                    {fuenteActiva.extractorDiagnostics && (
                      <p className="text-[11px] text-zinc-400">
                        Extractor previo: {fuenteActiva.extractorDiagnostics}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      data-focusable="true"
                      onClick={() => {
                        setIframeFailoverExhausted(false);
                        setIframeGate({ key: activeIframeKey, status: "loading", reason: "" });
                        setIframeReloadKey((k) => k + 1);
                      }}
                      className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-bold text-zinc-950 transition-colors hover:bg-zinc-200"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Reintentar
                    </button>
                    {fuentesFiltradas.length > 1 && (
                      <button
                        type="button"
                        data-focusable="true"
                        onClick={irSiguienteFuenteOCanal}
                        className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-white/20 bg-[#141A24] px-4 py-2 text-xs font-semibold text-white transition-colors hover:border-white/35 hover:bg-[#1C2434]"
                      >
                        Siguiente servidor
                      </button>
                    )}
                    {modoEmbed !== "direct" && (
                      <button
                        type="button"
                        data-focusable="true"
                        onClick={() => setModoEmbed("direct")}
                        className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-white/20 bg-[#141A24] px-4 py-2 text-xs font-semibold text-white transition-colors hover:border-white/35 hover:bg-[#1C2434]"
                      >
                        Probar Directo
                      </button>
                    )}
                    {modoEmbed !== "proxy" && buildSafeProxyEmbedUrl(fuenteActiva) && (
                      <button
                        type="button"
                        data-focusable="true"
                        onClick={() => setModoEmbed("proxy")}
                        className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-400/35 bg-emerald-400/15 px-4 py-2 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-400/25"
                      >
                        Túnel Proxy Pro
                      </button>
                    )}
                    <a
                      href={fuenteActiva.rawUrl || fuenteActiva.url}
                      data-focusable="true"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/20 bg-[#141A24] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1C2434]"
                    >
                      Abrir fuente original
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                </div>
              ) : (
                <div className="relative h-full w-full bg-black">
                  {iframeGate.key === activeIframeKey && iframeGate.status === "loading" && (
                    <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-black/85 px-6 text-center">
                      <Loader2 className="h-7 w-7 animate-spin text-amber-400" />
                      <p className="text-xs font-semibold text-zinc-200">
                        Conectando con {embedHostLabel}...
                      </p>
                    </div>
                  )}
                  <iframe
                    ref={iframeRef}
                    key={activeIframeKey}
                    src={
                      modoEmbed === "proxy" && buildSafeProxyEmbedUrl(fuenteActiva)
                        ? buildSafeProxyEmbedUrl(fuenteActiva)
                        : fuenteActiva.url
                    }
                    onLoad={(ev) => {
                      if (iframeRef.current && ev.currentTarget !== iframeRef.current) return;
                      if (activeIframeKeyRef.current !== activeIframeKey) return;
                      limpiarIframeTimer();
                      try {
                        const href = iframeRef.current?.contentWindow?.location?.href;
                        if (href === "about:blank") {
                          setIframeGate((prev) =>
                            prev.key === activeIframeKey
                              ? {
                                  key: activeIframeKey,
                                  status: "error",
                                  reason: `Iframe vacío (about:blank) en ${embedHostLabel}`,
                                }
                              : prev
                          );
                          return;
                        }
                      } catch {
                        // Cross-origin: SOP impide leer location, significa que cargó un documento externo real
                      }

                      if (modoEmbed === "proxy") {
                        try {
                          const txt = iframeRef.current?.contentDocument?.body?.innerText || "";
                          const failMatch = txt.match(
                            /(Verification failed|Remove sandbox attributes|Direct access blocked|Referrer check failed|HTTP\s*(?:403|404|502|503|504)|Host\s+bloqueado)/i
                          );
                          if (failMatch) {
                            setIframeGate({
                              key: activeIframeKey,
                              status: "error",
                              reason: `${failMatch[1]} en ${embedHostLabel} vía túnel proxy`,
                            });
                            return;
                          }
                        } catch {
                          // Cross-origin frame: no inspeccionar DOM
                        }
                      }

                      setIframeGate((prev) =>
                        prev.key === activeIframeKey && prev.status !== "error"
                          ? { key: activeIframeKey, status: "ready", reason: "" }
                          : prev
                      );
                    }}
                    title={`${tituloEvento} - ${fuenteActiva.proveedor}`}
                    tabIndex={zappingMode ? -1 : undefined}
                    className={`h-full w-full border-0 bg-black ${
                      zappingMode ? "pointer-events-none" : ""
                    }`}
                    {...(modoEmbed === "sandbox"
                      ? {
                          sandbox:
                            "allow-scripts allow-same-origin allow-popups allow-forms allow-presentation",
                        }
                      : {})}
                    allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
                    allowFullScreen
                    referrerPolicy="strict-origin-when-cross-origin"
                  />
                </div>
              )
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-3 px-6 text-center">
                <Tv className="h-9 w-9 text-zinc-500" />
                <div className="max-w-md">
                  <p className="text-sm font-semibold text-white">
                    {idiomaActivo !== "ALL" && fuentes.length > 0
                      ? `No hay señales exactas de este partido en ${formatearIdioma(idiomaActivo)}`
                      : "No se detectaron señales automáticas para este partido todavía"}
                  </p>
                  <p className="mt-1 text-xs text-zinc-400">
                    {idiomaActivo !== "ALL" && conteoIdiomas.EN > 0
                      ? "Puedes cambiar al instante a Inglés o abrir los servidores del partido abajo."
                      : "Prueba otro idioma, reintenta la búsqueda o abre uno de los servidores directos de abajo."}
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  {idiomaActivo !== "ALL" && conteoIdiomas.EN > 0 && (
                    <button
                      type="button"
                      data-focusable="true"
                      onClick={() => setIdiomaActivo("EN")}
                      className="cursor-pointer rounded-lg bg-white px-4 py-2 text-xs font-bold text-zinc-950 transition-colors hover:bg-zinc-200"
                    >
                      Cambiar a Inglés ({conteoIdiomas.EN})
                    </button>
                  )}
                  {idiomaActivo !== "ALL" && fuentes.length > 0 && (
                    <button
                      type="button"
                      data-focusable="true"
                      onClick={() => setIdiomaActivo("ALL")}
                      className="cursor-pointer rounded-lg border border-white/20 bg-[#141A24] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E2636]"
                    >
                      Ver todos ({fuentes.length})
                    </button>
                  )}
                  {onRetry && (
                    <button
                      type="button"
                      data-focusable="true"
                      onClick={() => onRetry(evento)}
                      className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-white/20 bg-[#141A24] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E2636]"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Reintentar extracción
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Barra OSD Smart TV (100% manejable con cruceta y botón OK sin ratón) */}
            {(zappingMode || ((fuenteActiva) && (modoTv || enPantallaCompleta))) &&
              (tvOsdVisible || !reproduciendo || hlsError || (cargando && fuentes.length === 0)) && (
                <div
                  data-tv-osd="true"
                  className="absolute inset-x-0 bottom-0 z-30 bg-gradient-to-t from-black/95 via-black/80 to-transparent px-4 pb-4 pt-10 sm:px-6"
                >
                  <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2 text-xs text-zinc-300">
                    <div className="flex min-w-0 items-baseline gap-2.5">
                      {channelLabelNum && (
                        <span className="shrink-0 font-mono text-sm font-bold text-amber-400 tabular-nums">
                          {channelLabelNum}
                          {channelTotal > 0 ? `/${channelTotal}` : ""}
                        </span>
                      )}
                      <span className="truncate font-display text-base font-bold text-white sm:text-lg">
                        {tituloEvento}
                      </span>
                      <span aria-hidden="true" className="text-zinc-500">
                        ·
                      </span>
                      <span className="hidden truncate text-xs text-zinc-300 sm:inline">
                        {fuenteActiva
                          ? fuenteActiva.canal && fuenteActiva.canal !== fuenteActiva.proveedor
                            ? fuenteActiva.canal
                            : fuenteActiva.proveedor
                          : evento.liga}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
                      {zappingMode
                        ? "▲/▼ o L1/R1 Canal · ◀/▶ Botones · OK/X Pausa-Directo · O/Atrás Salir"
                        : "Cruceta: mover · OK: elegir · CH±: cambiar señal · Atrás: salir"}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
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
                          className="inline-flex min-h-[44px] cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg bg-white px-4 py-2 text-xs font-bold text-zinc-950"
                        >
                          ▲ Canal ant.
                        </button>
                        <button
                          type="button"
                          data-focusable="true"
                          onClick={() => {
                            wakeTvOsd();
                            onNextChannel();
                          }}
                          className="inline-flex min-h-[44px] cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg bg-white px-4 py-2 text-xs font-bold text-zinc-950"
                        >
                          ▼ Sig. canal
                        </button>
                      </>
                    )}

                    {fuenteActiva && esReproductorHtml5 && (
                      <>
                        <button
                          type="button"
                          data-focusable="true"
                          data-tv-osd-first={!zappingMode ? "true" : undefined}
                          onClick={togglePlayPause}
                          className={`inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg px-4 py-2 text-xs font-bold ${
                            zappingMode
                              ? "border border-white/20 bg-[#141A24] text-white"
                              : "bg-white text-zinc-950"
                          }`}
                        >
                          {reproduciendo ? (
                            <Pause className="h-4 w-4" />
                          ) : (
                            <Play className="h-4 w-4 fill-current" />
                          )}
                          {reproduciendo ? "Pausar" : "Reproducir"}
                        </button>
                        <button
                          type="button"
                          data-focusable="true"
                          onClick={toggleMute}
                          className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/20 bg-[#141A24] px-3.5 py-2 text-xs font-semibold text-white"
                        >
                          {silenciado ? (
                            <VolumeX className="h-4 w-4" />
                          ) : (
                            <Volume2 className="h-4 w-4" />
                          )}
                          {silenciado ? "Sonido" : "Silenciar"}
                        </button>
                        {nivelesCalidad.length > 0 && (
                          <button
                            type="button"
                            data-focusable="true"
                            onClick={cycleQualityLevel}
                            className="inline-flex min-h-[44px] cursor-pointer items-center whitespace-nowrap rounded-lg border border-white/20 bg-[#141A24] px-3.5 py-2 text-xs font-semibold text-white tabular-nums"
                          >
                            Calidad:{" "}
                            {nivelCalidad === -1
                              ? "Auto"
                              : nivelesCalidad.find((l) => l.index === nivelCalidad)?.label ||
                                "Auto"}
                          </button>
                        )}
                        <button
                          type="button"
                          data-focusable="true"
                          onClick={cycleEnhanceMode}
                          className={`inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border px-3.5 py-2 text-xs font-semibold ${
                            enhanceActive
                              ? "border-emerald-400/45 bg-emerald-400/15 text-emerald-200"
                              : "border-white/20 bg-[#141A24] text-white"
                          }`}
                        >
                          <Focus className="h-4 w-4" />
                          {formatEnhanceButtonLabel(enhanceMode, enhanceActive)}
                        </button>
                      </>
                    )}

                    {(fuentesFiltradas.length > 1 ||
                      (!zappingMode &&
                        evento.esCanalTv &&
                        (onPrevChannel || onNextChannel))) && (
                      <>
                        <button
                          type="button"
                          data-focusable="true"
                          data-tv-osd-first={!zappingMode && !esReproductorHtml5 ? "true" : undefined}
                          onClick={irAnteriorFuenteOCanal}
                          className="inline-flex min-h-[44px] cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-white/20 bg-[#141A24] px-3.5 py-2 text-xs font-semibold text-white"
                        >
                          <ChevronLeft className="h-4 w-4" />
                          {fuentesFiltradas.length > 1 ? "Srv Ant." : "Canal Ant."}
                        </button>
                        <button
                          type="button"
                          data-focusable="true"
                          onClick={irSiguienteFuenteOCanal}
                          className="inline-flex min-h-[44px] cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-white/20 bg-[#141A24] px-3.5 py-2 text-xs font-semibold text-white"
                        >
                          {fuentesFiltradas.length > 1 ? "Sig. Servidor" : "Sig. Canal"}
                          <ChevronRight className="h-4 w-4" />
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      data-focusable="true"
                      onClick={toggleFullscreen}
                      className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/20 bg-[#141A24] px-3.5 py-2 text-xs font-semibold text-white"
                    >
                      {enPantallaCompleta ? (
                        <Minimize2 className="h-4 w-4" />
                      ) : (
                        <Maximize2 className="h-4 w-4" />
                      )}
                      {enPantallaCompleta ? "Salir pantalla" : "Pantalla completa"}
                    </button>

                    <button
                      type="button"
                      data-focusable="true"
                      onClick={handleClose}
                      className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-red-400/35 bg-red-500/20 px-4 py-2 text-xs font-bold text-red-100"
                    >
                      <X className="h-4 w-4" />
                      {zappingMode ? "Salir canales" : "Cerrar"}
                    </button>
                  </div>
                </div>
              )}
          </div>

          {/* HTML5 Player Controls & Active Server Bar (oculto en zapping fullscreen) */}
          {!zappingMode && fuenteActiva && !shouldBlockForRelayGate && (
            <div className="mt-3 space-y-3 border-b border-white/8 pb-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-300">
                  <span className="font-semibold text-white">
                    {fuenteActiva.canal && fuenteActiva.canal !== fuenteActiva.proveedor
                      ? `${fuenteActiva.canal} · ${fuenteActiva.proveedor}`
                      : fuenteActiva.proveedor}
                  </span>
                  <span aria-hidden="true" className="text-zinc-600">
                    ·
                  </span>
                  <span
                    className={`font-mono uppercase ${
                      esReproductorHtml5
                        ? fuenteActiva.verificado
                          ? "text-emerald-400"
                          : "text-zinc-300"
                        : "text-amber-400"
                    }`}
                  >
                    {esReproductorHtml5
                      ? fuenteActiva.promotedFromTunnel
                        ? "HTML5 · Túnel Directo"
                        : fuenteActiva.verificado
                        ? "HTML5 Verificado"
                        : "HTML5 / HLS"
                      : "Embed exacto"}
                  </span>
                  <span aria-hidden="true" className="text-zinc-600">
                    ·
                  </span>
                  <span className="font-mono font-bold text-white tabular-nums">
                    {resolucionEnVivo
                      ? `${
                          Number(resolucionEnVivo.split("x")[1] || 0) >= 1080
                            ? "1080p"
                            : Number(resolucionEnVivo.split("x")[1] || 0) >= 720
                            ? "720p"
                            : fuenteActiva.calidad || "HD"
                        } (${resolucionEnVivo})`
                      : fuenteActiva.resolucionExacta
                      ? `${fuenteActiva.calidad} (${fuenteActiva.resolucionExacta})`
                      : fuenteActiva.calidad || "720p"}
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
                        {streamClass === "C-drm"
                          ? "DRM"
                          : streamClass === "B-token"
                          ? "Token"
                          : "Directo"}
                      </span>
                    </>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {esReproductorHtml5 && (
                    <>
                      {nivelesCalidad.length > 0 && (
                        <select
                          aria-label="Seleccionar calidad de vídeo"
                          value={nivelCalidad}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setNivelCalidad(val);
                            if (hlsRef.current) {
                              hlsRef.current.currentLevel = val;
                            }
                          }}
                          className="cursor-pointer rounded-lg border border-white/15 bg-[#141A24] px-2.5 py-1.5 text-xs font-semibold text-white tabular-nums outline-none hover:border-white/30"
                        >
                          <option value={-1}>Auto</option>
                          {nivelesCalidad.map((lvl) => (
                            <option key={lvl.index} value={lvl.index}>
                              {lvl.label}
                            </option>
                          ))}
                        </select>
                      )}
                      <button
                        type="button"
                        data-focusable="true"
                        onClick={cycleEnhanceMode}
                        title={
                          upgrade1080Status === "checking"
                            ? "Buscando señal 1080p alternativa..."
                            : "Se activa automáticamente en señales 720p o inferiores"
                        }
                        className={`inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                          enhanceActive
                            ? "border-emerald-400/45 bg-emerald-400/15 text-emerald-200 hover:bg-emerald-400/25"
                            : "border-white/10 bg-[#141A24] text-zinc-200 hover:border-white/25 hover:text-white"
                        }`}
                      >
                        <Focus className="h-3.5 w-3.5" />
                        <span>{formatEnhanceButtonLabel(enhanceMode, enhanceActive)}</span>
                        {upgrade1080Status === "checking" && (
                          <Loader2 className="h-3 w-3 animate-spin text-amber-300" />
                        )}
                      </button>
                      <button
                        type="button"
                        data-focusable="true"
                        onClick={togglePlayPause}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-[#141A24] px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:border-white/25 hover:text-white"
                      >
                        {reproduciendo ? (
                          <Pause className="h-3.5 w-3.5" />
                        ) : (
                          <Play className="h-3.5 w-3.5" />
                        )}
                        {reproduciendo ? "Pausar" : "Reproducir"}
                      </button>
                      <button
                        type="button"
                        data-focusable="true"
                        onClick={toggleMute}
                        aria-label={silenciado ? "Activar sonido" : "Silenciar"}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-[#141A24] px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:border-white/25 hover:text-white"
                      >
                        {silenciado ? (
                          <VolumeX className="h-3.5 w-3.5" />
                        ) : (
                          <Volume2 className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        data-focusable="true"
                        onClick={togglePip}
                        aria-label="Modo Picture-in-Picture"
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-[#141A24] px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:border-white/25 hover:text-white"
                      >
                        <PictureInPicture2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        data-focusable="true"
                        onClick={toggleFullscreen}
                        aria-label="Pantalla completa"
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-[#141A24] px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:border-white/25 hover:text-white"
                      >
                        <Maximize2 className="h-3.5 w-3.5" />
                      </button>
                      {fuenteActiva.tipo === "hls" && (
                        <button
                          type="button"
                          data-focusable="true"
                          onClick={() => setHlsFullMode((prev) => !prev)}
                          title="Opción manual: desactivada por defecto para ahorrar cuota del Worker"
                          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                            hlsFullMode
                              ? "border-amber-400/50 bg-amber-400/15 text-amber-200"
                              : "border-white/10 bg-[#141A24] text-zinc-300 hover:border-white/25 hover:text-white"
                          }`}
                        >
                          {hlsFullMode ? "Proxy completo activo" : "Enrutar segmentos"}
                        </button>
                      )}
                      <button
                        type="button"
                        data-focusable="true"
                        onClick={() => setReintentoNonce((n) => n + 1)}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-[#141A24] px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:border-white/25 hover:text-white"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Recargar
                      </button>
                    </>
                  )}
                  {!esReproductorHtml5 && (
                    <div
                      role="group"
                      aria-label="Modo de reproductor embed"
                      className="inline-flex items-center rounded-lg border border-white/10 bg-[#10151E] p-0.5"
                    >
                      {[
                        { id: "direct", label: "Directo" },
                        { id: "sandbox", label: "Anti-Popups" },
                        ...(buildSafeProxyEmbedUrl(fuenteActiva)
                          ? [{ id: "proxy", label: "Túnel Proxy Pro" }]
                          : []),
                      ].map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          data-focusable="true"
                          onClick={() => setModoEmbed(m.id)}
                          className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                            modoEmbed === m.id
                              ? m.id === "proxy"
                                ? "bg-emerald-400 text-zinc-950"
                                : "bg-white text-zinc-950"
                              : "text-zinc-300 hover:text-white"
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  )}
                  {fuentesFiltradas.length > 1 && (
                    <button
                      type="button"
                      data-focusable="true"
                      onClick={() => {
                        setAutoSkipAviso("");
                        setIndiceActivo(
                          (prev) => (prev + 1) % fuentesFiltradas.length
                        );
                      }}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-[#141A24] px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:border-white/25 hover:text-white"
                    >
                      Siguiente servidor
                    </button>
                  )}
                  {!esReproductorHtml5 && (
                    <button
                      type="button"
                      data-focusable="true"
                      onClick={() => {
                        setIframeAviso("");
                        setProxyBlockedHost(null);
                        setIframeReloadKey((k) => k + 1);
                      }}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-[#141A24] px-3 py-1.5 text-xs font-semibold text-zinc-200 transition-colors hover:border-white/25 hover:text-white"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Recargar
                    </button>
                  )}

                  <a
                    href={fuenteActiva.rawUrl || fuenteActiva.url}
                    data-focusable="true"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-zinc-950 transition-colors hover:bg-zinc-200"
                  >
                    Abrir fuente original
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>

              {!esReproductorHtml5 && (
                <div className="space-y-1.5 rounded-lg border border-white/8 bg-[#10151E] px-3 py-2 text-xs text-zinc-400">
                  <p>
                    {modoEmbed === "proxy"
                      ? "Túnel Proxy Pro activo (sin sandbox bloqueante; filtro anti-anuncios y bloqueo de popups en tiempo real). Si la fuente muestra «Verification failed» o no arranca, pulsa «Siguiente servidor» o «Directo»."
                      : modoEmbed === "sandbox"
                      ? "Modo Anti-Popups activo. Si tu operadora bloquea la conexión («Se ha restablecido la conexión»), pulsa «Siguiente servidor» para usar otro túnel o prueba «Túnel Proxy Pro»."
                      : "Modo Directo compatible (ideal para Turnstile sin bloqueo de sandbox). Si tu operadora lo bloquea o salen anuncios, cambia a «Túnel Proxy Pro» o pulsa «Siguiente servidor»."}
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    En Smart TV sin extensiones, los anuncios de terceros dentro del propio reproductor se bloquean a nivel de red usando AdGuard DNS o NextDNS.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Extracted Servers Switcher */}
          {!zappingMode && fuentesFiltradas.length > 0 && (
            <div className="mt-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-zinc-300">
                  Servidores del partido ({fuentesFiltradas.length})
                </h3>
                {cargando && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-zinc-400">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Verificando señales...
                  </span>
                )}
              </div>
              <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {fuentesFiltradas.map((src, idx) => {
                  const activa = idx === indiceActivo;
                  const isHtml5 = src.tipo === "hls" || src.tipo === "html5";
                  const estaCaido = fallidos.has(src.url);
                  const labelPrincipal =
                    src.canal && src.canal !== src.proveedor
                      ? src.canal
                      : src.proveedor;
                  const estadoLabel = estaCaido
                    ? "Sin respuesta"
                    : isHtml5
                    ? src.verificado
                      ? "HTML5 Verificado"
                      : "HTML5 / HLS"
                    : "Embed exacto";

                  return (
                    <button
                      key={`${src.proveedorId}-${src.url}-${idx}`}
                      type="button"
                      data-focusable="true"
                      onClick={() => {
                        setAutoSkipAviso("");
                        setHlsError("");
                        setIframeFailoverExhausted(false);
                        setIndiceActivo(idx);
                      }}
                      className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-3.5 py-2.5 text-left transition-colors ${
                        activa
                          ? "border-white bg-white text-zinc-950"
                          : estaCaido
                          ? "border-white/5 bg-[#0D1119] text-zinc-500 hover:border-white/15"
                          : "border-white/8 bg-[#121822] text-zinc-200 hover:border-white/20 hover:bg-[#171F2C]"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold">
                          {labelPrincipal}
                        </p>
                        <p
                          className={`mt-0.5 truncate text-[11px] tabular-nums ${
                            activa
                              ? "text-zinc-700"
                              : estaCaido
                              ? "text-zinc-600"
                              : "text-zinc-400"
                          }`}
                        >
                          {estadoLabel} · {src.resolucionExacta || src.calidad || "720p"} ·{" "}
                          {normalizarIdioma(src.idioma)} · {src.proveedor}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 font-mono text-[11px] font-semibold tabular-nums ${
                          activa
                            ? "text-zinc-950"
                            : estaCaido
                            ? "text-red-400/70"
                            : isHtml5 && src.verificado
                            ? "text-emerald-400"
                            : isHtml5
                            ? "text-zinc-400"
                            : "text-amber-400"
                        }`}
                      >
                        {src.calidad || `S${idx + 1}`}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Full Multi-Language Backup Server Directory (ES, AR, EN) */}
          {!evento.esCanalTv && (
            <div className="mt-6 space-y-4 border-t border-white/8 pt-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-xs font-semibold text-zinc-300">
                  Todos los proveedores de respaldo por idioma ({PROVEEDORES.length})
                </h3>
                <span className="text-[11px] text-zinc-500">
                  Abre cualquier sitio directo en pestaña nueva si lo prefieres
                </span>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {[
                  { key: "ES", titulo: "Proveedores en Español (ES)" },
                  { key: "AR", titulo: "Proveedores en Árabe (AR)" },
                  { key: "EN", titulo: "Proveedores en Inglés (EN)" },
                ].map((grupo) => (
                  <div
                    key={grupo.key}
                    className="rounded-xl border border-white/8 bg-[#10151E] p-3.5"
                  >
                    <p className="text-xs font-bold text-white">{grupo.titulo}</p>
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {servidoresPorIdioma[grupo.key].map((prov) => (
                        <a
                          key={`${grupo.key}-${prov.id}`}
                          href={prov.buildSearchHurl(queryEvento, evento)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#161D29] px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 transition-colors hover:border-white/30 hover:text-white"
                        >
                          {prov.nombre}
                          <ExternalLink className="h-3 w-3 text-zinc-400" />
                        </a>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
function daddyliveStatusText(target) {
  if (!target || typeof target !== "object") return "";
  if (target.status === "blocked") {
    const codeStr = target.httpStatus ? `HTTP ${target.httpStatus}` : "403/503";
    return `Origen dlstreams.pk: ${codeStr} (Turnstile / antibot).`;
  }
  if (target.status === "fail") {
    const codeStr = target.httpStatus ? `HTTP ${target.httpStatus}` : "Timeout / CORS";
    return `Origen dlstreams.pk: ${codeStr}.`;
  }
  if (target.status === "ok") {
    if (target.httpStatus >= 300 && target.httpStatus < 400) {
      return `Origen dlstreams.pk: redirección HTTP ${target.httpStatus} — usando respaldo directo.`;
    }
    return `Origen dlstreams.pk: HTTP ${target.httpStatus || 200} en HTML — el flujo HLS exige relay con IP fija y cookies.`;
  }
  return "";
}
