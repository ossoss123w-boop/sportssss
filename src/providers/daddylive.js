import { resolverFuente } from "./_extractor.js";

const provider = {
  id: "daddylive",
  nombre: "DaddyLive HD",
  deportes: [
    "Futbol",
    "MMA",
    "Motor",
    "Baloncesto",
    "NFL",
    "Tenis",
    "Cricket",
    "Rugby",
    "Ciclismo",
    "Golf",
  ],
  origen: "https://daddylive.app",
  idiomaDefault: "EN",
  buildSearchHurl() {
    return "https://daddylive.app/channel";
  },
  async buscar(evento) {
    return resolverFuente(evento, this, [
      "https://daddylive.app/",
      "https://daddylive.app/channel",
      "https://daddylive.li/",
    ]);
  },
};

export default provider;
