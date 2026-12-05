import { resolverFuente } from "./_extractor.js";

const provider = {
  id: "pirlotv",
  nombre: "Pirlo TV",
  deportes: ["Futbol"],
  origen: "https://pirlotv.com.im",
  idiomaDefault: "ES",
  buildSearchHurl() {
    return "https://pirlotv.com.im/";
  },
  async buscar(evento) {
    return resolverFuente(evento, this, [
      this.origen,
      "https://pirlotv.com.im/deportes",
    ]);
  },
};

export default provider;
