import { resolverFuente } from "./_extractor.js";

const provider = {
  id: "koora-live-tv",
  nombre: "Koora Live TV (Árabe)",
  deportes: ["Futbol", "Baloncesto", "Tenis"],
  origen: "https://shoot-yalla.com",
  idiomaDefault: "AR",
  buildSearchHurl(q) {
    if (!q) return "https://shoot-yalla.com/";
    return `https://shoot-yalla.com/?s=${encodeURIComponent(q)}`;
  },
  async buscar(evento, options = {}) {
    const q = [evento.local, evento.visitante].filter(Boolean).join(" ");
    return resolverFuente(
      evento,
      this,
      [
        "https://shoot-yalla.com/",
        "https://yalmaa.asia/",
        "https://koratn.net/",
        "https://koora.city/",
        this.buildSearchHurl(q),
      ],
      options
    );
  },
};

export default provider;
