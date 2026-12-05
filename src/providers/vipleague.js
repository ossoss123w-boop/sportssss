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
  origen: "https://vipleague.li",
  idiomaDefault: "EN",
  buildSearchHurl(_, evento) {
    const path = evento?.deporte ? SPORT_PATHS[evento.deporte] : "";
    return path ? `https://vipleague.li${path}` : "https://vipleague.li/";
  },
  async buscar(evento) {
    const sportUrl = this.buildSearchHurl("", evento);
    return resolverFuente(evento, this, [sportUrl, this.origen]);
  },
};

export default provider;
