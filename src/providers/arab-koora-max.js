import { resolverFuente } from "./_extractor.js";

const provider = {
  id: "arab-koora-max",
  nombre: "Kora Plus & Yalla Arab HD (Árabe)",
  deportes: ["Futbol", "Baloncesto", "Tenis", "Motor", "MMA"],
  origen: "https://yalla-live.us",
  idiomaDefault: "AR",
  buildSearchHurl() {
    return "https://yalla-live.us/";
  },
  async buscar(evento, options = {}) {
    const mirrors = [
      "https://yalla-live.us/",
      "https://kora-online.tv/",
      "https://koora2live.com/",
      "https://yalla-shoot.io/",
      "https://yallashoot-new.com/",
      "https://koraplus.com/",
      "https://kora-star.com/",
    ].sort(() => Math.random() - 0.5);

    return resolverFuente(evento, this, mirrors.slice(0, 3), options);
  },
};

export default provider;
