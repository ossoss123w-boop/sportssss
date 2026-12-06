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

function rankFuente(src) {
  const isMedia = src.tipo === "hls" || src.tipo === "html5";
  if (isMedia && src.verificado) return 0;
  if (src.tipo === "iframe") return 1;
  if (isMedia) return 2;
  return 3;
}

function rankCalidad(calidad = "HD") {
  const c = String(calidad).toUpperCase();
  if (c === "4K" || c === "2160P") return 0;
  if (c === "1080P" || c === "FHD") return 1;
  if (c === "720P") return 2;
  if (c === "HD") return 3;
  return 4;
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

  // Probe top HLS candidates via /api/hls so verified HTML5 streams rank first
  // and Cloudflare-blocked HLS streams don't spin ahead of exact-match embeds
  const hlsIndices = [];
  fuentes.forEach((f, idx) => {
    if (f.tipo === "hls" && hlsIndices.length < 12) {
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
    return rankCalidad(a.calidad) - rankCalidad(b.calidad);
  });

  return fuentes;
}
