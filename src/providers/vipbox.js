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
  origen: "https://vipbox.live",
  idiomaDefault: "EN",
  buildSearchHurl(_, evento) {
    const path = evento?.deporte ? SPORT_PATHS[evento.deporte] : "";
    return path ? `https://vipbox.live${path}` : "https://vipbox.live/live";
  },
  async buscar(evento) {
    const sportUrl = this.buildSearchHurl("", evento);
    return resolverFuente(evento, this, [
      sportUrl,
      "https://vipbox.live/live",
      this.origen,
    ]);
  },
};

export default provider;
