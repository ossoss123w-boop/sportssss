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
      "https://1.shootinggames1.com/albaplayer/bein-sports-hd-1/?serv=2",
      "https://1.shootinggames1.com/albaplayer/bein-sports-hd-2/?serv=3",
    ]);
  },
};

export default provider;
