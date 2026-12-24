import { resolverFuente } from "./_extractor.js";

const SPORT_PATHS = {
  Baloncesto: "/nba-streams",
  NFL: "/nfl-streams-live-31",
  MMA: "/mma-streams-live-36",
  Motor: "/motor-streams-live-26",
};

const provider = {
  id: "buffstreams",
  nombre: "BuffStreams",
  deportes: ["Baloncesto", "NFL", "MMA", "Motor", "Ciclismo", "Golf"],
  origen: "https://ms.buffstream.io/index-version-27",
  idiomaDefault: "EN",
  buildSearchHurl(_, evento) {
    const path = evento?.deporte ? SPORT_PATHS[evento.deporte] : "";
    return path
      ? `https://ms.buffstream.io${path}`
      : "https://ms.buffstream.io/index-version-27";
  },
  async buscar(evento, options = {}) {
    const sportUrl = this.buildSearchHurl("", evento);
    return resolverFuente(evento, this, [sportUrl, this.origen], options);
  },
};

export default provider;
