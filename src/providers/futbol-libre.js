import { resolverFuente } from "./_extractor.js";

const provider = {
  id: "futbol-libre",
  nombre: "Fútbol Libre",
  deportes: ["Futbol", "Motor", "Baloncesto", "Tenis", "MMA"],
  origen: "https://futbollibrehoy.org",
  idiomaDefault: "ES",
  buildSearchHurl() {
    return "https://futbollibrehoy.org/";
  },
  async buscar(evento) {
    return resolverFuente(evento, this, [
      this.origen,
      "https://futbollibrehoy.org/en-vivo/espn-1",
      "https://futbollibrehoy.org/en-vivo/directv-sports",
      "https://futbollibrehoy.org/en-vivo/fox-sports-1",
      "https://futbollibretv.world/",
    ]);
  },
};

export default provider;
