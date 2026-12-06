import { resolverFuente } from "./_extractor.js";

const provider = {
  id: "bein-match",
  nombre: "Bein Match HD (Árabe)",
  deportes: ["Futbol"],
  origen: "https://hdbeinmatch.com",
  idiomaDefault: "AR",
  buildSearchHurl() {
    return "https://hdbeinmatch.com/";
  },
  async buscar(evento) {
    return resolverFuente(evento, this, [
      "https://hdbeinmatch.com/",
      "https://beiinmatch.club/",
    ]);
  },
};

export default provider;
