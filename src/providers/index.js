import pelotaLibre from "./pelota-libre.js";
import futbolLibre from "./futbol-libre.js";
import rojadirecta from "./rojadirecta.js";
import pirlotv from "./pirlotv.js";
import tarjetarojatv from "./tarjetarojatv.js";
import yallaShoot from "./yalla-shoot.js";
import kooralive from "./kooralive.js";
import kora4live from "./kora4live.js";
import beinMatch from "./bein-match.js";
import fawanews from "./fawanews.js";
import sportsurge from "./sportsurge.js";
import streameast from "./streameast.js";
import methstreams from "./methstreams.js";
import crackstreams from "./crackstreams.js";
import buffstreams from "./buffstreams.js";
import vipleague from "./vipleague.js";
import vipbox from "./vipbox.js";
import daddylive from "./daddylive.js";
import totalsportek from "./totalsportek.js";
import sportlemon from "./sportlemon.js";
import tizCycling from "./tiz-cycling.js";
import ppvSt from "./ppv-st.js";
import adstrim from "./adstrim.js";
import futbolenvivo from "./futbolenvivo.js";
import kooraLiveTv from "./koora-live-tv.js";
import yallaKooraArabia from "./yalla-koora-arabia.js";
import streamedGlobal from "./streamed-global.js";
import rbtvGlobal from "./rbtv-global.js";
import latamLibre from "./latam-libre.js";
import arabKooraMax from "./arab-koora-max.js";
import { probeHlsSource } from "./_extractor.js";
import { fetchProviderRanking } from "../utils/network.js";
import { getMappedChannelsForEvent } from "../services/broadcasterMap.js";
import { TV_CHANNELS_24_7, resolverCanalTv24 } from "../services/tvChannels.js";

export const PROVEEDORES = [
  streamedGlobal,
  rbtvGlobal,
  latamLibre,
  arabKooraMax,
  ppvSt,
  adstrim,
  pelotaLibre,
  futbolLibre,
  futbolenvivo,
  rojadirecta,
  pirlotv,
  tarjetarojatv,
  yallaShoot,
  kooralive,
  kora4live,
  beinMatch,
  kooraLiveTv,
  yallaKooraArabia,
  fawanews,
  sportsurge,
  streameast,
  methstreams,
  crackstreams,
  vipleague,
  vipbox,
  buffstreams,
  totalsportek,
  sportlemon,
  tizCycling,
  daddylive,
];

export const CATEGORIAS_DEPORTES = [
  "Futbol",
  "MMA",
  "Motor",
  "Baloncesto",
  "NFL",
  "Tenis",
  "Cricket",
  "Rugby",
  "Ciclismo",
  "Golf",
];

const ALIAS_DEPORTE = {
  futbol: "futbol",
  "fútbol": "futbol",
  mma: "mma",
  "mma y combate": "mma",
  motor: "motor",
  baloncesto: "baloncesto",
  nfl: "nfl",
  tenis: "tenis",
  cricket: "cricket",
  rugby: "rugby",
  ciclismo: "ciclismo",
  golf: "golf",
};

function normalizarCategoria(deporte) {
  if (!deporte) return "";
  const clave = deporte.trim().toLowerCase();
  return ALIAS_DEPORTE[clave] || clave;
}

export function porDeporte(deporte) {
  if (!deporte || deporte === "Todos") return PROVEEDORES;
  const target = normalizarCategoria(deporte);
  return PROVEEDORES.filter((p) =>
    p.deportes.some((d) => normalizarCategoria(d) === target)
  );
}

function esFuenteVideoPuro(src) {
  return Boolean(src && (src.tipo === "hls" || src.tipo === "html5") && (src.url || src.rawUrl));
}

function esFuente1080Real(src) {
  if ((src.maxHeight || 0) >= 1080) return true;
  const c = String(src.calidad || "").toUpperCase();
  return c === "4K" || c === "2160P" || c === "1080P" || c === "FHD";
}

function rankFuente(src) {
  const isMedia = src.tipo === "hls" || src.tipo === "html5";
  if (!isMedia) return 99;
  const is1080 = esFuente1080Real(src);
  const eqOffset = src.esCanalEquivalente ? 4 : 0;
  if (src.verificado && is1080) return 0 + eqOffset;
  if (src.verificado) return 1 + eqOffset;
  if (is1080) return 2 + eqOffset;
  return 3 + eqOffset;
}

function rankCalidad(src) {
  const h = Number(src.maxHeight || 0);
  if (h >= 2160) return 0;
  if (h >= 1080) return 1;
  const c = String(src.calidad || "720p").toUpperCase();
  if (c === "4K" || c === "2160P") return 2;
  if (c === "1080P" || c === "FHD") return 3;
  if (h >= 720 || c === "720P") return 4;
  if (c === "HD") return 5;
  return 6;
}

