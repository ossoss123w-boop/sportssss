import { resolverFuente } from "./_extractor.js";

const provider = {
  id: "futbolenvivo",
  nombre: "Fútbol En Vivo HD (ES)",
  deportes: ["Futbol", "Baloncesto", "Motor", "Tenis", "MMA", "Ciclismo"],
  origen: "https://futbollibreaqui.org",
  idiomaDefault: "ES",
  buildSearchHurl() {
    return "https://futbollibreaqui.org/";
  },
  async buscar(evento, options = {}) {
    return resolverFuente(
      evento,
      this,
      [
        "https://futbollibreaqui.org/",
        "https://tarjetaroja.info/",
        "https://tvrojadirecta.me/",
        "https://futbollibrehd.org/",
      ],
      options
    );
  },
};

export default provider;
