import { useEffect, useMemo, useRef, useState } from "react";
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

function normalizarHlsRelativa(url) {
  if (!url) return "";
  if (url.startsWith("/api/hls") || url.startsWith("/api/proxy")) return url;
  return `/api/hls?url=${encodeURIComponent(url)}`;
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
  const [reintentoNonce, setReintentoNonce] = useState(0);
  const [reproduciendo, setReproduciendo] = useState(true);
  const [silenciado, setSilenciado] = useState(false);

  const videoRef = useRef(null);
  const hlsRef = useRef(null);

  useEffect(() => {
    setIdiomaActivo("ALL");
    setIndiceActivo(0);
    setHlsError("");
    setReproduciendo(true);
  }, [evento?.id]);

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

  useEffect(() => {
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
    setHlsError("");

    if (!evento || !fuenteActiva || !esReproductorHtml5) {
      return undefined;
    }

    const video = videoRef.current;
    if (!video) return undefined;

    if (fuenteActiva.tipo === "html5") {
      video.src = fuenteActiva.url;
      video.play().catch(() => {});
      const onError = () => {
        setHlsError(
          "No se pudo reproducir este archivo HTML5. Selecciona otro servidor de la lista."
        );
      };
      video.addEventListener("error", onError);
      return () => {
        video.removeEventListener("error", onError);
        video.removeAttribute("src");
      };
    }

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
        video.play().catch(() => {});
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
          "Este servidor HLS no respondió o bloqueó la conexión. Prueba otro servidor de la lista."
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
          "El flujo HTML5/HLS no respondió en este navegador. Prueba otro servidor."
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
  }, [evento, fuenteActiva, esReproductorHtml5, reintentoNonce]);

  const servidoresPorIdioma = useMemo(() => {
    if (!evento) return { ES: [], AR: [], EN: [] };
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
                    className={`cursor-pointer whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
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

          {/* HTML5 + Embed Player Viewport */}
          <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-white/10 bg-black">
            {cargando && fuentes.length === 0 ? (
              <div className="flex h-full w-full flex-col items-center justify-center gap-3 px-6 text-center">
                <Loader2 className="h-8 w-8 animate-spin text-emerald-400" />
                <div>
                  <p className="text-sm font-semibold text-white">
                    Extrayendo servidores HTML5 y señales disponibles
                  </p>
                  <p className="mt-1 text-xs text-zinc-400">
                    Consultando proveedores en Español, Árabe e Inglés vía proxy...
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
                  {hlsError && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/90 p-6 text-center">
                      <AlertCircle className="h-8 w-8 text-amber-400" />
                      <p className="max-w-md text-sm text-zinc-200">{hlsError}</p>
                      <div className="flex flex-wrap justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => setReintentoNonce((n) => n + 1)}
                          className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-white px-4 py-2 text-xs font-bold text-zinc-950 transition-colors hover:bg-zinc-200"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          Reintentar HTML5
                        </button>
                        {fuentesFiltradas.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setIndiceActivo(
                                (prev) => (prev + 1) % fuentesFiltradas.length
                              )
                            }
                            className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-white/20 bg-[#141A24] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E2636]"
                          >
                            Probar siguiente servidor
                          </button>
                        )}
                      </div>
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
                    {idiomaActivo !== "ALL" && fuentes.length > 0
                      ? `No hay señales automáticas en ${formatearIdioma(idiomaActivo)}`
                      : "No se detectaron streams automáticos para este evento"}
                  </p>
                  <p className="mt-1 text-xs text-zinc-400">
                    {idiomaActivo !== "ALL" && conteoIdiomas.EN > 0
                      ? "Puedes cambiar al instante a Inglés o abrir los servidores manuales de abajo."
                      : "Prueba los servidores directos en Español, Árabe e Inglés listados abajo."}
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
                  <span className="font-mono uppercase text-emerald-400">
                    {esReproductorHtml5 ? "HTML5 / HLS" : "EMBED IFRAME"}
                  </span>
                  <span aria-hidden="true" className="text-zinc-600">
                    ·
                  </span>
                  <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[11px] font-bold text-white">
                    {fuenteActiva.calidad || "1080p"}
                  </span>
                  <span aria-hidden="true" className="text-zinc-600">
                    ·
                  </span>
                  <span>{formatearIdioma(fuenteActiva.idioma || "EN")}</span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {esReproductorHtml5 && (
                    <>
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
                  {fuentesFiltradas.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setIndiceActivo(
                          (prev) => (prev + 1) % fuentesFiltradas.length
                        )
                      }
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
                  Si este servidor embed aparece en negro dentro del Preview de AI Studio, selecciona un servidor <span className="font-semibold text-emerald-400">HTML5 / HLS</span>, pulsa «Siguiente servidor» o ábrelo en pestaña nueva.
                </p>
              )}
            </div>
          )}

          {/* Extracted Servers Switcher */}
          {fuentesFiltradas.length > 0 && (
            <div className="mt-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-zinc-300">
                  Servidores detectados ({fuentesFiltradas.length})
                </h3>
                {cargando && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-zinc-400">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Buscando más servidores...
                  </span>
                )}
              </div>
              <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {fuentesFiltradas.map((src, idx) => {
                  const activa = idx === indiceActivo;
                  const isHtml5 = src.tipo === "hls" || src.tipo === "html5";
                  const labelPrincipal =
                    src.canal && src.canal !== src.proveedor
                      ? src.canal
                      : src.proveedor;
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
                          {labelPrincipal}
                        </p>
                        <p
                          className={`mt-0.5 truncate text-[11px] ${
                            activa ? "text-zinc-700" : "text-zinc-400"
                          }`}
                        >
                          {isHtml5 ? "HTML5" : "IFRAME"} · {src.calidad || "1080p"} ·{" "}
                          {normalizarIdioma(src.idioma)} · {src.proveedor}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 font-mono text-[11px] font-semibold ${
                          activa
                            ? "text-zinc-950"
                            : isHtml5
                            ? "text-emerald-400"
                            : "text-amber-400"
                        }`}
                      >
                        {src.calidad === "1080p" || src.calidad === "4K"
                          ? `${src.calidad}`
                          : `S${idx + 1}`}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Full Multi-Language Backup Server Directory (ES, AR, EN) */}
          <div className="mt-6 space-y-4 border-t border-white/8 pt-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-xs font-semibold text-zinc-300">
                Todos los servidores disponibles por idioma ({PROVEEDORES.length} proveedores)
              </h3>
              <span className="text-[11px] text-zinc-500">
                Abre cualquier servidor alternativo si alguno falla
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {[
                { key: "ES", titulo: "Servidores en Español (ES)" },
                { key: "AR", titulo: "Servidores en Árabe (AR)" },
                { key: "EN", titulo: "Servidores en Inglés (EN)" },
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
        </div>
      </div>
    </div>
  );
}
