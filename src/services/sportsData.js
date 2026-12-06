const ESPN_ENDPOINTS = [
  { deporte: "Futbol", liga: "LaLiga", url: "https://site.api.espn.com/apis/site/v2/sports/soccer/esp.1/scoreboard" },
  { deporte: "Futbol", liga: "Copa del Rey", url: "https://site.api.espn.com/apis/site/v2/sports/soccer/esp.copa_del_rey/scoreboard" },
  { deporte: "Futbol", liga: "UEFA Champions League", url: "https://site.api.espn.com/apis/site/v2/sports/soccer/uefa.champions/scoreboard" },
  { deporte: "Futbol", liga: "Premier League", url: "https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard" },
  { deporte: "Futbol", liga: "Serie A", url: "https://site.api.espn.com/apis/site/v2/sports/soccer/ita.1/scoreboard" },
  { deporte: "Futbol", liga: "Bundesliga", url: "https://site.api.espn.com/apis/site/v2/sports/soccer/ger.1/scoreboard" },
  { deporte: "Futbol", liga: "Ligue 1", url: "https://site.api.espn.com/apis/site/v2/sports/soccer/fra.1/scoreboard" },
  { deporte: "Futbol", liga: "CAF Champions League", url: "https://site.api.espn.com/apis/site/v2/sports/soccer/caf.champions/scoreboard" },
  { deporte: "Futbol", liga: "Saudi Pro League", url: "https://site.api.espn.com/apis/site/v2/sports/soccer/ksa.1/scoreboard" },
  { deporte: "MMA", liga: "UFC", url: "https://site.api.espn.com/apis/site/v2/sports/mma/ufc/scoreboard" },
  { deporte: "Motor", liga: "Formula 1", url: "https://site.api.espn.com/apis/site/v2/sports/racing/f1/scoreboard" },
  { deporte: "Motor", liga: "NASCAR Cup", url: "https://site.api.espn.com/apis/site/v2/sports/racing/nascar-premier/scoreboard" },
  { deporte: "Motor", liga: "IndyCar", url: "https://site.api.espn.com/apis/site/v2/sports/racing/irl/scoreboard" },
  { deporte: "Baloncesto", liga: "NBA", url: "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard" },
  { deporte: "Baloncesto", liga: "WNBA", url: "https://site.api.espn.com/apis/site/v2/sports/basketball/wnba/scoreboard" },
  { deporte: "NFL", liga: "NFL", url: "https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard" },
  { deporte: "Tenis", liga: "ATP Tour", url: "https://site.api.espn.com/apis/site/v2/sports/tennis/atp/scoreboard" },
  { deporte: "Tenis", liga: "WTA Tour", url: "https://site.api.espn.com/apis/site/v2/sports/tennis/wta/scoreboard" },
  { deporte: "Cricket", liga: "Cricket Internacional", url: "https://site.api.espn.com/apis/site/v2/sports/cricket/8676/scoreboard" },
  { deporte: "Rugby", liga: "Rugby Union", url: "https://site.api.espn.com/apis/site/v2/sports/rugby/289234/scoreboard" },
  { deporte: "Golf", liga: "PGA Tour", url: "https://site.api.espn.com/apis/site/v2/sports/golf/pga/scoreboard" },
];

const THESPORTSDB_ENDPOINTS = [
  { deporte: "Futbol", liga: "Botola Pro (Marruecos)", url: "https://www.thesportsdb.com/api/v1/json/123/eventsnextleague.php?id=4520" },
  { deporte: "Futbol", liga: "Botola Pro (Marruecos)", url: "https://www.thesportsdb.com/api/v1/json/123/eventspastleague.php?id=4520" },
  { deporte: "Futbol", liga: "Botola 2 (Marruecos)", url: "https://www.thesportsdb.com/api/v1/json/123/eventsnextleague.php?id=4657" },
  { deporte: "Baloncesto", liga: "Liga ACB (España)", url: "https://www.thesportsdb.com/api/v1/json/123/eventsnextleague.php?id=4408" },
  { deporte: "Motor", liga: "MotoGP", url: "https://www.thesportsdb.com/api/v1/json/123/eventsnextleague.php?id=4407" },
  { deporte: "Ciclismo", liga: "UCI World Tour", url: "https://www.thesportsdb.com/api/v1/json/123/eventsnextleague.php?id=4464" },
  { deporte: "Ciclismo", liga: "UCI World Tour", url: "https://www.thesportsdb.com/api/v1/json/123/eventspastleague.php?id=4464" },
  { deporte: "Cricket", liga: "ICC Cricket", url: "https://www.thesportsdb.com/api/v1/json/123/eventsnextleague.php?id=4460" },
  { deporte: "Rugby", liga: "Six Nations", url: "https://www.thesportsdb.com/api/v1/json/123/eventsnextleague.php?id=4414" },
];

function inferirEstado(inicioUtc, espnState) {
  if (espnState === "in") return "EN DIRECTO";
  if (espnState === "post") return "FINALIZADO";
  const ts = Date.parse(inicioUtc);
  if (!Number.isNaN(ts)) {
    const diffMin = (Date.now() - ts) / 60000;
    if (diffMin >= -5 && diffMin <= 180) return "EN DIRECTO";
  }
  return "PRÓXIMAMENTE";
}

