import { resolverFuente } from "./_extractor.js";

const provider = {
  id: "sportsurge",
  nombre: "Sportsurge",
  deportes: ["Futbol", "MMA", "Motor", "Baloncesto", "NFL", "Tenis", "Golf"],
  origen: "https://www.sportsurge.uno/sportsurge-v3/",
  idiomaDefault: "EN",
  buildSearchHurl() {
    return "https://www.sportsurge.uno/sportsurge-v3/";
  },
  async buscar(evento, options = {}) {
    return resolverFuente(evento, this, [this.origen], options);
  },
};

export default provider;