function rankProveedor1080(proveedorId = "") {
  if (
    proveedorId === "streamed-global" ||
    proveedorId === "ppv-st" ||
    proveedorId === "adstrim"
  ) {
    return 0;
  }
  if (
    proveedorId === "latam-libre" ||
    proveedorId === "arab-koora-max" ||
    proveedorId === "rbtv-global" ||
    proveedorId === "tarjetarojatv" ||
    proveedorId === "pelota-libre" ||
    proveedorId === "futbol-libre" ||
    proveedorId === "futbolenvivo" ||
    proveedorId === "rojadirecta" ||
    proveedorId === "pirlotv" ||
    proveedorId === "yalla-shoot" ||
    proveedorId === "kooralive" ||
    proveedorId === "kora4live" ||
    proveedorId === "bein-match" ||
    proveedorId === "koora-live-tv" ||
    proveedorId === "yalla-koora-arabia"
  ) {
    return 1;
  }
  if (proveedorId === "daddylive") return 3;
  return 2;
}

function getProviderScore(rankingMap, providerId) {
  const entry = rankingMap?.[providerId];
  if (!entry || typeof entry.score !== "number") return -1;
  return entry.score;
}

const EVENT_CACHE_TTL_MS = 90 * 1000;
const MAX_EVENT_CACHE_ENTRIES = 50;
const eventSourcesCache = new Map();

function normalizeDedupeUrl(raw = "") {
  const s = String(raw || "").trim();
  if (!s) return "";
  try {
    const u = new URL(s);
    u.hash = "";
    const drop = [
      "fbclid",
      "gclid",
      "dclid",
      "msclkid",
      "yclid",
      "mc_eid",
      "mc_cid",
      "ref_src",
      "igshid",
      "_ga",
      "_gl",
    ];
    for (const k of drop) u.searchParams.delete(k);
    u.hostname = u.hostname.toLowerCase();
    return u.toString().replace(/\/+$/, "");
  } catch {
    return s.replace(/\/+$/, "");
  }
}

function getCachedEventSources(key) {
  const entry = eventSourcesCache.get(key);
  if (!entry) return null;
  if (Date.now() >= entry.expiresAt) {
    eventSourcesCache.delete(key);
    return null;
  }
  return entry.fuentes;
}

function setCachedEventSources(key, fuentes) {
  if (!key || !Array.isArray(fuentes) || fuentes.length === 0) return;
  const now = Date.now();
  for (const [k, v] of eventSourcesCache.entries()) {
    if (now >= v.expiresAt) eventSourcesCache.delete(k);
  }
  while (eventSourcesCache.size >= MAX_EVENT_CACHE_ENTRIES) {
    const oldest = eventSourcesCache.keys().next().value;
    if (oldest === undefined) break;
    eventSourcesCache.delete(oldest);
  }
  eventSourcesCache.set(key, {
    expiresAt: now + EVENT_CACHE_TTL_MS,
    fuentes,
  });
}

function sortFuentesList(fuentes) {
  return [...fuentes]
    .filter(esFuenteVideoPuro)
    .sort((a, b) => {
      const tierDiff = rankFuente(a) - rankFuente(b);
      if (tierDiff !== 0) return tierDiff;
      const calDiff = rankCalidad(a) - rankCalidad(b);
      if (calDiff !== 0) return calDiff;
      const scoreDiff = (b.rankingScore ?? -1) - (a.rankingScore ?? -1);
      if (scoreDiff !== 0) return scoreDiff;
      const provDiff = rankProveedor1080(a.proveedorId) - rankProveedor1080(b.proveedorId);
      if (provDiff !== 0) return provDiff;
      return (a.mirrorJitter ?? 0) - (b.mirrorJitter ?? 0);
    });
}

/**
 * Resuelve canales emisores oficiales equivalentes (beIN Sports, Movistar, DAZN, SSC, Sky, etc.)
 * para la competición/deporte del evento en el idioma solicitado, devolviendo solo vídeo HLS puro.
 */
export async function resolveLanguageBroadcasters(evento, targetLang = "ALL", options = {}) {
  const { signal = null, onRejectedHost = null, limitPerLang = 3 } = options;
  if (!evento || signal?.aborted) return [];

  const channels = getMappedChannelsForEvent(evento, TV_CHANNELS_24_7, targetLang, limitPerLang);
  if (channels.length === 0) return [];

  const resolved = await Promise.allSettled(
    channels.map(async (ch) => {
      if (signal?.aborted) return [];
      const list = await Promise.race([
        resolverCanalTv24(ch, { signal, onRejectedHost }),
        new Promise((resolve) => setTimeout(() => resolve([]), 4500)),
      ]);
      return (Array.isArray(list) ? list : [])
        .filter(esFuenteVideoPuro)
        .map((src) => ({
          ...src,
          canal: ch.nombre,
          proveedor: src.proveedor || "Emisora Oficial HD",
          idioma: ch.mappedLang || ch.idioma || src.idioma || "EN",
          esCanalEquivalente: true,
          mirrorJitter: Math.random(),
        }));
    })
  );

  const out = [];
  const seen = new Set();
  for (const r of resolved) {
    if (r.status !== "fulfilled") continue;
    for (const src of r.value) {
      const clave = normalizeDedupeUrl(src.rawUrl || src.url);
      if (clave && !seen.has(clave)) {
        seen.add(clave);
        out.push(src);
      }
    }
  }
  return sortFuentesList(out);
}

