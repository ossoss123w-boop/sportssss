import pelotaLibre from "./pelota-libre.js";
import futbolLibre from "./futbol-libre.js";
import teledeporteHd from "./teledeporte-hd.js";
import rojadirecta from "./rojadirecta.js";
import pirlotv from "./pirlotv.js";
import tarjetarojatv from "./tarjetarojatv.js";
import beinArabiaHd from "./bein-arabia-hd.js";
import arryadiaMaroc from "./arryadia-maroc.js";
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

export const PROVEEDORES = [
  pelotaLibre,
  futbolLibre,
  teledeporteHd,
  rojadirecta,
  pirlotv,
  tarjetarojatv,
  beinArabiaHd,
  arryadiaMaroc,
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

function rankTipo(tipo) {
  if (tipo === "hls") return 0;
  if (tipo === "html5") return 1;
  return 2;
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

  fuentes.sort((a, b) => {
    const tipoDiff = rankTipo(a.tipo) - rankTipo(b.tipo);
    if (tipoDiff !== 0) return tipoDiff;
    return rankCalidad(a.calidad) - rankCalidad(b.calidad);
  });

  return fuentes;
}
