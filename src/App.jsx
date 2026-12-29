import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Crown,
  ExternalLink,
  Loader2,
  Play,
  Radio,
  RefreshCw,
  Search,
  Tv,
  User,
} from "lucide-react";
import {
  CATEGORIAS_DEPORTES,
  PROVEEDORES,
  buscarFuentesEvento,
  porDeporte,
} from "./providers/index.js";
import { cargarEventosDeportivos } from "./services/sportsData.js";
import {
  TV_CHANNELS_24_7,
  TV_CHANNELS_ZAPPING_ORDER,
  filterActiveChannels,
  getRelayBaseUrl,
  resolverCanalTv24,
} from "./services/tvChannels.js";
import {
  FREE_COOLDOWN_SECONDS,
  FREE_LIMIT_SECONDS,
  ensureUserProfile,
  isOwnerAdminUser,
  readLocalFreeQuota,
  readStoredVipCode,
  subscribeAuth,
  subscribeChannelOverrides,
  subscribeUserProfile,
  syncFreeTimerToProfile,
  verifyVipCodeDirect,
  writeLocalFreeQuota,
} from "./services/firebase.js";
import { applyTopPreconnectHints, fetchProviderRanking } from "./utils/network.js";
import {
  closeModalFocusTrap,
  initTvMode,
  isTvModeActive,
  openModalFocusTrap,
  subscribeTvMode,
  toggleTvMode,
} from "./utils/tv-nav.js";
import heroStadiumImg from "./assets/images/hero_stadium_spotlight_1796469597991.jpg";
import footballArenaImg from "./assets/images/card_football_arena_1796469599551.jpg";
import motorsportNightImg from "./assets/images/card_motorsport_night_1796469597496.jpg";
import basketballCourtImg from "./assets/images/card_basketball_court_1796469597889.jpg";

const StreamModal = lazy(() => import("./components/StreamModal.jsx"));
const AccountModal = lazy(() => import("./components/AccountModal.jsx"));

const TEAM_PALETTES = [
  ["#0284C7", "#0369A1"],
  ["#059669", "#065F46"],
  ["#1D4ED8", "#1E3A8A"],
  ["#DC2626", "#991B1B"],
  ["#D97706", "#92400E"],
  ["#16A34A", "#14532D"],
  ["#0F766E", "#134E4A"],
  ["#4338CA", "#312E81"],
  ["#B91C1C", "#7F1D1D"],
  ["#0E7490", "#164E63"],
];

function hashString(str = "") {
  let hash = 0;
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
}

function getTeamColor(name, offset = 0) {
  const idx = (hashString(name) + offset) % TEAM_PALETTES.length;
  return TEAM_PALETTES[idx];
}

function getMonogram(name = "") {
  const clean = name
    .replace(/\b(fc|cf|sc|ac|cd|ud|sd|rc|club|team|the)\b/gi, "")
    .trim();
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return (clean || name || "EV").slice(0, 3).toUpperCase();
}

function getBackdropForSport(deporte) {
  switch (deporte) {
    case "Motor":
    case "Ciclismo":
      return motorsportNightImg;
    case "Baloncesto":
    case "MMA":
    case "Tenis":
    case "Golf":
      return basketballCourtImg;
    default:
      return footballArenaImg;
  }
}

function formatearDeporte(deporte) {
  return deporte === "Futbol" ? "Fútbol" : deporte;
}

function formatearHoraLocal(isoUtc) {
  try {
    return new Intl.DateTimeFormat("es-ES", {
      weekday: "short",
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(isoUtc));
  } catch {
    return isoUtc;
  }
}

function formatearHoraCorta(isoUtc) {
  try {
    return new Intl.DateTimeFormat("es-ES", {
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(isoUtc));
  } catch {
    return "";
  }
}

const CANALES_PATH = "/canales";
const DEFAULT_PAGE_TITLE = "BYMONTANA Sports — Deporte en directo";
const CANALES_PAGE_TITLE = "Canales TV — BYMONTANA";

function isCanalesPath(pathname = "") {
  return String(pathname || "").replace(/\/+$/, "").toLowerCase() === CANALES_PATH;
}

function buildChannelPseudoEvent(canal, override = null) {
  return {
    id: canal.id,
    deporte: "Futbol",
    liga: `${canal.categoria} · Canal TV 24/7`,
    local: canal.nombre,
    visitante: "",
    estado: "EN DIRECTO",
    esCanalTv: true,
    experimental: Boolean(canal.experimental),
    requiresRelay: Boolean(canal.requiresRelay),
    daddyId: canal.daddyId || "",
    ...(override ? { channelOverride: override } : {}),
  };
}

function ResilientBadge({ src, alt, fallbackText, variant = "crest" }) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div className="relative z-10 flex h-14 w-14 items-center justify-center rounded-full border-2 border-white/30 bg-black/35 shadow-lg backdrop-blur-xs">
        <span className="font-display text-lg font-extrabold tracking-wide text-white">
          {fallbackText}
        </span>
      </div>
    );
  }

  if (variant === "portrait") {
    return (
      <img
        src={src}
        alt={alt}
        width="160"
        height="180"
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="relative z-10 h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-105"
      />
    );
  }

  return (
    <div className="relative z-10 flex h-16 w-16 items-center justify-center rounded-xl border border-white/25 bg-white/95 p-2 shadow-lg">
      <img
        src={src}
        alt={alt}
        width="48"
        height="48"
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="h-full w-full object-contain"
      />
    </div>
  );
}

