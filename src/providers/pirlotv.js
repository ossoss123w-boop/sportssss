import { resolverFuente } from "./_extractor.js";

const provider = {
  id: "pirlotv",
  nombre: "Pirlo TV",
  deportes: ["Futbol", "Motor", "Baloncesto", "Tenis"],
  origen: "https://pirlotv.com.im",
  idiomaDefault: "ES",
  buildSearchHurl() {
    return "https://pirlotv.com.im/";
  },
  async buscar(evento) {
    return resolverFuente(evento, this, [
      this.origen,
      "https://pirlotv.com.im/deportes",
      "https://pirlotv.com.im/en-vivo/espn-1",
    ]);
  },
};

export default provider;
