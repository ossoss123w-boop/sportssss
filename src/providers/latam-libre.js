import { resolverFuente } from "./_extractor.js";

const provider = {
  id: "latam-libre",
  nombre: "TV Libre & LATAM HD (ES)",
  deportes: [
    "Futbol",
    "Baloncesto",
    "Motor",
    "Tenis",
    "MMA",
    "Ciclismo",
    "Rugby",
    "Golf",
  ],
  origen: "https://televisionlibre.net",
  idiomaDefault: "ES",
  buildSearchHurl() {
    return "https://televisionlibre.net/";
  },
  async buscar(evento, options = {}) {
    const mirrors = [
      "https://televisionlibre.net/",
      "https://tvlibre.online/",
      "https://librefutboltv.net/",
      "https://megadeportes.online/",
      "https://futbollibre.su/",
      "https://pelotalibretv.su/",
      "https://rojadirectaenvivo.club/",
      "https://tarjetarojatvenvivo.fr/",
    ].sort(() => Math.random() - 0.5);

    return resolverFuente(evento, this, mirrors.slice(0, 3), options);
  },
};

export default provider;
