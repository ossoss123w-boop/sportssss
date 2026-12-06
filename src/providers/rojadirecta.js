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
  async buscar(evento) {
    return resolverFuente(evento, this, [
      "https://rojadirectatv.icu/",
      "https://futbollibrehoy.org/en-vivo/espn-2",
      "https://futbollibrehoy.org/en-vivo/fox-sports-1",
    ]);
  },
};

export default provider;
