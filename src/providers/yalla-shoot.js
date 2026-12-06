import { resolverFuente } from "./_extractor.js";

const provider = {
  id: "yalla-shoot",
  nombre: "Yalla Shoot HD (Árabe)",
  deportes: ["Futbol", "Baloncesto", "Tenis"],
  origen: "https://yalla-shoot.trade",
  idiomaDefault: "AR",
  buildSearchHurl(q) {
    if (!q) return "https://yalla-shoot.trade/matches-today/";
    return `https://yalla-shoot.trade/?s=${encodeURIComponent(q)}`;
  },
  async buscar(evento) {
    const q = [evento.local, evento.visitante].filter(Boolean).join(" ");
    return resolverFuente(evento, this, [
      "https://yalla-shoot.trade/matches-today/",
      "https://yallashoot.store/matches-today/",
      "https://n.mkooraa.com/sport-hd1/",
      "https://n.mkooraa.com/sport-hd2/",
      "https://n.mkooraa.com/sport-hd3/",
      "https://27.pinkshooters.com/bein-sports-hd-1",
      "https://27.pinkshooters.com/bein-sports-hd-2",
      this.buildSearchHurl(q),
    ]);
  },
};

export default provider;
