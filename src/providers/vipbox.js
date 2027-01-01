import { resolverFuente } from "./_extractor.js";

const SPORT_PATHS = {
  Futbol: "/sports/football",
  Baloncesto: "/sports/basketball",
  NFL: "/sports/american-football",
  MMA: "/sports/boxing",
  Tenis: "/sports/tennis",
  Golf: "/sports/golf",
  Motor: "/sports/motorsports",
  Rugby: "/sports/rugby",
  Cricket: "/sports/cricket",
  Ciclismo: "/sports/cycling",
};

const provider = {
  id: "vipbox",
  nombre: "VIPBox",
  deportes: [
    "Futbol",
    "Baloncesto",
    "NFL",
    "Tenis",
    "Cricket",
    "Rugby",
    "Motor",
    "Ciclismo",
    "Golf",
    "MMA",
  ],
  origen: "https://vipbox.gd",
  idiomaDefault: "EN",
  buildSearchHurl(_, evento) {
    const path = evento?.deporte ? SPORT_PATHS[evento.deporte] : "";
    return path ? `https://vipbox.gd${path}` : "https://vipbox.gd/schedule/livenow";
  },
  async buscar(evento, options = {}) {
    const sportUrl = this.buildSearchHurl("", evento);
    const urls =
      evento?.deporte === "MMA"
        ? [
            "https://vipbox.gd/sports/fighting",
            "https://vipbox.gd/sports/boxing",
            "https://vipbox.gd/schedule/livenow",
          ]
        : [
            sportUrl,
            "https://vipbox.gd/schedule/livenow",
            "https://vipbox.live/live",
          ];
    return resolverFuente(evento, this, urls, options);
  },
};

export default provider;
