import { resolverFuente } from "./_extractor.js";

const provider = {
  id: "rojadirecta",
  nombre: "Roja Directa",
  deportes: ["Futbol"],
  origen: "https://rojadirectalive.me",
  idiomaDefault: "ES",
  buildSearchHurl() {
    return "https://rojadirectalive.me/";
  },
  async buscar(evento) {
    return resolverFuente(evento, this, [this.origen]);
  },
};

export default provider;
