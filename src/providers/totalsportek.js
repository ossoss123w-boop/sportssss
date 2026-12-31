import { resolverFuente } from "./_extractor.js";

const provider = {
  id: "totalsportek",
  nombre: "TotalSportek",
  deportes: ["Futbol", "MMA", "Motor", "Baloncesto", "NFL", "Cricket", "Rugby"],
  origen: "https://totalsportekplus.me",
  idiomaDefault: "EN",
  buildSearchHurl() {
    return "https://totalsportekplus.me/";
  },
  async buscar(evento, options = {}) {
    return resolverFuente(evento, this, [
      this.origen,
      "https://totallsportek.com/",
      "https://total-sportek.cfd/",
    ], options);
  },
};

export default provider;
