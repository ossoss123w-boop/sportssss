import { resolverFuente } from "./_extractor.js";

const provider = {
  id: "rojadirecta",
  nombre: "Roja Directa HD (ES)",
  deportes: ["Futbol", "Baloncesto", "Tenis", "Motor"],
  origen: "https://rojadirectatv.icu",
  idiomaDefault: "ES",
  buildSearchHurl() {
    return "https://rojadirectatv.icu/";
  },
  async buscar(evento, options = {}) {
    return resolverFuente(evento, this, [
      "https://rojadirectame.com/",
      "https://rojadirectavivo.com/",
      "https://rojadirectatv.icu/",
      "https://tvrojadirecta.me/",
    ], options);
  },
};

export default provider;
