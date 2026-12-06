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
  async buscar(evento) {
    const q = [evento.local, evento.visitante].filter(Boolean).join(" ");
    return resolverFuente(evento, this, [
      "https://yallalive.st/today-matches/",
      "https://nkorat.net/matches-today/",
      "https://yalla3.club/matches-today/",
      this.buildSearchHurl(q),
    ]);
  },
};

export default provider;
