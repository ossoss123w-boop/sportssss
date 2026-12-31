import { resolverFuente } from "./_extractor.js";

const SPORT_PATHS = {
  Futbol: "/live-stream/soccer-streams/v1",
  MMA: "/live-stream/ufc/v1",
  Motor: "/live-stream/f1/v1",
  Baloncesto: "/live-stream/nba/v1",
  NFL: "/live-stream/nfl/v1",
};

const provider = {
  id: "streameast",
  nombre: "StreamEast",
  deportes: [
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
  ],
  origen: "https://www.streameast24.st/home2",
  idiomaDefault: "EN",
  buildSearchHurl(_, evento) {
    const path = evento?.deporte ? SPORT_PATHS[evento.deporte] : "";
    return path
      ? `https://www.streameast24.st${path}`
      : "https://www.streameast24.st/home2";
  },
  async buscar(evento, options = {}) {
    const sportUrl = this.buildSearchHurl("", evento);
    return resolverFuente(evento, this, [
      sportUrl,
      this.origen,
      "https://streamingfree.tv/",
      "https://gostreameast.one/",
      "https://streameastcoast.com/",
    ], options);
  },
};

export default provider;
