import { resolverFuente } from "./_extractor.js";

const provider = {
  id: "pirlotv",
  nombre: "Pirlo TV HD (ES)",
  deportes: ["Futbol", "Motor", "Baloncesto", "Tenis"],
  origen: "https://pirlo.store",
  idiomaDefault: "ES",
  buildSearchHurl() {
    return "https://pirlo.store/";
  },
  async buscar(evento, options = {}) {
    return resolverFuente(evento, this, [
      "https://pirlo.store/",
      "https://tarjetaroja.info/",
      "https://pelotalibretv.nl/",
    ], options);
  },
};

export default provider;
