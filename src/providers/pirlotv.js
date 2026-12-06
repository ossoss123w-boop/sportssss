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
  async buscar(evento) {
    return resolverFuente(evento, this, [
      "https://pirlo.store/",
      "https://pelotalibretv.nl/",
      "https://pirlo.store/en-vivo/espn-1",
      "https://pirlo.store/en-vivo/fox-sports-1",
      "https://pelotalibretv.nl/en-vivo/tudn-mx",
    ]);
  },
};

export default provider;
