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

export async function buscarFuentesEvento(evento) {
  const candidatos = porDeporte(evento.deporte);
  const resultados = await Promise.allSettled(
    candidatos.map((prov) => prov.buscar(evento))
  );

  const fuentes = [];
  const vistas = new Set();

  for (const res of resultados) {
    if (res.status !== "fulfilled" || !Array.isArray(res.value)) continue;
    for (const f of res.value) {
      const clave = f.rawUrl || f.url;
      if (!vistas.has(clave)) {
        vistas.add(clave);
        fuentes.push(f);
      }
    }
  }

  // Probe up to 24 HLS candidates via /api/hls to read real #EXT-X-STREAM-INF RESOLUTION=WxH
  // so 1920x1080 verified streams rank strictly above 720p fallback streams
  const hlsIndices = [];
  fuentes.forEach((f, idx) => {
    if (f.tipo === "hls" && hlsIndices.length < 24) {
      hlsIndices.push(idx);
    }
  });

  if (hlsIndices.length > 0) {
    const probes = await Promise.allSettled(
      hlsIndices.map((idx) => probeHlsSource(fuentes[idx]))
    );
    probes.forEach((res, i) => {
      if (res.status === "fulfilled" && res.value) {
        fuentes[hlsIndices[i]] = res.value;
      }
    });
  }

  fuentes.sort((a, b) => {
    const tierDiff = rankFuente(a) - rankFuente(b);
    if (tierDiff !== 0) return tierDiff;
    const calDiff = rankCalidad(a) - rankCalidad(b);
    if (calDiff !== 0) return calDiff;
    return rankProveedor1080(a.proveedorId) - rankProveedor1080(b.proveedorId);
  });

  return fuentes;
}
