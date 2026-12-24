import { resolverFuente } from "./_extractor.js";

const SPORT_PATHS = {
  Futbol: "/soccer",
  Tenis: "/tennis",
  Baloncesto: "/basketball",
  NFL: "/football",
  MMA: "/boxing",
  Motor: "/moto_gp",
  Cricket: "/others",
};

const provider = {
  id: "sportlemon",
  nombre: "SportLemon",
  deportes: ["Tenis", "Cricket", "Motor", "Futbol", "Baloncesto", "NFL", "MMA"],
  origen: "https://sportlemon.net",
  idiomaDefault: "EN",
  buildSearchHurl(_, evento) {
    const path = evento?.deporte ? SPORT_PATHS[evento.deporte] : "";
    return path ? `https://sportlemon.net${path}` : "https://sportlemon.net/";
  },
  async buscar(evento, options = {}) {
    const sportUrl = this.buildSearchHurl("", evento);
    return resolverFuente(evento, this, [sportUrl, this.origen], options);
  },
};

export default provider;
