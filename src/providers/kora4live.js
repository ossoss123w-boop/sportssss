import { resolverFuente } from "./_extractor.js";

const provider = {
  id: "kora4live",
  nombre: "Kora4Live HD (Árabe)",
  deportes: ["Futbol"],
  origen: "https://kora4live.com",
  idiomaDefault: "AR",
  buildSearchHurl(q) {
    if (!q) return "https://kora4live.com/today-matches/";
    return `https://kora4live.com/?s=${encodeURIComponent(q)}`;
  },
  async buscar(evento, options = {}) {
    const q = [evento.local, evento.visitante].filter(Boolean).join(" ");
    return resolverFuente(evento, this, [
      "https://kora4live.com/today-matches/",
      "https://kora-tv.tv/matches-today/",
      "https://koora365.com/",
      "https://korahd.net/",
      this.buildSearchHurl(q),
    ], options);
  },
};

export default provider;
