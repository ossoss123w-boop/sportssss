import { resolverFuente } from "./_extractor.js";

const provider = {
  id: "tiz-cycling",
  nombre: "Tiz Cycling",
  deportes: ["Ciclismo"],
  origen: "https://tiz-cycling.tv",
  idiomaDefault: "EN",
  buildSearchHurl(q) {
    if (!q) return "https://tiz-cycling.tv/";
    return `https://tiz-cycling.tv/?s=${encodeURIComponent(q)}`;
  },
  async buscar(evento, options = {}) {
    const q = [evento.local, evento.visitante].filter(Boolean).join(" ");
    return resolverFuente(evento, this, [
      this.buildSearchHurl(q),
      this.origen,
    ], options);
  },
};

export default provider;
