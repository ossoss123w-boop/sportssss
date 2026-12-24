import { resolverFuente } from "./_extractor.js";

const provider = {
  id: "koora-live-tv",
  nombre: "Koora Live TV (Árabe)",
  deportes: ["Futbol", "Baloncesto", "Tenis"],
  origen: "https://koora-live.tv",
  idiomaDefault: "AR",
  buildSearchHurl(q) {
    if (!q) return "https://koora-live.tv/";
    return `https://koora-live.tv/?s=${encodeURIComponent(q)}`;
  },
  async buscar(evento, options = {}) {
    const q = [evento.local, evento.visitante].filter(Boolean).join(" ");
    return resolverFuente(
      evento,
      this,
      [
        "https://koora-live.tv/",
        "https://shoot-yalla.com/",
        "https://koora.city/",
        this.buildSearchHurl(q),
      ],
      options
    );
  },
};

export default provider;
