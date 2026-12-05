import { resolverFuente } from "./_extractor.js";

const provider = {
  id: "kooralive",
  nombre: "Koora Live (Árabe)",
  deportes: ["Futbol"],
  origen: "https://nkorat.net",
  idiomaDefault: "AR",
  buildSearchHurl(q) {
    if (!q) return "https://nkorat.net/matches-today/";
    return `https://nkorat.net/?s=${encodeURIComponent(q)}`;
  },
  async buscar(evento) {
    const q = [evento.local, evento.visitante].filter(Boolean).join(" ");
    return resolverFuente(evento, this, [
      "https://nkorat.net/matches-today/",
      this.buildSearchHurl(q),
      "https://kooraliv.co/",
    ]);
  },
};

export default provider;