function EventThumbnail({ evento }) {
  const [coverFailed, setCoverFailed] = useState(false);
  const [leagueFailed, setLeagueFailed] = useState(false);
  const enDirecto = evento.estado === "EN DIRECTO";
  const backdrop = getBackdropForSport(evento.deporte);
  const tieneVisitante = Boolean(evento.visitante);
  const leftPalette = getTeamColor(evento.local, 0);
  const rightPalette = getTeamColor(evento.visitante || evento.liga, 3);
  const leftBg = evento.colorLocal || leftPalette[0];
  const rightBg = evento.colorVisitante || rightPalette[0];
  const tieneRetratos = Boolean(evento.fotoLocal || evento.fotoVisitante);

  return (
    <div className="relative aspect-video w-full overflow-hidden bg-[#0E131C]">
      {evento.portada && !coverFailed ? (
        <div className="relative h-full w-full">
          <img
            src={evento.portada}
            alt={evento.local}
            width="640"
            height="360"
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setCoverFailed(true)}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-black/20" />
        </div>
      ) : tieneVisitante && tieneRetratos ? (
        <div className="relative flex h-full w-full bg-[#0C1119]">
          <img
            src={backdrop}
            alt=""
            aria-hidden="true"
            loading="lazy"
            decoding="async"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-35"
          />
          {/* Left Fighter / Athlete */}
          <div className="relative flex h-full w-1/2 items-end justify-center overflow-hidden bg-gradient-to-tr from-[#0B1220]/90 via-transparent to-transparent">
            <ResilientBadge
              src={evento.fotoLocal || evento.logoLocal}
              alt={evento.local}
              fallbackText={getMonogram(evento.local)}
              variant={evento.fotoLocal ? "portrait" : "crest"}
            />
          </div>

          {/* Right Fighter / Athlete */}
          <div className="relative flex h-full w-1/2 items-end justify-center overflow-hidden bg-gradient-to-tl from-[#1B0D14]/90 via-transparent to-transparent">
            <ResilientBadge
              src={evento.fotoVisitante || evento.logoVisitante}
              alt={evento.visitante}
              fallbackText={getMonogram(evento.visitante)}
              variant={evento.fotoVisitante ? "portrait" : "crest"}
            />
          </div>

          {/* Center Match Divider Crest */}
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-white shadow-lg">
              <span className="font-display text-xs font-extrabold tracking-tight text-zinc-950">
                VS
              </span>
            </div>
          </div>
        </div>
      ) : tieneVisitante ? (
        <div className="relative flex h-full w-full">
          {/* Left Team Half */}
          <div
            className="relative flex h-full w-1/2 items-center justify-center overflow-hidden"
            style={{
              background: `linear-gradient(135deg, ${leftBg} 0%, ${leftPalette[1]} 100%)`,
            }}
          >
            <img
              src={backdrop}
              alt=""
              aria-hidden="true"
              loading="lazy"
              decoding="async"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-18 mix-blend-luminosity"
            />
            <ResilientBadge
              src={evento.logoLocal}
              alt={evento.local}
              fallbackText={getMonogram(evento.local)}
            />
          </div>

          {/* Right Team Half */}
          <div
            className="relative flex h-full w-1/2 items-center justify-center overflow-hidden"
            style={{
              background: `linear-gradient(135deg, ${rightBg} 0%, ${rightPalette[1]} 100%)`,
            }}
          >
            <img
              src={backdrop}
              alt=""
              aria-hidden="true"
              loading="lazy"
              decoding="async"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-18 mix-blend-luminosity"
            />
            <ResilientBadge
              src={evento.logoVisitante}
              alt={evento.visitante}
              fallbackText={getMonogram(evento.visitante)}
            />
          </div>

          {/* Center Match Divider Crest */}
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-white shadow-md">
              <span className="font-display text-xs font-extrabold tracking-tight text-zinc-950">
                VS
              </span>
            </div>
          </div>
        </div>
      ) : (
        <div className="relative h-full w-full">
          <img
            src={backdrop}
            alt={evento.local}
            width="640"
            height="360"
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/40 to-black/25" />
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-4 text-center">
            {evento.logoLiga && !leagueFailed && (
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-white/95 p-1.5 shadow-lg">
                <img
                  src={evento.logoLiga}
                  alt={evento.liga}
                  width="36"
                  height="36"
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onError={() => setLeagueFailed(true)}
                  className="h-full w-full object-contain"
                />
              </div>
            )}
            <p className="font-display text-lg font-extrabold uppercase tracking-wide text-white drop-shadow">
              {evento.liga}
            </p>
          </div>
        </div>
      )}

      {/* Subtle Bottom Scrim */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/80 to-transparent" />

      {/* Top-Left Broadcast Status Tag */}
      <div className="absolute left-2.5 top-2.5 z-20">
        {enDirecto ? (
          <span className="inline-flex items-center gap-1 rounded bg-[#EF4444] px-2 py-0.5 text-[11px] font-bold tracking-wide text-white shadow-sm">
            <Radio className="h-3 w-3" />
            EN DIRECTO
          </span>
        ) : (
          <span className="inline-flex items-center rounded bg-black/75 px-2 py-0.5 font-mono text-[11px] font-semibold text-zinc-200 tabular-nums backdrop-blur-xs">
            {formatearHoraCorta(evento.inicio_utc) || "PRÓXIMAMENTE"}
          </span>
        )}
      </div>

      {/* Bottom-Left Sport Bug */}
      <div className="absolute bottom-2 left-2.5 z-20 flex items-center gap-1.5">
        <span className="rounded bg-black/75 px-1.5 py-0.5 font-display text-[11px] font-bold tracking-wide text-white">
          {formatearDeporte(evento.deporte)}
        </span>
      </div>
    </div>
  );
}

