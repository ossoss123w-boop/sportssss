import { resolverFuente } from "./_extractor.js";

const SPORT_PATHS = {
  Futbol: "/football-sports-stream",
  Rugby: "/rugby-sports-stream",
  Tenis: "/tennis-sports-stream",
  Golf: "/golf-sports-stream",
  NFL: "/american-football-sports-stream",
  Baloncesto: "/basketball-sports-stream",
  Motor: "/formula-1-sports-stream",
  MMA: "/mma-sports-stream",
  Cricket: "/cricket-sports-stream",
  Ciclismo: "/cycling-sports-stream",
};

const provider = {
  id: "vipleague",
  nombre: "VIPLeague",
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
  origen: "https://liveleagues.st",
  idiomaDefault: "EN",
  buildSearchHurl(_, evento) {
    const path = evento?.deporte ? SPORT_PATHS[evento.deporte] : "";
    return path ? `https://liveleagues.st${path}` : "https://liveleagues.st/football-sports-stream";
  },
  async buscar(evento, options = {}) {
    const sportUrl = this.buildSearchHurl("", evento);
    const urls =
      evento?.deporte === "MMA"
        ? [
            sportUrl,
            "https://liveleagues.st/boxing-sports-stream",
            "https://liveleagues.st/fighting-sports-stream",
          ]
        : [sportUrl, this.origen, "https://vipleague.li/"];
    return resolverFuente(evento, this, urls, options);
  },
};

export default provider;
