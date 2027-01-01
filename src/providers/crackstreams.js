import { resolverFuente } from "./_extractor.js";

const SPORT_PATHS = {
  Baloncesto: "/nba-regular-18",
  NFL: "/nfl-streams52",
  MMA: "/mma-streams42",
};

const provider = {
  id: "crackstreams",
  nombre: "CrackStreams",
  deportes: [
    "Futbol",
    "MMA",
    "Baloncesto",
    "NFL",
    "Tenis",
    "Cricket",
    "Rugby",
    "Ciclismo",
    "Golf",
  ],
  origen: "https://crackstreams.io/index-v73",
  idiomaDefault: "EN",
  buildSearchHurl(_, evento) {
    const path = evento?.deporte ? SPORT_PATHS[evento.deporte] : "";
    return path
      ? `https://crackstreams.io${path}`
      : "https://crackstreams.io/index-v73";
  },
  async buscar(evento, options = {}) {
    const sportUrl = this.buildSearchHurl("", evento);
    const extra =
      evento?.deporte === "MMA"
        ? [
            "https://olympicstreams.io/mmastreams",
            "https://olympicstreams.io/boxingstream",
            "https://crackstreams.io/boxing-streams44",
          ]
        : evento?.deporte === "Futbol"
        ? ["https://olympicstreams.io/soccerstreams", this.origen]
        : evento?.deporte === "Baloncesto"
        ? ["https://olympicstreams.io/nbastreams", this.origen]
        : [this.origen];
    return resolverFuente(evento, this, [sportUrl, ...extra], options);
  },
};

export default provider;