export default function App() {
  const initialCanalesEntry =
    typeof window !== "undefined" &&
    isCanalesPath(window.location.pathname) &&
    TV_CHANNELS_ZAPPING_ORDER.length > 0;

  const [eventos, setEventos] = useState([]);
  const [cargandoEventos, setCargandoEventos] = useState(true);
  const [errorCarga, setErrorCarga] = useState("");
  const [categoriaActiva, setCategoriaActiva] = useState("Todos");
  const [subcategoriaActiva, setSubcategoriaActiva] = useState("Todas");
  const [estadoFiltro, setEstadoFiltro] = useState("todos");
  const [busqueda, setBusqueda] = useState("");
  const [eventoModal, setEventoModal] = useState(() =>
    initialCanalesEntry ? buildChannelPseudoEvent(TV_CHANNELS_ZAPPING_ORDER[0]) : null
  );
  const [fuentesModal, setFuentesModal] = useState([]);
  const [extrayendoFuentes, setExtrayendoFuentes] = useState(() => initialCanalesEntry);
  const [rejectedHosts, setRejectedHosts] = useState([]);
  const [canalIdiomaFiltro, setCanalIdiomaFiltro] = useState("ALL");
  const [modoTv, setModoTv] = useState(() => isTvModeActive());
  const [modoCanalesZapping, setModoCanalesZapping] = useState(() => initialCanalesEntry);
  const [limiteEventosVisibles, setLimiteEventosVisibles] = useState(150);

  const [firebaseUser, setFirebaseUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [vipSession, setVipSession] = useState(() => readStoredVipCode());
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [accountModalTab, setAccountModalTab] = useState("cuenta");
  const [freeQuota, setFreeQuota] = useState(() => readLocalFreeQuota());
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [channelOverrides, setChannelOverrides] = useState({});

  const carruselRef = useRef(null);
  const activeFetchCtrlRef = useRef(null);
  const initialCanalesDoneRef = useRef(false);
  const freeQuotaRef = useRef(freeQuota);
  freeQuotaRef.current = freeQuota;

  const isOwnerAdmin = useMemo(
    () => isOwnerAdminUser(firebaseUser, userProfile),
    [firebaseUser, userProfile]
  );

  const hasUnlimitedAccess = useMemo(
    () =>
      Boolean(
        isOwnerAdmin || userProfile?.plan === "premium" || vipSession
      ),
    [isOwnerAdmin, userProfile?.plan, vipSession]
  );

  const tierLabel = isOwnerAdmin
    ? "Propietario"
    : userProfile?.plan === "premium"
    ? "Premium"
    : vipSession
    ? "VIP Familiar"
    : "Gratis";

  const freeCooldownLeftSec =
    !hasUnlimitedAccess && freeQuota.cooldownUntilMs > nowMs
      ? Math.max(1, Math.ceil((freeQuota.cooldownUntilMs - nowMs) / 1000))
      : 0;

  const openAccountModal = useCallback((initialTab = "cuenta") => {
    if (typeof document !== "undefined" && document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
    setAccountModalTab(initialTab);
    setAccountModalOpen(true);
  }, []);

  useEffect(() => {
    const cleanup = initTvMode();
    setModoTv(isTvModeActive());
    const unsub = subscribeTvMode((active) => setModoTv(active));
    const onVisibility = () => {
      document.documentElement.classList.toggle("page-hidden", document.hidden);
    };
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      document.documentElement.classList.remove("page-hidden");
      unsub();
      cleanup();
    };
  }, []);

  useEffect(() => {
    return subscribeAuth(async (user) => {
      setFirebaseUser(user || null);
      if (!user) {
        setUserProfile(null);
        return;
      }
      try {
        const profile = await ensureUserProfile(user);
        if (profile) setUserProfile(profile);
      } catch {
        // Error estructurado registrado en handleFirestoreError
      }
    });
  }, []);

  useEffect(() => {
    return subscribeChannelOverrides(
      (overridesMap) => {
        setChannelOverrides(overridesMap || {});
      },
      () => {
        // Fallback silencioso si las reglas aún no están publicadas en Firestore
      }
    );
  }, []);

  useEffect(() => {
    if (!firebaseUser?.uid) return undefined;
    return subscribeUserProfile(
      firebaseUser.uid,
      (profile) => {
        setUserProfile(profile);
        if (profile && profile.plan === "free") {
          setFreeQuota((prev) => {
            const serverCool = Number(profile.cooldownUntilMs || 0);
            const serverRem =
              typeof profile.freeRemainingSec === "number"
                ? profile.freeRemainingSec
                : prev.remainingSec;
            const nextCooldown = Math.max(prev.cooldownUntilMs, serverCool);
            const nextRemaining =
              nextCooldown > Date.now()
                ? FREE_LIMIT_SECONDS
                : Math.min(prev.remainingSec, serverRem);
            if (
              nextCooldown === prev.cooldownUntilMs &&
              nextRemaining === prev.remainingSec
            ) {
              return prev;
            }
            writeLocalFreeQuota(nextRemaining, nextCooldown);
            return { remainingSec: nextRemaining, cooldownUntilMs: nextCooldown };
          });
        }
      },
      () => {
        // fallback silencioso si falla una lectura puntual
      }
    );
  }, [firebaseUser?.uid]);

  useEffect(() => {
    const stored = readStoredVipCode();
    if (!stored) return undefined;
    let cancelado = false;
    verifyVipCodeDirect(stored.code)
      .then((res) => {
        if (cancelado) return;
        if (!res.valid) {
          setVipSession(null);
        } else {
          setVipSession({
            code: res.code,
            label: res.label,
            verifiedAt: stored.verifiedAt || Date.now(),
          });
        }
      })
      .catch(() => {});
    return () => {
      cancelado = true;
    };
  }, []);

  useEffect(() => {
    if (hasUnlimitedAccess) return undefined;
    const needsTick =
      freeQuota.cooldownUntilMs > 0 || Boolean(eventoModal);
    if (!needsTick) return undefined;

    const timer = setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      const cur = freeQuotaRef.current;

      if (cur.cooldownUntilMs > 0) {
        if (now >= cur.cooldownUntilMs) {
          const resetState = {
            remainingSec: FREE_LIMIT_SECONDS,
            cooldownUntilMs: 0,
          };
          freeQuotaRef.current = resetState;
          setFreeQuota(resetState);
          writeLocalFreeQuota(FREE_LIMIT_SECONDS, 0);
          if (firebaseUser?.uid) {
            syncFreeTimerToProfile(firebaseUser.uid, FREE_LIMIT_SECONDS, 0).catch(
              () => {}
            );
          }
        }
        return;
      }

      if (eventoModal && !extrayendoFuentes) {
        const nextRem = Math.max(0, cur.remainingSec - 1);
        if (nextRem <= 0) {
          const until = now + FREE_COOLDOWN_SECONDS * 1000;
          const lockedState = {
            remainingSec: FREE_LIMIT_SECONDS,
            cooldownUntilMs: until,
          };
          freeQuotaRef.current = lockedState;
          setFreeQuota(lockedState);
          writeLocalFreeQuota(FREE_LIMIT_SECONDS, until);
          if (firebaseUser?.uid) {
            syncFreeTimerToProfile(
              firebaseUser.uid,
              FREE_LIMIT_SECONDS,
              until
            ).catch(() => {});
          }
        } else {
          const nextState = { remainingSec: nextRem, cooldownUntilMs: 0 };
          freeQuotaRef.current = nextState;
          setFreeQuota(nextState);
          writeLocalFreeQuota(nextRem, 0);
        }
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [
    eventoModal,
    extrayendoFuentes,
    firebaseUser?.uid,
    freeQuota.cooldownUntilMs,
    hasUnlimitedAccess,
  ]);

  useEffect(() => {
    setLimiteEventosVisibles(150);
  }, [categoriaActiva, subcategoriaActiva, estadoFiltro, busqueda]);

  const recargarEventos = useCallback(async () => {
    setCargandoEventos(true);
    setErrorCarga("");
    try {
      const lista = await cargarEventosDeportivos();
      setEventos(lista);
    } catch {
      setErrorCarga(
        "No se pudo obtener la programación deportiva en este momento. Comprueba tu conexión o vuelve a intentarlo."
      );
    } finally {
      setCargandoEventos(false);
    }
  }, []);

  useEffect(() => {
    let cancelado = false;
    setCargandoEventos(true);
    cargarEventosDeportivos()
      .then((lista) => {
        if (!cancelado) setEventos(lista);
      })
      .catch(() => {
        if (!cancelado) {
          setErrorCarga(
            "No se pudo obtener la programación deportiva en este momento."
          );
        }
      })
      .finally(() => {
        if (!cancelado) setCargandoEventos(false);
      });
    return () => {
      cancelado = true;
    };
  }, []);

  // Precalentar ranking (caché 90 s) y añadir preconnect/dns-prefetch para los 3 dominios principales
  useEffect(() => {
    let cancelado = false;
    fetchProviderRanking()
      .then((data) => {
        if (cancelado) return;
        const targets = data?.targets || {};
        const ordenados = [...PROVEEDORES].sort((a, b) => {
          const sa = typeof targets[a.id]?.score === "number" ? targets[a.id].score : -1;
          const sb = typeof targets[b.id]?.score === "number" ? targets[b.id].score : -1;
          return sb - sa;
        });
        applyTopPreconnectHints(ordenados.slice(0, 6).map((p) => p.origen));
      })
      .catch(() => {
        if (!cancelado) {
          applyTopPreconnectHints([
            "https://api.ppv.st",
            "https://api.wqxag.com",
            "https://thedaddy.pk",
          ]);
        }
      });
    return () => {
      cancelado = true;
      if (activeFetchCtrlRef.current) {
        activeFetchCtrlRef.current.abort();
        activeFetchCtrlRef.current = null;
      }
    };
  }, []);

  const totalDirecto = useMemo(
    () => eventos.filter((ev) => ev.estado === "EN DIRECTO").length,
    [eventos]
  );

  const eventoDestacado = useMemo(() => {
    if (eventos.length === 0) return null;
    return eventos.find((ev) => ev.estado === "EN DIRECTO") || eventos[0];
  }, [eventos]);

  const subcategoriasDisponibles = useMemo(() => {
    const PRIORITY_LEAGUES = [
      "Botola Pro (Marruecos)",
      "Botola 2 (Marruecos)",
      "UEFA Champions League",
      "LaLiga",
      "Copa del Rey",
      "Premier League",
      "CAF Champions League",
      "Saudi Pro League",
      "Serie A",
      "Bundesliga",
      "Ligue 1",
      "UFC",
      "NBA",
      "Liga ACB (España)",
      "Formula 1",
      "MotoGP",
    ];
    const base =
      categoriaActiva === "Todos"
        ? eventos
        : eventos.filter((ev) => ev.deporte === categoriaActiva);
    const setLigas = new Set(base.map((ev) => ev.liga).filter(Boolean));
    const ordenadas = [...setLigas].sort((a, b) => {
      const ia = PRIORITY_LEAGUES.indexOf(a);
      const ib = PRIORITY_LEAGUES.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b, "es");
    });
    return ordenadas;
  }, [eventos, categoriaActiva]);

  const eventosFiltrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return eventos.filter((ev) => {
      if (categoriaActiva !== "Todos" && ev.deporte !== categoriaActiva) {
        return false;
      }
      if (subcategoriaActiva !== "Todas" && ev.liga !== subcategoriaActiva) {
        return false;
      }
      if (estadoFiltro === "directo" && ev.estado !== "EN DIRECTO") {
        return false;
      }
      if (estadoFiltro === "proximos" && ev.estado === "EN DIRECTO") {
        return false;
      }
      if (!q) return true;
      const texto =
        `${ev.deporte} ${ev.liga} ${ev.local} ${ev.visitante}`.toLowerCase();
      return texto.includes(q);
    });
  }, [eventos, categoriaActiva, subcategoriaActiva, estadoFiltro, busqueda]);

  const eventosCarrusel = useMemo(
    () => eventosFiltrados.slice(0, 12),
    [eventosFiltrados]
  );

  const registrarHostRechazado = useCallback((info) => {
    const host = info?.rejectedHost;
    if (!host) return;
    setRejectedHosts((prev) => (prev.includes(host) ? prev : [...prev, host].slice(0, 8)));
  }, []);

  const cerrarReproductor = useCallback(({ fromPopstate = false } = {}) => {
    if (activeFetchCtrlRef.current) {
      activeFetchCtrlRef.current.abort();
      activeFetchCtrlRef.current = null;
    }
    if (!hasUnlimitedAccess && firebaseUser?.uid) {
      syncFreeTimerToProfile(
        firebaseUser.uid,
        freeQuotaRef.current.remainingSec,
        freeQuotaRef.current.cooldownUntilMs
      ).catch(() => {});
    }
    setModoCanalesZapping(false);
    setEventoModal(null);
    setExtrayendoFuentes(false);
    setRejectedHosts([]);
    closeModalFocusTrap({ fromPopstate, exitUrl: "/" });
  }, [firebaseUser?.uid, hasUnlimitedAccess]);

  const abrirReproductor = useCallback(
    async (evento) => {
      if (!evento) return;
      const triggerEl =
        typeof document !== "undefined" && document.activeElement !== document.body
          ? document.activeElement
          : null;

      if (activeFetchCtrlRef.current) {
        activeFetchCtrlRef.current.abort();
      }
      const controller = new AbortController();
      activeFetchCtrlRef.current = controller;

      setModoCanalesZapping(false);
      setEventoModal(evento);
      setFuentesModal(evento.fuentes || []);
      setRejectedHosts([]);
      setExtrayendoFuentes(true);

      // Una sola entrada de historial + espera al montaje real de [data-modal-content="true"]
      openModalFocusTrap({
        getContainer: () => document.querySelector('[data-modal-content="true"]'),
        onBack: (opts) => cerrarReproductor(opts),
        triggerEl,
      });

      try {
        const fuentes = await buscarFuentesEvento(evento, {
          signal: controller.signal,
          onRejectedHost: registrarHostRechazado,
          onProgress: (parciales) => {
            if (controller.signal.aborted || !Array.isArray(parciales) || parciales.length === 0) {
              return;
            }
            setFuentesModal((prev) => {
              // Conservar al principio el servidor actualmente seleccionado si ya hay resultados en pantalla
              if (prev.length === 0) return parciales;
              const currentUrl = prev[0]?.rawUrl || prev[0]?.url;
              const idx = parciales.findIndex((s) => (s.rawUrl || s.url) === currentUrl);
              if (idx <= 0) return parciales;
              const next = [...parciales];
              const [pinned] = next.splice(idx, 1);
              return [pinned, ...next];
            });
          },
        });
        if (controller.signal.aborted) return;
        setFuentesModal(fuentes);
        setEventos((prev) =>
          prev.map((item) =>
            item.id === evento.id ? { ...item, fuentes } : item
          )
        );
      } finally {
        if (!controller.signal.aborted) {
          setExtrayendoFuentes(false);
        }
      }
    },
    [cerrarReproductor, registrarHostRechazado]
  );

  const abrirCanalTv24 = useCallback(
    async (canal, { zapping, fromPopstate = false } = {}) => {
      if (!canal) return;
      const triggerEl =
        typeof document !== "undefined" && document.activeElement !== document.body
          ? document.activeElement
          : null;

      if (activeFetchCtrlRef.current) {
        activeFetchCtrlRef.current.abort();
      }
      const controller = new AbortController();
      activeFetchCtrlRef.current = controller;

      const effectiveZapping =
        typeof zapping === "boolean" ? zapping : Boolean(modoCanalesZapping);
      if (typeof zapping === "boolean") {
        setModoCanalesZapping(zapping);
      }

      const override = channelOverrides?.[canal.id] || null;
      const pseudoEvento = buildChannelPseudoEvent(canal, override);
      setEventoModal(pseudoEvento);
      setFuentesModal([]);
      setRejectedHosts([]);
      setExtrayendoFuentes(true);

      openModalFocusTrap({
        getContainer: () => document.querySelector('[data-modal-content="true"]'),
        onBack: (opts) => cerrarReproductor(opts),
        triggerEl,
        zappingMode: effectiveZapping,
        historyUrl: effectiveZapping ? CANALES_PATH : "",
        fromPopstate,
      });

      try {
        const fuentes = await resolverCanalTv24(canal, {
          signal: controller.signal,
          onRejectedHost: registrarHostRechazado,
          overrides: channelOverrides,
        });
        if (controller.signal.aborted) return;
        setFuentesModal(fuentes);
      } finally {
        if (!controller.signal.aborted) {
          setExtrayendoFuentes(false);
        }
      }
    },
    [cerrarReproductor, channelOverrides, modoCanalesZapping, registrarHostRechazado]
  );

  const canalesTvActivos = useMemo(
    () => filterActiveChannels(TV_CHANNELS_24_7, channelOverrides),
    [channelOverrides]
  );

  const canalesZappingActivos = useMemo(
    () => filterActiveChannels(TV_CHANNELS_ZAPPING_ORDER, channelOverrides),
    [channelOverrides]
  );

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.title =
      modoCanalesZapping && eventoModal?.esCanalTv
        ? CANALES_PAGE_TITLE
        : DEFAULT_PAGE_TITLE;
  }, [eventoModal?.esCanalTv, modoCanalesZapping]);

  useEffect(() => {
    if (initialCanalesDoneRef.current) return;
    initialCanalesDoneRef.current = true;
    if (
      typeof window !== "undefined" &&
      isCanalesPath(window.location.pathname) &&
      canalesZappingActivos.length > 0
    ) {
      abrirCanalTv24(canalesZappingActivos[0], { zapping: true });
    }
  }, [abrirCanalTv24, canalesZappingActivos]);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const onRoutePopState = () => {
      if (isCanalesPath(window.location.pathname)) {
        if (canalesZappingActivos.length > 0 && !(modoCanalesZapping && eventoModal?.esCanalTv)) {
          abrirCanalTv24(canalesZappingActivos[0], { zapping: true, fromPopstate: true });
        }
      } else if (modoCanalesZapping && eventoModal?.esCanalTv) {
        cerrarReproductor({ fromPopstate: true });
      }
    };
    window.addEventListener("popstate", onRoutePopState);
    return () => window.removeEventListener("popstate", onRoutePopState);
  }, [abrirCanalTv24, canalesZappingActivos, cerrarReproductor, eventoModal?.esCanalTv, modoCanalesZapping]);

  const canalesTvFiltrados = useMemo(() => {
    if (canalIdiomaFiltro === "ALL") return canalesTvActivos;
    return canalesTvActivos.filter((c) => c.idioma === canalIdiomaFiltro);
  }, [canalIdiomaFiltro, canalesTvActivos]);

  const canalListaActiva = useMemo(
    () => (modoCanalesZapping ? canalesZappingActivos : canalesTvFiltrados),
    [canalesTvFiltrados, canalesZappingActivos, modoCanalesZapping]
  );

  const canalActivoIndex = useMemo(() => {
    if (!eventoModal?.esCanalTv) return -1;
    return canalListaActiva.findIndex((c) => c.id === eventoModal.id);
  }, [canalListaActiva, eventoModal]);

  const navegarCanalTv24 = useCallback(
    (delta) => {
      if (!eventoModal?.esCanalTv || canalListaActiva.length <= 1) return;
      const idx = canalListaActiva.findIndex((c) => c.id === eventoModal.id);
      const base = idx === -1 ? 0 : idx;
      const nextIdx = (base + delta + canalListaActiva.length) % canalListaActiva.length;
      abrirCanalTv24(canalListaActiva[nextIdx]);
    },
    [abrirCanalTv24, canalListaActiva, eventoModal]
  );

  const handleAbrirModoCanales = useCallback(() => {
    if (canalesZappingActivos.length === 0) return;
    abrirCanalTv24(canalesZappingActivos[0], { zapping: true });
  }, [abrirCanalTv24, canalesZappingActivos]);

  const proveedoresManuales = useMemo(() => {
    return porDeporte(categoriaActiva).slice(0, 3);
  }, [categoriaActiva]);

  const desplazarCarrusel = (direccion) => {
    const el = carruselRef.current;
    if (!el) return;
    el.scrollBy({
      left: direccion * 620,
      behavior: isTvModeActive() ? "auto" : "smooth",
    });
  };

  const limpiarFiltros = () => {
    setCategoriaActiva("Todos");
    setSubcategoriaActiva("Todas");
    setEstadoFiltro("todos");
    setBusqueda("");
  };

  const handleVerDirectoHeader = () => {
    if (eventoDestacado) {
      abrirReproductor(eventoDestacado);
    } else {
      document
        .getElementById("en-directo")
        ?.scrollIntoView({ behavior: isTvModeActive() ? "auto" : "smooth" });
    }
  };

  return (
    <div className="min-h-screen bg-[#070A0F] text-zinc-100">
      {/* Top Bar Contract: 3 exact zones separated by gap-8 */}
      <header className="sticky top-0 z-40 border-b border-white/8 bg-[#070A0F]/92 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6">
          {/* Zone 1: Single Brand Wordmark */}
          <a
            href="#inicio"
            className="flex shrink-0 items-center gap-2.5 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
          >
            <img
              src="/app-icon-mark.svg"
              alt="BYMONTANA"
              width="34"
              height="34"
              className="h-8.5 w-8.5 object-contain drop-shadow-[0_0_8px_rgba(37,99,235,0.55)]"
            />
            <span className="font-display text-xl font-extrabold tracking-wide text-white">
              BYMONTANA
            </span>
          </a>

          {/* Zone 2: 4 concise single-line nav links */}
          <nav
            aria-label="Navegación principal"
            className="hidden items-center gap-7 text-sm font-medium text-zinc-300 md:flex"
          >
            <a
              href="#inicio"
              className="shrink-0 whitespace-nowrap transition-colors hover:text-white"
            >
              Inicio
            </a>
            <a
              href="#en-directo"
              className="shrink-0 whitespace-nowrap text-amber-400 transition-colors hover:text-amber-300"
            >
              En directo
            </a>
            <a
              href="#cartelera"
              className="shrink-0 whitespace-nowrap transition-colors hover:text-white"
            >
              Programación
            </a>
            <a
              href="#canales-tv"
              className="shrink-0 whitespace-nowrap transition-colors hover:text-white"
            >
              Canales TV
            </a>
          </nav>

          {/* Zone 3: Account status + TV mode manual toggle + primary action */}
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              data-focusable="true"
              onClick={() => openAccountModal("cuenta")}
              title="Cuenta, acceso Premium, código familiar y panel"
              className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 py-2 text-xs font-bold transition-colors ${
                isOwnerAdmin
                  ? "border-amber-400/50 bg-amber-400/15 text-amber-300 hover:bg-amber-400/25"
                  : hasUnlimitedAccess
                  ? "border-emerald-400/50 bg-emerald-400/15 text-emerald-300 hover:bg-emerald-400/25"
                  : "border-white/15 bg-[#121721] text-zinc-200 hover:border-white/30 hover:text-white"
              }`}
            >
              {hasUnlimitedAccess ? (
                <Crown className="h-3.5 w-3.5" />
              ) : (
                <User className="h-3.5 w-3.5" />
              )}
              <span>
                {isOwnerAdmin
                  ? "Propietario"
                  : userProfile?.plan === "premium"
                  ? "Premium"
                  : vipSession
                  ? "VIP Familiar"
                  : firebaseUser
                  ? "Gratis"
                  : "Cuenta"}
              </span>
            </button>
            <button
              type="button"
              data-focusable="true"
              aria-pressed={modoTv}
              onClick={() => toggleTvMode()}
              title="Activar o desactivar modo Smart TV y navegación con mando"
              className={`shrink-0 cursor-pointer whitespace-nowrap rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                modoTv
                  ? "border-amber-400 bg-amber-400 text-zinc-950"
                  : "border-white/15 bg-[#121721] text-zinc-200 hover:border-white/30 hover:text-white"
              }`}
            >
              {modoTv ? "Modo TV: ON" : "Modo TV"}
            </button>
            <button
              type="button"
              data-focusable="true"
              onClick={handleAbrirModoCanales}
              title="Abrir canales de Marruecos, beIN Sports y TV en directo a pantalla completa"
              className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                modoCanalesZapping && eventoModal?.esCanalTv
                  ? "border-emerald-400 bg-emerald-400 text-zinc-950"
                  : "border-white/15 bg-[#121721] text-zinc-200 hover:border-white/30 hover:text-white"
              }`}
            >
              <Tv className="h-3.5 w-3.5" />
              Canales
            </button>
            <button
              type="button"
              data-focusable="true"
              onClick={handleVerDirectoHeader}
              className="shrink-0 cursor-pointer whitespace-nowrap rounded-lg bg-white px-4 py-2 text-xs font-bold text-zinc-950 transition-colors hover:bg-zinc-200"
            >
              Ver directo
            </button>
          </div>
        </div>
      </header>

      <main>
        {/* Hero Broadcast Banner */}
        <section
          id="inicio"
          className="relative overflow-hidden border-b border-white/8 bg-[#070A0F]"
        >
          <div className="absolute inset-0">
            <img
              src={heroStadiumImg}
              alt="Estadio deportivo iluminado en partido nocturno"
              decoding="async"
              className="h-full w-full object-cover object-right opacity-85"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#070A0F] via-[#070A0F]/85 to-[#070A0F]/15" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#070A0F] via-transparent to-[#070A0F]/35" />
          </div>

          <div className="relative z-10 mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16 lg:py-20">
            <div className="max-w-xl">
              <div className="inline-flex items-center rounded-md bg-[#00E676] px-3 py-1 font-display text-lg font-extrabold tracking-wide text-[#070A0F]">
                BYMONTANA+
              </div>

              <h1
                className="mt-4 font-display text-4xl font-extrabold tracking-tight text-white sm:text-5xl lg:text-6xl"
                style={{ textWrap: "balance" }}
              >
                Un mundo de deporte en directo
              </h1>

              <p className="mt-3 max-w-lg text-sm leading-relaxed text-zinc-300 sm:text-base">
                Sigue partidos internacionales, ligas europeas, motor, NBA, UFC
                y tenis en tiempo real con reproducción directa HLS y fuentes
                alternativas.
              </p>

              <div className="mt-6 flex flex-wrap items-center gap-4">
                {eventoDestacado ? (
                  <button
                    type="button"
                    data-focusable="true"
                    onClick={() => abrirReproductor(eventoDestacado)}
                    className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg bg-white px-6 py-3 text-sm font-bold text-zinc-950 transition-colors hover:bg-zinc-200"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    Ver evento destacado
                  </button>
                ) : (
                  <a
                    href="#cartelera"
                    data-focusable="true"
                    className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-white px-6 py-3 text-sm font-bold text-zinc-950 transition-colors hover:bg-zinc-200"
                  >
                    Explorar programación
                  </a>
                )}
              </div>

              <p className="mt-5 text-xs font-medium text-zinc-400 tabular-nums">
                {totalDirecto} en directo · {eventos.length} eventos disponibles ·{" "}
                {PROVEEDORES.length} proveedores activos
              </p>
            </div>
          </div>
        </section>

        {/* Category & Search Toolbar */}
        <section className="mx-auto max-w-7xl px-4 pt-6 sm:px-6">
          <nav
            aria-label="Categorías deportivas"
            className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-2"
          >
            {["Todos", ...CATEGORIAS_DEPORTES].map((cat) => {
              const activa = categoriaActiva === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  data-focusable="true"
                  onClick={() => {
                    setCategoriaActiva(cat);
                    setSubcategoriaActiva("Todas");
                  }}
                  className={`shrink-0 cursor-pointer whitespace-nowrap rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
                    activa
                      ? "bg-white text-zinc-950"
                      : "border border-white/8 bg-[#121721] text-zinc-300 hover:border-white/20 hover:bg-[#18202E] hover:text-white"
                  }`}
                >
                  {formatearDeporte(cat)}
                </button>
              );
            })}
          </nav>

          {subcategoriasDisponibles.length > 0 && (
            <nav
              aria-label="Ligas y competiciones"
              className="no-scrollbar mt-2 flex items-center gap-2 overflow-x-auto pb-1"
            >
              <button
                type="button"
                data-focusable="true"
                onClick={() => setSubcategoriaActiva("Todas")}
                className={`shrink-0 cursor-pointer whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  subcategoriaActiva === "Todas"
                    ? "bg-amber-400 text-zinc-950"
                    : "border border-white/8 bg-[#0E131C] text-zinc-400 hover:border-white/20 hover:text-white"
                }`}
              >
                Todas las ligas
              </button>
              {subcategoriasDisponibles.map((liga) => {
                const activa = subcategoriaActiva === liga;
                return (
                  <button
                    key={liga}
                    type="button"
                    data-focusable="true"
                    onClick={() => setSubcategoriaActiva(liga)}
                    className={`shrink-0 cursor-pointer whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                      activa
                        ? "bg-amber-400 text-zinc-950"
                        : "border border-white/8 bg-[#0E131C] text-zinc-300 hover:border-white/20 hover:text-white"
                    }`}
                  >
                    {liga}
                  </button>
                );
              })}
            </nav>
          )}

          <div className="mt-4 flex flex-col gap-3 border-b border-white/8 pb-5 md:flex-row md:items-center md:justify-between">
            <div className="relative w-full md:max-w-sm">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
              <input
                type="search"
                data-focusable="true"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar equipo, liga o competición..."
                aria-label="Buscar equipo, liga o competición"
                className="h-10 w-full rounded-lg border border-white/10 bg-[#10151E] pl-10 pr-4 text-sm text-white placeholder-zinc-500 transition-colors focus:border-white/35 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div
                role="group"
                aria-label="Filtrar por estado"
                className="flex items-center rounded-lg border border-white/8 bg-[#10151E] p-1"
              >
                {[
                  { id: "todos", label: "Todos" },
                  { id: "directo", label: "En directo" },
                  { id: "proximos", label: "Próximamente" },
                ].map((opt) => {
                  const activo = estadoFiltro === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-focusable="true"
                      onClick={() => setEstadoFiltro(opt.id)}
                      className={`shrink-0 cursor-pointer whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                        activo
                          ? "bg-white text-zinc-950"
                          : "text-zinc-400 hover:text-white"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                data-focusable="true"
                onClick={recargarEventos}
                disabled={cargandoEventos}
                className="inline-flex h-10 shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg border border-white/10 bg-[#10151E] px-3.5 text-xs font-semibold text-zinc-200 transition-colors hover:border-white/25 hover:text-white disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${cargandoEventos ? "animate-spin" : ""}`}
                />
                Actualizar
              </button>
            </div>
          </div>
        </section>

        {/* Section 1: En directo y próximamente (Horizontal Broadcast Strip) */}
        {!errorCarga && (cargandoEventos || eventosCarrusel.length > 0) && (
          <section
            id="en-directo"
            className="mx-auto max-w-7xl px-4 pt-8 sm:px-6"
          >
            <div className="flex items-center justify-between gap-4">
              <h2 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
                En directo y próximamente
              </h2>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-focusable="true"
                  onClick={() => desplazarCarrusel(-1)}
                  aria-label="Desplazar carrusel a la izquierda"
                  className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-white/12 bg-[#10151E] text-zinc-300 transition-colors hover:border-white/30 hover:text-white"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  data-focusable="true"
                  onClick={() => desplazarCarrusel(1)}
                  aria-label="Desplazar carrusel a la derecha"
                  className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-white/12 bg-[#10151E] text-zinc-300 transition-colors hover:border-white/30 hover:text-white"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>

            {cargandoEventos ? (
              <div className="mt-4 flex gap-4 overflow-hidden">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div
                    key={i}
                    className="w-[280px] shrink-0 sm:w-[300px]"
                  >
                    <div className="aspect-video w-full animate-pulse rounded-xl bg-[#121822]" />
                    <div className="mt-2.5 h-4 w-3/4 animate-pulse rounded bg-[#121822]" />
                    <div className="mt-1.5 h-3 w-1/2 animate-pulse rounded bg-[#121822]" />
                  </div>
                ))}
              </div>
            ) : (
              <div
                ref={carruselRef}
                className="no-scrollbar mt-4 flex snap-x gap-4 overflow-x-auto scroll-smooth pb-2"
              >
                {eventosCarrusel.map((ev) => {
                  const titulo = ev.visitante
                    ? `${ev.local} vs ${ev.visitante}`
                    : ev.local;
                  return (
                    <button
                      key={`strip-${ev.id}`}
                      type="button"
                      data-focusable="true"
                      onClick={() => abrirReproductor(ev)}
                      className="group w-[272px] shrink-0 cursor-pointer snap-start text-left sm:w-[296px]"
                    >
                      <div className="overflow-hidden rounded-xl border border-white/10 transition-colors group-hover:border-white/30">
                        <EventThumbnail evento={ev} />
                      </div>
                      <h3 className="mt-2.5 truncate text-sm font-bold text-white transition-colors group-hover:text-amber-400">
                        {titulo}
                      </h3>
                      <p className="mt-0.5 truncate text-xs text-zinc-400 tabular-nums">
                        {ev.liga} · {formatearHoraLocal(ev.inicio_utc)}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* Section 2: Full Broadcast Grid */}
        <section
          id="cartelera"
          className="mx-auto max-w-7xl px-4 py-10 sm:px-6"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Programación completa
            </h2>
            {!cargandoEventos && (
              <p className="text-xs font-medium text-zinc-400 tabular-nums">
                {eventosFiltrados.length}{" "}
                {eventosFiltrados.length === 1
                  ? "evento encontrado"
                  : "eventos encontrados"}
              </p>
            )}
          </div>

          {errorCarga ? (
            <div className="mt-6 rounded-xl border border-red-500/25 bg-[#10151E] p-8 text-center">
              <p className="text-base font-bold text-white">{errorCarga}</p>
              <button
                type="button"
                data-focusable="true"
                onClick={recargarEventos}
                className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-lg bg-white px-5 py-2.5 text-xs font-bold text-zinc-950 transition-colors hover:bg-zinc-200"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Reintentar carga
              </button>
            </div>
          ) : cargandoEventos ? (
            <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <div
                  key={i}
                  className="overflow-hidden rounded-xl border border-white/8 bg-[#10151E]"
                >
                  <div className="aspect-video w-full animate-pulse bg-[#161D29]" />
                  <div className="space-y-3 p-4">
                    <div className="h-4 w-4/5 animate-pulse rounded bg-[#161D29]" />
                    <div className="h-3 w-3/5 animate-pulse rounded bg-[#161D29]" />
                    <div className="h-9 w-full animate-pulse rounded-lg bg-[#161D29]" />
                  </div>
                </div>
              ))}
            </div>
          ) : eventosFiltrados.length === 0 ? (
            <div className="mt-6 rounded-xl border border-white/8 bg-[#10151E] p-8 text-center">
              <Tv className="mx-auto h-9 w-9 text-zinc-500" />
              <p className="mt-3 text-base font-bold text-white">
                No hay eventos que coincidan con tu filtro
              </p>
              <p className="mt-1 text-sm text-zinc-400">
                Limpia la búsqueda o consulta directamente estos proveedores:
              </p>

              <div className="mt-5 flex flex-wrap justify-center gap-2.5">
                <button
                  type="button"
                  data-focusable="true"
                  onClick={limpiarFiltros}
                  className="cursor-pointer rounded-lg bg-white px-4 py-2 text-xs font-bold text-zinc-950 transition-colors hover:bg-zinc-200"
                >
                  Limpiar filtros
                </button>
                {proveedoresManuales.map((prov) => {
                  const href = prov.buildSearchHurl(busqueda.trim(), {
                    deporte: categoriaActiva === "Todos" ? "" : categoriaActiva,
                  });
                  return (
                    <a
                      key={prov.id}
                      href={href}
                      data-focusable="true"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#161D29] px-4 py-2 text-xs font-semibold text-zinc-200 transition-colors hover:border-white/30 hover:text-white"
                    >
                      Buscar en {prov.nombre}
                      <ExternalLink className="h-3.5 w-3.5 text-zinc-400" />
                    </a>
                  );
                })}
              </div>
            </div>
          ) : (
            <>
              <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {(eventosFiltrados.length > 150
                  ? eventosFiltrados.slice(0, limiteEventosVisibles)
                  : eventosFiltrados
                ).map((ev) => {
                  const provsCompatibles = porDeporte(ev.deporte);
                  const enlacesManuales = provsCompatibles.slice(0, 3);
                  const queryEvento = [ev.local, ev.visitante]
                    .filter(Boolean)
                    .join(" ");
                  const titulo = ev.visitante
                    ? `${ev.local} vs ${ev.visitante}`
                    : ev.local;

                  return (
                    <article
                      key={ev.id}
                      className="bm-event-card group flex flex-col justify-between overflow-hidden rounded-xl border border-white/8 bg-[#10151E] transition-colors hover:border-white/20"
                    >
                      <div>
                        <button
                          type="button"
                          tabIndex={modoTv ? -1 : undefined}
                          onClick={() => abrirReproductor(ev)}
                          aria-label={`Ver señales de ${titulo}`}
                          className="block w-full cursor-pointer text-left"
                        >
                          <EventThumbnail evento={ev} />
                        </button>

                        <div className="px-4 pt-3.5">
                          <h3 className="line-clamp-2 text-base font-bold leading-snug text-white">
                            {titulo}
                          </h3>
                          <p className="mt-1.5 text-xs text-zinc-400 tabular-nums">
                            {ev.liga} · {formatearHoraLocal(ev.inicio_utc)} ·{" "}
                            {provsCompatibles.length} fuentes
                          </p>
                        </div>
                      </div>

                      <div className="mt-4 flex flex-col gap-2.5 border-t border-white/8 p-4">
                        <button
                          type="button"
                          data-focusable="true"
                          onClick={() => abrirReproductor(ev)}
                          className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-white px-4 py-2.5 text-xs font-bold text-zinc-950 transition-colors hover:bg-zinc-200"
                        >
                          <Play className="h-3.5 w-3.5 fill-current" />
                          {ev.fuentes?.length
                            ? `${ev.fuentes.length} señales listas`
                            : "Ver señales"}
                        </button>

                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-zinc-500">
                          <span>Manual:</span>
                          {enlacesManuales.map((prov, idx) => (
                            <span key={prov.id} className="inline-flex items-center gap-2">
                              <a
                                href={prov.buildSearchHurl(queryEvento, ev)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-zinc-400 transition-colors hover:text-white hover:underline"
                              >
                                {prov.nombre}
                              </a>
                              {idx < enlacesManuales.length - 1 && (
                                <span aria-hidden="true" className="text-zinc-700">
                                  ·
                                </span>
                              )}
                            </span>
                          ))}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
              {eventosFiltrados.length > limiteEventosVisibles && (
                <div className="mt-6 flex justify-center">
                  <button
                    type="button"
                    data-focusable="true"
                    onClick={() => setLimiteEventosVisibles((prev) => prev + 60)}
                    className="cursor-pointer rounded-lg border border-white/15 bg-[#121721] px-6 py-3 text-xs font-bold text-white transition-colors hover:border-white/35 hover:bg-[#192231]"
                  >
                    Mostrar más eventos ({eventosFiltrados.length - limiteEventosVisibles} restantes)
                  </button>
                </div>
              )}
            </>
          )}
        </section>

        {/* Section 3: Dedicated 24/7 Sports TV Channels (Separate from Match Modals) */}
        <section
          id="canales-tv"
          className="border-t border-white/8 bg-[#080B11] py-10"
        >
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-display text-2xl font-bold tracking-tight text-white">
                  Canales TV 24/7 en directo
                </h2>
                <p className="mt-1 text-xs text-zinc-400">
                  Emisión continua por canal oficial o deportivo aparte de la programación por partido
                </p>
              </div>

              <div
                role="group"
                aria-label="Filtrar canales TV por idioma"
                className="flex flex-wrap items-center gap-1 rounded-lg border border-white/8 bg-[#10151E] p-1"
              >
                {[
                  { id: "ALL", label: `Todos (${canalesTvActivos.length})` },
                  { id: "ES", label: "Español" },
                  { id: "AR", label: "Árabe" },
                  { id: "EN", label: "Inglés" },
                ].map((tab) => {
                  const activo = canalIdiomaFiltro === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      data-focusable="true"
                      onClick={() => setCanalIdiomaFiltro(tab.id)}
                      className={`shrink-0 cursor-pointer whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold tabular-nums transition-colors ${
                        activo
                          ? "bg-white text-zinc-950"
                          : "text-zinc-300 hover:text-white"
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {canalesTvFiltrados.map((canal) => {
                const requiresRelayBadge = Boolean(
                  canal.requiresRelay && !getRelayBaseUrl(channelOverrides?.[canal.id])
                );
                return (
                  <button
                    key={canal.id}
                    type="button"
                    data-focusable="true"
                    onClick={() => abrirCanalTv24(canal)}
                    className="bm-channel-card group flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-white/8 bg-[#10151E] p-3.5 text-left transition-colors hover:border-white/25 hover:bg-[#141B27]"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-bold text-white group-hover:text-emerald-400">
                          {canal.nombre}
                        </p>
                        {requiresRelayBadge && (
                          <span className="shrink-0 rounded border border-amber-400/35 bg-amber-400/10 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-300">
                            Requiere relay
                          </span>
                        )}
                      </div>
                      <p className="mt-1 truncate text-xs text-zinc-400 tabular-nums">
                        {canal.categoria} · {canal.calidad} · {canal.idioma}
                      </p>
                    </div>
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#161D29] text-white transition-colors group-hover:border-white group-hover:bg-white group-hover:text-zinc-950">
                      <Play className="h-4 w-4 fill-current" />
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-white/8 bg-[#070A0F] py-6">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-3 px-4 text-xs text-zinc-500 sm:flex-row sm:items-center sm:px-6">
          <div className="flex items-center gap-3">
            <span className="font-display text-sm font-extrabold tracking-wide text-white">
              BYMONTANA
            </span>
            <span aria-hidden="true">·</span>
            <span>Agregador deportivo en directo</span>
          </div>
          <p>
            Rutas relativas activas: /api/proxy y /api/hls · Cloudflare Workers
          </p>
        </div>
      </footer>

      {eventoModal && (
        <Suspense
          fallback={
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/85"
              role="dialog"
              aria-modal="true"
            >
              <Loader2 className="h-8 w-8 animate-spin text-emerald-400" />
            </div>
          }
        >
          <StreamModal
            evento={eventoModal}
            fuentes={fuentesModal}
            cargando={extrayendoFuentes}
            rejectedHosts={rejectedHosts}
            modoTv={modoTv}
            zappingMode={modoCanalesZapping && Boolean(eventoModal?.esCanalTv)}
            channelNumber={canalActivoIndex >= 0 ? canalActivoIndex + 1 : 0}
            channelTotal={canalListaActiva.length}
            hasUnlimitedAccess={hasUnlimitedAccess}
            tierLabel={tierLabel}
            freeRemainingSec={freeQuota.remainingSec}
            freeCooldownLeftSec={freeCooldownLeftSec}
            onOpenAccount={() => openAccountModal("cuenta")}
            onOpenVipCode={() => openAccountModal("vip")}
            onPrevChannel={
              eventoModal?.esCanalTv && canalListaActiva.length > 1
                ? () => navegarCanalTv24(-1)
                : null
            }
            onNextChannel={
              eventoModal?.esCanalTv && canalListaActiva.length > 1
                ? () => navegarCanalTv24(1)
                : null
            }
            onRejectedHost={registrarHostRechazado}
            onClose={cerrarReproductor}
            onRetry={abrirReproductor}
          />
        </Suspense>
      )}

      {accountModalOpen && (
        <Suspense fallback={null}>
          <AccountModal
            open={accountModalOpen}
            initialTab={accountModalTab}
            firebaseUser={firebaseUser}
            userProfile={userProfile}
            vipSession={vipSession}
            isOwnerAdmin={isOwnerAdmin}
            hasUnlimitedAccess={hasUnlimitedAccess}
            tierLabel={tierLabel}
            freeRemainingSec={freeQuota.remainingSec}
            freeCooldownLeftSec={freeCooldownLeftSec}
            channelOverrides={channelOverrides}
            onVipSessionChange={setVipSession}
            onClose={() => setAccountModalOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
