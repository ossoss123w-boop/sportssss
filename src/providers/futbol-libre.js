import { resolverFuente } from "./_extractor.js";

const provider = {
  id: "futbol-libre",
  nombre: "Fútbol Libre",
  deportes: ["Futbol"],
  origen: "https://futbollibrehoy.org",
  idiomaDefault: "ES",
  buildSearchHurl() {
    return "https://futbollibrehoy.org/";
  },
  async buscar(evento) {
    return resolverFuente(evento, this, [
      this.origen,
      "https://futbollibretv.world/",
    ]);
  },
};

export default provider;
