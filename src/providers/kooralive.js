import { resolverFuente } from "./_extractor.js";

const provider = {
  id: "kooralive",
  nombre: "Koora Live HD (Árabe)",
  deportes: ["Futbol"],
  origen: "https://yallalive.st",
  idiomaDefault: "AR",
  buildSearchHurl(q) {
    if (!q) return "https://yallalive.st/today-matches/";
    return `https://yallalive.st/?s=${encodeURIComponent(q)}`;
  },
  async buscar(evento, options = {}) {
    const q = [evento.local, evento.visitante].filter(Boolean).join(" ");
    return resolverFuente(evento, this, [
      "https://yallalive.st/today-matches/",
      "https://koratn.net/",
      "https://yalmaa.asia/",
      "https://nkorat.net/matches-today/",
      "https://yalla3.club/matches-today/",
      "https://29.pinkshooters.com/",
      this.buildSearchHurl(q),
    ], options);
  },
};

export default provider;
