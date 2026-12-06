import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Hls from "hls.js";
import {
  AlertCircle,
  ExternalLink,
  Loader2,
  Maximize2,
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
import { PROVEEDORES, porDeporte } from "../providers/index.js";

const FAILOVER_TIMEOUT_MS = 5000;

function normalizarHlsRelativa(url) {
  if (!url) return "";
  if (url.startsWith("/api/hls") || url.startsWith("/api/proxy")) return url;
  return `/api/hls?url=${encodeURIComponent(url)}`;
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
  onClose,
  onRetry,
}) {
  const [idiomaActivo, setIdiomaActivo] = useState("ALL");
  const [indiceActivo, setIndiceActivo] = useState(0);
  const [hlsError, setHlsError] = useState("");
  const [autoSkipAviso, setAutoSkipAviso] = useState("");
  const [reintentoNonce, setReintentoNonce] = useState(0);
  const [reproduciendo, setReproduciendo] = useState(true);
  const [reproduciendoConfirmado, setReproduciendoConfirmado] = useState(false);
  const [silenciado, setSilenciado] = useState(false);
  const [fallidos, setFallidos] = useState(() => new Set());
  const [nivelesCalidad, setNivelesCalidad] = useState([]);
  const [nivelCalidad, setNivelCalidad] = useState(-1);
  const [modoEmbed, setModoEmbed] = useState("direct");
  const [resolucionEnVivo, setResolucionEnVivo] = useState("");

  const videoRef = useRef(null);
  const hlsRef = useRef(null);
  const watchdogRef = useRef(null);

  const limpiarWatchdog = useCallback(() => {
    if (watchdogRef.current) {
      clearTimeout(watchdogRef.current);
      watchdogRef.current = null;
    }
  }, []);

  useEffect(() => {
    setIdiomaActivo("ALL");
    setIndiceActivo(0);
    setHlsError("");
    setAutoSkipAviso("");
    setReproduciendo(true);
    setReproduciendoConfirmado(false);
    setFallidos(new Set());
    setNivelesCalidad([]);
    setNivelCalidad(-1);
    setModoEmbed("direct");
    setResolucionEnVivo("");
    limpiarWatchdog();
  }, [evento?.id, limpiarWatchdog]);

  useEffect(() => {
    if (!evento) return undefined;
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [evento, onClose]);

  const conteoIdiomas = useMemo(() => {
    const counts = { ALL: fuentes.length, ES: 0, AR: 0, EN: 0 };
    for (const f of fuentes) {
      const lang = normalizarIdioma(f.idioma);
      counts[lang] += 1;
    }
    return counts;
  }, [fuentes]);

  const fuentesFiltradas = useMemo(() => {
    if (idiomaActivo === "ALL") return fuentes;
    return fuentes.filter((f) => normalizarIdioma(f.idioma) === idiomaActivo);
  }, [fuentes, idiomaActivo]);

  useEffect(() => {
    setIndiceActivo(0);
    setHlsError("");
    setAutoSkipAviso("");
    setReproduciendoConfirmado(false);
    setFallidos(new Set());
  }, [idiomaActivo]);

  useEffect(() => {
    if (indiceActivo >= fuentesFiltradas.length && fuentesFiltradas.length > 0) {
      setIndiceActivo(0);
    }
  }, [fuentesFiltradas.length, indiceActivo]);

  const fuenteActiva = fuentesFiltradas[indiceActivo] || null;
  const esReproductorHtml5 =
    fuenteActiva &&
    (fuenteActiva.tipo === "hls" || fuenteActiva.tipo === "html5");

  const saltarASiguienteServidor = useCallback(
    (razon) => {
      limpiarWatchdog();
      if (!fuenteActiva) return;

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
        } else {
          setAutoSkipAviso("");
          setHlsError(
            "Los servidores HTML5 probados no respondieron desde esta red. Cambia de idioma o abre una fuente alternativa."
          );
        }
        return nextSet;
      });
    },
    [fuenteActiva, fuentesFiltradas, indiceActivo, limpiarWatchdog]
  );

  useEffect(() => {
    limpiarWatchdog();
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
    setHlsError("");
    setReproduciendoConfirmado(false);
    setNivelesCalidad([]);
    setNivelCalidad(-1);
    setModoEmbed("direct");
    setResolucionEnVivo("");

    if (!evento || !fuenteActiva || !esReproductorHtml5) {
      return undefined;
    }

    const video = videoRef.current;
    if (!video) return undefined;

    let cancelado = false;

    // 5-second watchdog: auto-skip if server stalls or stays spinning
    watchdogRef.current = setTimeout(() => {
      if (!cancelado) {
        saltarASiguienteServidor("Servidor lento (>5s sin señal)");
      }
    }, FAILOVER_TIMEOUT_MS);

    const marcarReproduciendo = () => {
      if (cancelado) return;
      limpiarWatchdog();
      setReproduciendoConfirmado(true);
      setHlsError("");
      setAutoSkipAviso("");
    };

    const actualizarResolucionVideo = () => {
      if (cancelado || !video.videoWidth || !video.videoHeight) return;
      setResolucionEnVivo(`${video.videoWidth}x${video.videoHeight}`);
    };

    video.addEventListener("playing", marcarReproduciendo);
    video.addEventListener("loadeddata", marcarReproduciendo);
    video.addEventListener("loadedmetadata", actualizarResolucionVideo);
    video.addEventListener("resize", actualizarResolucionVideo);

    if (fuenteActiva.tipo === "html5") {
      video.src = fuenteActiva.url;
      video.play().catch(() => {});
      const onError = () => {
        if (!cancelado) {
          saltarASiguienteServidor("Error al cargar HTML5");
        }
      };
      video.addEventListener("error", onError);
      return () => {
        cancelado = true;
        limpiarWatchdog();
        video.removeEventListener("playing", marcarReproduciendo);
        video.removeEventListener("loadeddata", marcarReproduciendo);
        video.removeEventListener("loadedmetadata", actualizarResolucionVideo);
        video.removeEventListener("resize", actualizarResolucionVideo);
        video.removeEventListener("error", onError);
        video.removeAttribute("src");
      };
    }

    const streamUrl = normalizarHlsRelativa(fuenteActiva.url);

    if (Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: true,
        maxBufferLength: 30,
        backBufferLength: 30,
        manifestLoadingTimeOut: 4500,
        manifestLoadingMaxRetry: 1,
        levelLoadingTimeOut: 4500,
        fragLoadingTimeOut: 4500,
        fragLoadingMaxRetry: 1,
      });
      hlsRef.current = hls;

      let recoveredMedia = false;

      hls.loadSource(streamUrl);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, (_, data) => {
        if (cancelado) return;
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
              .sort(
                (a, b) =>
                  b.height - a.height || b.bitrate - a.bitrate
              )
          : [];
        setNivelesCalidad(parsedLevels);
        if (parsedLevels.length > 0) {
          const topLevel = parsedLevels[0];
          if (parsedLevels.length > 1) {
            hls.currentLevel = topLevel.index;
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
        video.play().catch(() => {});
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
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !recoveredMedia) {
          recoveredMedia = true;
          hls.recoverMediaError();
          return;
        }
        hls.destroy();
        hlsRef.current = null;
        saltarASiguienteServidor("Señal HLS bloqueada o caída");
      });

      return () => {
        cancelado = true;
        limpiarWatchdog();
        video.removeEventListener("playing", marcarReproduciendo);
        video.removeEventListener("loadeddata", marcarReproduciendo);
        video.removeEventListener("loadedmetadata", actualizarResolucionVideo);
        video.removeEventListener("resize", actualizarResolucionVideo);
        hls.destroy();
        hlsRef.current = null;
      };
    }

    if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = streamUrl;
      video.play().catch(() => {});
      const handleNativeError = () => {
        if (!cancelado) {
          saltarASiguienteServidor("Flujo HLS no respondió");
        }
      };
      video.addEventListener("error", handleNativeError);
      return () => {
        cancelado = true;
        limpiarWatchdog();
        video.removeEventListener("playing", marcarReproduciendo);
        video.removeEventListener("loadeddata", marcarReproduciendo);
        video.removeEventListener("error", handleNativeError);
        video.removeAttribute("src");
      };
    }

    limpiarWatchdog();
    setHlsError("Tu navegador no soporta reproducción HLS.");
    return undefined;
  }, [
    evento,
    fuenteActiva,
    esReproductorHtml5,
    reintentoNonce,
    limpiarWatchdog,
    saltarASiguienteServidor,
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

  const togglePlayPause = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().catch(() => {});
      setReproduciendo(true);
    } else {
      limpiarWatchdog();
      video.pause();
      setReproduciendo(false);
    }
  };

  const toggleMute = () => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setSilenciado(video.muted);
  };

  const toggleFullscreen = () => {
    const video = videoRef.current;
    if (!video) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      video.requestFullscreen?.().catch(() => {});
    }
  };

  const togglePip = () => {
    const video = videoRef.current;
    if (!video || !document.pictureInPictureEnabled) return;
    if (document.pictureInPictureElement) {
      document.exitPictureInPicture().catch(() => {});
    } else {
      video.requestPictureInPicture?.().catch(() => {});
    }
  };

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
      <div className="flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0B0F17] shadow-2xl">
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

          {/* Auto-failover Status Notice */}
          {autoSkipAviso && (
            <div className="mb-3 flex items-center justify-between gap-3 rounded-lg border border-amber-400/25 bg-amber-400/10 px-3.5 py-2 text-xs text-amber-200">
              <span className="inline-flex items-center gap-2">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-300" />
                {autoSkipAviso}
              </span>
            </div>
          )}

          {/* HTML5 + Embed Player Viewport */}
          <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-white/10 bg-black">
            {cargando && fuentes.length === 0 ? (
              <div className="flex h-full w-full flex-col items-center justify-center gap-3 px-6 text-center">
                <Loader2 className="h-8 w-8 animate-spin text-emerald-400" />
                <div>
                  <p className="text-sm font-semibold text-white">
                    Verificando señales exactas para este partido
                  </p>
                  <p className="mt-1 text-xs text-zinc-400">
                    Comprobando disponibilidad HTML5 y embeds en Español, Árabe e Inglés...
                  </p>
                </div>
              </div>
            ) : fuenteActiva ? (
              esReproductorHtml5 ? (
                <>
                  <video
                    ref={videoRef}
                    controls
                    playsInline
                    autoPlay
                    onPlay={() => setReproduciendo(true)}
                    onPause={() => setReproduciendo(false)}
                    className="h-full w-full bg-black object-contain"
                  />
                  {!reproduciendoConfirmado && !hlsError && (
                    <div className="pointer-events-none absolute bottom-12 left-3 rounded-md bg-black/75 px-2.5 py-1 text-[11px] font-medium text-zinc-200">
                      Conectando señal HTML5 (salto automático en 5s si no responde)...
                    </div>
                  )}
                  {hlsError && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/90 p-6 text-center">
                      <AlertCircle className="h-8 w-8 text-amber-400" />
                      <p className="max-w-md text-sm text-zinc-200">{hlsError}</p>
                      <div className="flex flex-wrap justify-center gap-2">
                        <button
                          type="button"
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
                            onClick={() => setIdiomaActivo("EN")}
                            className="cursor-pointer rounded-lg border border-white/20 bg-[#141A24] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E2636]"
                          >
                            Cambiar a Inglés ({conteoIdiomas.EN})
                          </button>
                        )}
                        <a
                          href={fuenteActiva.rawUrl || fuenteActiva.url}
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
              ) : (
                <iframe
                  key={`${fuenteActiva.url}-${modoEmbed}`}
                  src={
                    modoEmbed === "proxy" && buildSafeProxyEmbedUrl(fuenteActiva)
                      ? buildSafeProxyEmbedUrl(fuenteActiva)
                      : fuenteActiva.url
                  }
                  title={`${tituloEvento} - ${fuenteActiva.proveedor}`}
                  className="h-full w-full border-0 bg-black"
                  {...(modoEmbed === "sandbox"
                    ? {
                        sandbox:
                          "allow-scripts allow-same-origin allow-forms allow-presentation allow-popups allow-popups-to-escape-sandbox",
                      }
                    : {})}
                  allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
                  allowFullScreen
                  referrerPolicy={modoEmbed === "proxy" ? "no-referrer" : "origin"}
                />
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
                      onClick={() => setIdiomaActivo("EN")}
                      className="cursor-pointer rounded-lg bg-white px-4 py-2 text-xs font-bold text-zinc-950 transition-colors hover:bg-zinc-200"
                    >
                      Cambiar a Inglés ({conteoIdiomas.EN})
                    </button>
                  )}
                  {idiomaActivo !== "ALL" && fuentes.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setIdiomaActivo("ALL")}
                      className="cursor-pointer rounded-lg border border-white/20 bg-[#141A24] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E2636]"
                    >
                      Ver todos ({fuentes.length})
                    </button>
                  )}
                  {onRetry && (
                    <button
                      type="button"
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
          </div>

          {/* HTML5 Player Controls & Active Server Bar */}
          {fuenteActiva && (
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
                      ? fuenteActiva.verificado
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
                        onClick={togglePip}
                        aria-label="Modo Picture-in-Picture"
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-[#141A24] px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:border-white/25 hover:text-white"
                      >
                        <PictureInPicture2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={toggleFullscreen}
                        aria-label="Pantalla completa"
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-[#141A24] px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:border-white/25 hover:text-white"
                      >
                        <Maximize2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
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

              {!esReproductorHtml5 && (
                <p className="rounded-lg border border-white/8 bg-[#10151E] px-3 py-2 text-xs text-zinc-400">
                  {modoEmbed === "proxy"
                    ? "Túnel Proxy Pro activo: elimina bloqueos X-Frame-Options, limpia anuncios y redirige las peticiones del reproductor por el Worker."
                    : modoEmbed === "sandbox"
                    ? "Modo Anti-Popups activo: bloquea ventanas y redirecciones externas. Si el vídeo no arranca, cambia a «Directo» o «Túnel Proxy Pro»."
                    : "Modo Directo compatible (ideal para Turnstile, DaddyLive y reproductores sin bloqueo). Si sale error o en negro, cambia a «Túnel Proxy Pro» o pulsa «Siguiente servidor»."}
                </p>
              )}
            </div>
          )}

          {/* Extracted Servers Switcher */}
          {fuentesFiltradas.length > 0 && (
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
                      onClick={() => {
                        setAutoSkipAviso("");
                        setHlsError("");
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
