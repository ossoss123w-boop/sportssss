import { resolverFuente } from "./_extractor.js";

const provider = {
  id: "tarjetarojatv",
  nombre: "Tarjeta Roja TV",
  deportes: ["Futbol"],
  origen: "https://tarjetarojatv.xyz",
  idiomaDefault: "ES",
  buildSearchHurl() {
    return "https://tarjetarojatv.xyz/";
  },
  async buscar(evento) {
    return resolverFuente(evento, this, [this.origen]);
  },
};

export default provider;
