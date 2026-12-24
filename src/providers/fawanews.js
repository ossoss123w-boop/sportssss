import { resolverFuente } from "./_extractor.js";

const provider = {
  id: "fawanews",
  nombre: "FawaNews",
  deportes: [
    "Futbol",
    "Motor",
    "Baloncesto",
    "NFL",
    "MMA",
    "Tenis",
    "Rugby",
    "Cricket",
    "Golf",
  ],
  origen: "https://www.fawanews.sc",
  idiomaDefault: "EN",
  buildSearchHurl() {
    return "https://www.fawanews.sc/";
  },
  async buscar(evento, options = {}) {
    return resolverFuente(evento, this, [this.origen], options);
  },
};

export default provider;
