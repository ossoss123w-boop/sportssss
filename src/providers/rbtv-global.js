import { resolverFuente } from "./_extractor.js";

const provider = {
  id: "rbtv-global",
  nombre: "RBTV & FootyBite Global (ES/EN)",
  deportes: [
    "Futbol",
    "MMA",
    "Motor",
    "Baloncesto",
    "NFL",
    "Tenis",
    "Cricket",
    "Rugby",
    "Ciclismo",
    "Golf",
  ],
  origen: "https://rbtv77.com",
  idiomaDefault: "EN",
  buildSearchHurl() {
    return "https://rbtv77.com/";
  },
  async buscar(evento, options = {}) {
    const mirrors = [
      "https://rbtv77.com/",
      "https://rbtvplus.com/",
      "https://footybite.to/",
      "https://totalsportek.to/",
      "https://totalsportek.pro/",
      "https://streamfree.to/",
    ].sort(() => Math.random() - 0.5);

    return resolverFuente(evento, this, mirrors.slice(0, 3), options);
  },
};

export default provider;
