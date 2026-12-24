import { resolverFuente } from "./_extractor.js";

const SPORT_PATHS = {
  Futbol: "/sport/football",
  Rugby: "/sport/rugby",
  Tenis: "/sport/tennis",
  Golf: "/sport/golf",
  NFL: "/sport/american-football",
  Baloncesto: "/sport/basketball",
  Motor: "/sport/motorsports",
  MMA: "/sport/mma",
};

const provider = {
  id: "vipleague",
  nombre: "VIPLeague",
  deportes: [
    "Futbol",
    "Baloncesto",
    "NFL",
    "Tenis",
    "Cricket",
    "Rugby",
    "Motor",
    "Ciclismo",
    "Golf",
    "MMA",
  ],
  origen: "https://liveleagues.st",
  idiomaDefault: "EN",
  buildSearchHurl(_, evento) {
    const path = evento?.deporte ? SPORT_PATHS[evento.deporte] : "";
    return path ? `https://liveleagues.st${path}` : "https://liveleagues.st/";
  },
  async buscar(evento, options = {}) {
    const sportUrl = this.buildSearchHurl("", evento);
    return resolverFuente(evento, this, [
      sportUrl,
      this.origen,
      "https://vipleague.li/",
    ], options);
  },
};

export default provider;
