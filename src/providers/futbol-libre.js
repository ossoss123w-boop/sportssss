import { resolverFuente } from "./_extractor.js";

const provider = {
  id: "futbol-libre",
  nombre: "Fútbol Libre HD (ES)",
  deportes: ["Futbol", "Motor", "Baloncesto", "Tenis", "MMA", "NFL"],
  origen: "https://futbollibrehoy.org",
  idiomaDefault: "ES",
  buildSearchHurl() {
    return "https://futbollibrehoy.org/";
  },
  async buscar(evento, options = {}) {
    return resolverFuente(evento, this, [
      "https://futbollibrehoy.org/",
      "https://futbollibretv.world/",
      "https://futbollibreaqui.org/",
    ], options);
  },
};

export default provider;