function normalizeHexColor(hex) {
  if (!hex || typeof hex !== "string") return "";
  const clean = hex.replace(/^#/, "").trim();
  return /^[0-9a-fA-F]{6}$/.test(clean) ? `#${clean}` : "";
}

function getAthleteHeadshot(competitor, deporte) {
  const direct = competitor?.athlete?.headshot?.href || competitor?.athlete?.headshot;
  if (typeof direct === "string" && direct.startsWith("http")) return direct;
  const id = competitor?.id || competitor?.athlete?.id;
  if (!id) return "";
  if (deporte === "MMA") {
    return `https://a.espncdn.com/i/headshots/mma/players/full/${id}.png`;
  }
  if (deporte === "Golf") {
    return `https://a.espncdn.com/i/headshots/golf/players/full/${id}.png`;
  }
  return "";
}

function normalizarEspn(json, meta) {
  const events = Array.isArray(json?.events) ? json.events : [];
  const leagueLogo = json?.leagues?.[0]?.logos?.[0]?.href || "";
  const salida = [];

  for (const ev of events) {
    const comps = Array.isArray(ev.competitions) ? ev.competitions : [];
    const comp = meta.deporte === "MMA" && comps.length > 1 ? comps[comps.length - 1] : comps[0];
    const competitors = comp?.competitors || [];
    const home = competitors.find((c) => c.homeAway === "home") || competitors[0];
    const away = competitors.find((c) => c.homeAway === "away") || competitors[1];

    const local =
      home?.team?.shortDisplayName ||
      home?.team?.displayName ||
      home?.athlete?.displayName ||
      ev.shortName ||
      ev.name ||
      "Evento";
    const visitante =
      away?.team?.shortDisplayName ||
      away?.team?.displayName ||
      away?.athlete?.displayName ||
      "";

    const inicioUtc = ev.date || new Date().toISOString();
    const state = ev.status?.type?.state || comp?.status?.type?.state;
    const estado = inferirEstado(inicioUtc, state);

    if (estado === "FINALIZADO") continue;

    salida.push({
      id: `espn-${meta.deporte}-${ev.id}`,
      deporte: meta.deporte,
      liga: meta.liga,
      local,
      visitante,
      inicio_utc: new Date(inicioUtc).toISOString(),
      estado,
      fuentes: [],
      logoLocal: home?.team?.logo || home?.athlete?.flag?.href || "",
      logoVisitante: away?.team?.logo || away?.athlete?.flag?.href || "",
      fotoLocal: getAthleteHeadshot(home, meta.deporte),
      fotoVisitante: getAthleteHeadshot(away, meta.deporte),
      colorLocal: normalizeHexColor(home?.team?.color),
      colorVisitante: normalizeHexColor(away?.team?.color),
      logoLiga: leagueLogo,
      portada: "",
    });
  }

  return salida;
}

function normalizarTheSportsDb(json, meta) {
  const events = Array.isArray(json?.events) ? json.events : [];
  return events.map((ev) => {
    const isoDate = ev.strTimestamp
      ? `${ev.strTimestamp.replace(" ", "T")}Z`
      : ev.dateEvent
      ? `${ev.dateEvent}T${ev.strTime || "12:00:00"}Z`
      : new Date().toISOString();

    const parsed = Date.parse(isoDate);
    const inicioUtc = Number.isNaN(parsed) ? new Date().toISOString() : new Date(parsed).toISOString();

    return {
      id: `tsdb-${ev.idEvent}`,
      deporte: meta.deporte,
      liga: meta.liga || ev.strLeague,
      local: ev.strHomeTeam || ev.strEvent || "Etapa / Carrera",
      visitante: ev.strAwayTeam || "",
      inicio_utc: inicioUtc,
      estado: inferirEstado(inicioUtc, null),
      fuentes: [],
      logoLocal: ev.strHomeTeamBadge || "",
      logoVisitante: ev.strAwayTeamBadge || "",
      fotoLocal: "",
      fotoVisitante: "",
      colorLocal: "",
      colorVisitante: "",
      logoLiga: ev.strLeagueBadge || "",
      portada: ev.strThumb || ev.strBanner || ev.strPoster || "",
    };
  });
}

export async function cargarEventosDeportivos() {
  const tareas = [
    ...ESPN_ENDPOINTS.map(async (ep) => {
      const res = await fetch(ep.url);
      if (!res.ok) return [];
      return normalizarEspn(await res.json(), ep);
    }),
    ...THESPORTSDB_ENDPOINTS.map(async (ep) => {
      const res = await fetch(ep.url);
      if (!res.ok) return [];
      return normalizarTheSportsDb(await res.json(), ep);
    }),
  ];

  const resultados = await Promise.allSettled(tareas);
  const todos = [];
  const vistos = new Set();

  for (const r of resultados) {
    if (r.status !== "fulfilled") continue;
    for (const ev of r.value) {
      const clave = `${ev.deporte}-${ev.local}-${ev.visitante}-${ev.inicio_utc.slice(0, 10)}`;
      if (!vistos.has(clave)) {
        vistos.add(clave);
        todos.push(ev);
      }
    }
  }

  todos.sort((a, b) => {
    if (a.estado === "EN DIRECTO" && b.estado !== "EN DIRECTO") return -1;
    if (b.estado === "EN DIRECTO" && a.estado !== "EN DIRECTO") return 1;
    return Date.parse(a.inicio_utc) - Date.parse(b.inicio_utc);
  });

  return todos;
}
