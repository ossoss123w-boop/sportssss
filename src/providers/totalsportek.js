import { resolverFuente } from "./_extractor.js";

const provider = {
  id: "totalsportek",
  nombre: "TotalSportek",
  deportes: ["Futbol", "MMA", "Motor", "Baloncesto", "NFL", "Cricket", "Rugby"],
  origen: "https://totallsportek.com",
  idiomaDefault: "EN",
  buildSearchHurl() {
    return "https://totallsportek.com/";
  },
  async buscar(evento, options = {}) {
    return resolverFuente(evento, this, [
      this.origen,
      "https://total-sportek.cfd/",
      "https://totalsportekplus.me/",
    ], options);
  },
};

export default provider;
