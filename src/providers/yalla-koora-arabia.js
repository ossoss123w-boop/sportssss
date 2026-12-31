import { resolverFuente } from "./_extractor.js";

const provider = {
  id: "yalla-koora-arabia",
  nombre: "Yalla Khaleej & Kooora (Árabe)",
  deportes: ["Futbol", "Baloncesto"],
  origen: "https://yallakhaleej.online",
  idiomaDefault: "AR",
  buildSearchHurl(q) {
    if (!q) return "https://yallakhaleej.online/";
    return `https://yallakhaleej.online/?s=${encodeURIComponent(q)}`;
  },
  async buscar(evento, options = {}) {
    const q = [evento.local, evento.visitante].filter(Boolean).join(" ");
    return resolverFuente(
      evento,
      this,
      [
        "https://yallakhaleej.online/",
        "https://as-kooora.com/",
        "https://koratn.net/",
        "https://yalmaa.asia/",
        "https://29.pinkshooters.com/",
        "https://yalla4.website/matches-today/",
        this.buildSearchHurl(q),
      ],
      options
    );
  },
};

export default provider;
