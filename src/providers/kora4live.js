import { resolverFuente } from "./_extractor.js";

const provider = {
  id: "kora4live",
  nombre: "Kora4Live (Árabe)",
  deportes: ["Futbol"],
  origen: "https://www.kora4live.com",
  idiomaDefault: "AR",
  buildSearchHurl(q) {
    if (!q) return "https://www.kora4live.com/";
    return `https://www.kora4live.com/?s=${encodeURIComponent(q)}`;
  },
  async buscar(evento) {
    const q = [evento.local, evento.visitante].filter(Boolean).join(" ");
    return resolverFuente(evento, this, [
      this.origen,
      this.buildSearchHurl(q),
      "https://kooraliv.co/",
    ]);
  },
};

export default provider;
