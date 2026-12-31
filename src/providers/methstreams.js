import { resolverFuente } from "./_extractor.js";

const provider = {
  id: "methstreams",
  nombre: "MethStreams",
  deportes: [
    "Futbol",
    "MMA",
    "Baloncesto",
    "NFL",
    "Tenis",
    "Cricket",
    "Rugby",
    "Ciclismo",
    "Golf",
  ],
  origen: "https://methstreamstv.cc",
  idiomaDefault: "EN",
  buildSearchHurl(q) {
    if (!q) return "https://methstreamstv.cc/";
    return `https://methstreamstv.cc/?s=${encodeURIComponent(q)}`;
  },
  async buscar(evento, options = {}) {
    const q = [evento.local, evento.visitante].filter(Boolean).join(" ");
    return resolverFuente(evento, this, [
      this.buildSearchHurl(q),
      this.origen,
      "https://methstreams.asia/",
      "https://methstreamstv.site/",
    ], options);
  },
};

export default provider;
