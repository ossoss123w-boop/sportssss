import { resolverFuente } from "./_extractor.js";

const provider = {
  id: "yalla-shoot",
  nombre: "Yalla Shoot (Árabe)",
  deportes: ["Futbol", "Baloncesto", "Tenis"],
  origen: "https://yalla-shoot.direct",
  idiomaDefault: "AR",
  buildSearchHurl(q) {
    if (!q) return "https://yalla-shoot.direct/";
    return `https://yalla-shoot.direct/?s=${encodeURIComponent(q)}`;
  },
  async buscar(evento) {
    const q = [evento.local, evento.visitante].filter(Boolean).join(" ");
    return resolverFuente(evento, this, [
      this.origen,
      "https://yallashoot.store/matches-today/",
      "https://n.mkooraa.com/sport-hd1/",
      "https://n.mkooraa.com/sport-hd2/",
      this.buildSearchHurl(q),
      "https://yallashoot.today/",
    ]);
  },
};

export default provider;
