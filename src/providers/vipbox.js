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
  origen: "https://vipbox.lc",
  idiomaDefault: "EN",
  buildSearchHurl(_, evento) {
    const path = evento?.deporte ? SPORT_PATHS[evento.deporte] : "";
    return path ? `https://vipbox.lc${path}` : "https://vipbox.lc/schedule/livenow";
  },
  async buscar(evento, options = {}) {
    const sportUrl = this.buildSearchHurl("", evento);
    return resolverFuente(evento, this, [
      sportUrl,
      "https://vipbox.lc/schedule/livenow",
      "https://vipbox.live/live",
      this.origen,
    ], options);
  },
};

export default provider;
