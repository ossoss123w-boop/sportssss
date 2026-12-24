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
import { probeHlsSource } from "./_extractor.js";
import { fetchProviderRanking } from "../utils/network.js";

export const PROVEEDORES = [
  ppvSt,
  pelotaLibre,
  futbolLibre,
  rojadirecta,
  pirlotv,
  tarjetarojatv,
  yallaShoot,
  kooralive,
  kora4live,
  beinMatch,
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

function esFuente1080Real(src) {
  if ((src.maxHeight || 0) >= 1080) return true;
  const c = String(src.calidad || "").toUpperCase();
  return c === "4K" || c === "2160P" || c === "1080P" || c === "FHD";
}

function rankFuente(src) {
  const isMedia = src.tipo === "hls" || src.tipo === "html5";
  const is1080 = esFuente1080Real(src);
  if (isMedia && src.verificado && is1080) return 0;
  if (isMedia && src.verificado) return 1;
  if (src.tipo === "iframe" && is1080) return 2;
  if (src.tipo === "iframe") return 3;
  if (isMedia && is1080) return 4;
  if (isMedia) return 5;
  return 6;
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
  if (proveedorId === "daddylive") return 0;
  if (proveedorId === "ppv-st") return 1;
  if (
    proveedorId === "yalla-shoot" ||
    proveedorId === "kooralive" ||
    proveedorId === "kora4live" ||
    proveedorId === "bein-match"
  ) {
    return 2;
  }
  return 3;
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

export async function buscarFuentesEvento(evento, options = {}) {
  const { signal = null, onRejectedHost = null, forceRefresh = false } = options;
  if (signal?.aborted) return [];

  const cacheKey = String(evento?.id || `${evento?.deporte || ""}:${evento?.titulo || ""}`).trim();
  if (!forceRefresh && cacheKey) {
    const cached = getCachedEventSources(cacheKey);
    if (cached) return cached;
  }

  const rankingData = await fetchProviderRanking({ signal });
  const rankingMap = rankingData?.targets || {};

  const candidatos = [...porDeporte(evento.deporte)].sort((a, b) => {
    const scoreA = getProviderScore(rankingMap, a.id);
    const scoreB = getProviderScore(rankingMap, b.id);
    if (scoreA !== scoreB) return scoreB - scoreA;
    return rankProveedor1080(a.id) - rankProveedor1080(b.id);
  });

  const fuentes = [];
  const vistas = new Set();

  // Fan-out en lotes de 6 para no saturar navegadores de Smart TV ni subrequests
  const BATCH_SIZE = 6;
  for (let i = 0; i < candidatos.length; i += BATCH_SIZE) {
    if (signal?.aborted) return [];
    const batch = candidatos.slice(i, i + BATCH_SIZE);
    const resultados = await Promise.allSettled(
      batch.map((prov) => prov.buscar(evento, { signal, onRejectedHost }))
    );

    for (const res of resultados) {
      if (res.status !== "fulfilled" || !Array.isArray(res.value)) continue;
      for (const f of res.value) {
        // Deduplicación estricta por URL normalizada preservando respaldos de la misma calidad
        const clave = normalizeDedupeUrl(f.rawUrl || f.url);
        if (clave && !vistas.has(clave)) {
          vistas.add(clave);
          fuentes.push({
            ...f,
            rankingScore: getProviderScore(rankingMap, f.proveedorId),
          });
        }
      }
    }
  }

  if (signal?.aborted) return [];

  // Sondear hasta 24 candidatos HLS via /api/hls (modo económico por defecto)
  const hlsIndices = [];
  fuentes.forEach((f, idx) => {
    if (f.tipo === "hls" && hlsIndices.length < 24) {
      hlsIndices.push(idx);
    }
  });

  const PROBE_BATCH = 6;
  for (let i = 0; i < hlsIndices.length; i += PROBE_BATCH) {
    if (signal?.aborted) return [];
    const slice = hlsIndices.slice(i, i + PROBE_BATCH);
    const probes = await Promise.allSettled(
      slice.map((idx) => probeHlsSource(fuentes[idx], { signal, onRejectedHost }))
    );
    probes.forEach((res, j) => {
      if (res.status === "fulfilled" && res.value) {
        fuentes[slice[j]] = res.value;
      }
    });
  }

  fuentes.sort((a, b) => {
    const tierDiff = rankFuente(a) - rankFuente(b);
    if (tierDiff !== 0) return tierDiff;
    const calDiff = rankCalidad(a) - rankCalidad(b);
    if (calDiff !== 0) return calDiff;
    const scoreDiff = (b.rankingScore ?? -1) - (a.rankingScore ?? -1);
    if (scoreDiff !== 0) return scoreDiff;
    return rankProveedor1080(a.proveedorId) - rankProveedor1080(b.proveedorId);
  });

  if (!signal?.aborted && cacheKey && fuentes.length > 0) {
    setCachedEventSources(cacheKey, fuentes);
  }

  return fuentes;
}