const FAST_PRIORITY_IDS = new Set([
  "streamed-global",
  "rbtv-global",
  "latam-libre",
  "arab-koora-max",
  "daddylive",
  "ppv-st",
  "adstrim",
  "tarjetarojatv",
  "pelota-libre",
  "futbol-libre",
  "futbolenvivo",
  "rojadirecta",
  "pirlotv",
  "yalla-shoot",
  "kooralive",
  "kora4live",
  "bein-match",
  "koora-live-tv",
  "yalla-koora-arabia",
]);

export async function buscarFuentesEvento(evento, options = {}) {
  const { signal = null, onRejectedHost = null, onProgress = null, forceRefresh = false } = options;
  if (signal?.aborted) return [];

  const cacheKey = String(evento?.id || `${evento?.deporte || ""}:${evento?.titulo || ""}`).trim();
  if (!forceRefresh && cacheKey) {
    const cached = getCachedEventSources(cacheKey);
    if (cached) return cached;
  }

  // No bloquear la apertura más de 400 ms esperando el ranking si aún no está cacheado
  const rankingData = await Promise.race([
    fetchProviderRanking({ signal }),
    new Promise((resolve) => setTimeout(() => resolve({ targets: {} }), 400)),
  ]);
  const rankingMap = rankingData?.targets || {};

  const candidatos = [...porDeporte(evento.deporte)].sort((a, b) => {
    const fastA = FAST_PRIORITY_IDS.has(a.id) ? 0 : 1;
    const fastB = FAST_PRIORITY_IDS.has(b.id) ? 0 : 1;
    if (fastA !== fastB) return fastA - fastB;
    const scoreA = getProviderScore(rankingMap, a.id);
    const scoreB = getProviderScore(rankingMap, b.id);
    if (scoreA !== scoreB) return scoreB - scoreA;
    return rankProveedor1080(a.id) - rankProveedor1080(b.id);
  });

  const fuentes = [];
  const vistas = new Set();

  const appendBatchResults = (items = []) => {
    let added = false;
    for (const f of items) {
      if (!esFuenteVideoPuro(f)) continue;
      const clave = normalizeDedupeUrl(f.rawUrl || f.url);
      if (clave && !vistas.has(clave)) {
        vistas.add(clave);
        fuentes.push({
          ...f,
          rankingScore: getProviderScore(rankingMap, f.proveedorId),
          mirrorJitter: typeof f.mirrorJitter === "number" ? f.mirrorJitter : Math.random(),
        });
        added = true;
      }
    }
    if (added && onProgress && !signal?.aborted) {
      onProgress(sortFuentesList(fuentes));
    }
  };

  // Canales emisores oficiales por idioma en paralelo como respaldo puro garantizado (1 por idioma al inicio)
  const broadcastersPromise = resolveLanguageBroadcasters(evento, "ALL", {
    signal,
    onRejectedHost,
    limitPerLang: 1,
  }).then((eqSources) => {
    if (eqSources.length > 0 && !signal?.aborted) {
      appendBatchResults(eqSources);
    }
  });

  // 2 oleadas rápidas de extracción pura en paralelo
  const WAVE_SIZE = 15;
  for (let i = 0; i < candidatos.length; i += WAVE_SIZE) {
    if (signal?.aborted) return [];
    const wave = candidatos.slice(i, i + WAVE_SIZE);
    await Promise.allSettled(
      wave.map(async (prov) => {
        if (signal?.aborted) return;
        try {
          const res = await prov.buscar(evento, { signal, onRejectedHost });
          if (Array.isArray(res) && res.length > 0 && !signal?.aborted) {
            appendBatchResults(res);
          }
        } catch {
          // ignorar proveedor fallido
        }
      })
    );
  }

  await broadcastersPromise.catch(() => {});

  if (signal?.aborted) return [];

  // Sondear hasta 14 candidatos HLS en paralelo con timeout corto (2.5 s) para confirmar 1080p sin frenar
  const hlsIndices = [];
  fuentes.forEach((f, idx) => {
    if (f.tipo === "hls" && !f.verificado && hlsIndices.length < 14) {
      hlsIndices.push(idx);
    }
  });

  const PROBE_BATCH = 7;
  for (let i = 0; i < hlsIndices.length; i += PROBE_BATCH) {
    if (signal?.aborted) return [];
    const slice = hlsIndices.slice(i, i + PROBE_BATCH);
    const probes = await Promise.allSettled(
      slice.map((idx) =>
        Promise.race([
          probeHlsSource(fuentes[idx], { signal, onRejectedHost }),
          new Promise((resolve) => setTimeout(() => resolve(fuentes[idx]), 2500)),
        ])
      )
    );
    probes.forEach((res, j) => {
      if (res.status === "fulfilled" && res.value) {
        fuentes[slice[j]] = res.value;
      }
    });
  }

  const sorted = sortFuentesList(fuentes);

  if (!signal?.aborted && cacheKey && sorted.length > 0) {
    setCachedEventSources(cacheKey, sorted);
  }

  return sorted;
}
