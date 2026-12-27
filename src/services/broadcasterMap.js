/**
 * Mapeo inteligente Competición / Deporte -> Canales emisores reales (ES / AR / EN).
 * Permite que al elegir un idioma (por ejemplo Árabe o Español) en el icono de engranaje
 * del reproductor, se seleccionen los canales exactos donde se emite el partido, carrera o pelea.
 */

const COMPETITION_RULES = [
  {
    match: /(liga\s*acb|endesa|euroliga|euroleague|fiba|baloncesto|basketball|nba|wnba)/i,
    ES: [
      "tv-movistar-deportes-es",
      "tv-vamos-es",
      "tv-dazn-baloncesto-es",
      "tv-esport3-es",
      "tv-espn-1-es",
      "tv-espn-2-es",
    ],
    AR: [
      "tv-bein-hd9-ar",
      "tv-bein-hd8-ar",
      "tv-bein-hd7-ar",
      "tv-ssc-1-ar",
      "tv-arryadia-ma",
      "tv-alkass-2-ar",
    ],
    EN: [
      "tv-nba-tv-en",
      "tv-espn-us-en",
      "tv-tnt-sports-1-uk",
      "tv-sky-sports-arena-uk",
      "tv-bein-1-en",
    ],
  },
  {
    match: /(champions|ucl|europa\s*league|conference\s*league|supercopa\s*europa)/i,
    ES: [
      "tv-movistar-campeones-es",
      "tv-espn-1-es",
      "tv-espn-2-es",
      "tv-tnt-sports-es",
      "tv-fox-sports-1-es",
      "tv-dsports-plus-es",
    ],
    AR: [
      "tv-bein-hd1-ar",
      "tv-bein-hd2-ar",
      "tv-bein-hd3-ar",
      "tv-bein-hd4-ar",
      "tv-bein-max-ar",
      "tv-bein-xtra1-ar",
    ],
    EN: [
      "tv-tnt-sports-1-uk",
      "tv-tnt-sports-2-uk",
      "tv-golazo-en",
      "tv-bein-1-en",
      "tv-bein-2-en",
      "tv-espn-us-en",
    ],
  },
  {
    match: /(laliga|la\s*liga|copa\s*del\s*rey|hypermotion|supercopa\s*espa)/i,
    ES: [
      "tv-movistar-laliga-es",
      "tv-dazn-laliga-es",
      "tv-dazn-1-es",
      "tv-dsports-1-es",
      "tv-espn-deportes-es",
      "tv-laliga-hypermotion-es",
      "tv-gol-play-es",
    ],
    AR: [
      "tv-bein-hd1-ar",
      "tv-bein-hd3-ar",
      "tv-bein-hd2-ar",
      "tv-bein-max-ar",
      "tv-ssc-1-ar",
    ],
    EN: [
      "tv-premier-sports-uk",
      "tv-espn-us-en",
      "tv-bein-1-en",
      "tv-realmadrid-en",
    ],
  },
  {
    match: /(premier\s*league|fa\s*cup|carabao|efl|england)/i,
    ES: [
      "tv-dazn-1-es",
      "tv-dazn-2-es",
      "tv-espn-1-es",
      "tv-fox-sports-1-es",
      "tv-dsports-1-es",
    ],
    AR: [
      "tv-bein-hd1-ar",
      "tv-bein-hd2-ar",
      "tv-bein-xtra1-ar",
      "tv-bein-hd4-ar",
    ],
    EN: [
      "tv-sky-sports-pl-uk",
      "tv-sky-sports-main-uk",
      "tv-tnt-sports-1-uk",
      "tv-espn-us-en",
      "tv-talksport-en",
    ],
  },
  {
    match: /(botola|maroc|morocco|caf|wydad|raja|berkane|fath|far)/i,
    ES: ["tv-bein-xtra-es", "tv-fifa-plus-es"],
    AR: [
      "tv-arryadia-ma",
      "tv-al-aoula-ma",
      "tv-al-maghribia-ma",
      "tv-bein-hd6-ar",
      "tv-bein-xtra2-ar",
    ],
    EN: ["tv-bein-xtra-en", "tv-bein-2-en"],
  },
  {
    match: /(saudi|roshn|hilal|nassr|ittihad|ahli|asian\s*champions|afc)/i,
    ES: ["tv-fox-deportes-es", "tv-bein-espanol-es"],
    AR: [
      "tv-ssc-1-ar",
      "tv-ssc-2-ar",
      "tv-ssc-extra1-ar",
      "tv-alkass-1-ar",
      "tv-alkass-2-ar",
    ],
    EN: ["tv-bein-1-en", "tv-fox-sports-1-es", "tv-espn-ocho-en"],
  },
  {
    match: /(serie\s*a|bundesliga|ligue\s*1|eredivisie|liga\s*portugal|libertadores|sudamericana|argentin|brasil|brasileir|mls)/i,
    ES: [
      "tv-dazn-2-es",
      "tv-movistar-campeones-es",
      "tv-espn-1-es",
      "tv-espn-2-es",
      "tv-tyc-sports-es",
      "tv-dsports-2-es",
    ],
    AR: [
      "tv-adsports-1-ar",
      "tv-adsports-2-ar",
      "tv-bein-hd4-ar",
      "tv-bein-hd5-ar",
      "tv-ssc-1-ar",
      "tv-alkass-3-ar",
    ],
    EN: [
      "tv-golazo-en",
      "tv-tnt-sports-2-uk",
      "tv-espn-us-en",
      "tv-bein-2-en",
    ],
  },
  {
    match: /(f1|formula\s*1|fórmula\s*1|motogp|moto2|moto3|nascar|indycar|wrc|rally|motor)/i,
    ES: [
      "tv-dazn-f1-es",
      "tv-dazn-motogp-es",
      "tv-espn-1-es",
      "tv-redbull-es",
      "tv-fox-deportes-es",
    ],
    AR: [
      "tv-ssc-1-ar",
      "tv-bein-hd8-ar",
      "tv-oman-sports-ar",
      "tv-alkass-4-ar",
    ],
    EN: [
      "tv-sky-sports-f1-uk",
      "tv-tnt-sports-2-uk",
      "tv-espn-us-en",
    ],
  },
  {
    match: /(ufc|mma|bellator|pfl|boxeo|boxing|combate|glory|kickboxing|wrestling)/i,
    ES: [
      "tv-eurosport-1-es",
      "tv-eurosport-2-es",
      "tv-espn-premium-es",
      "tv-pluto-deportes-es",
    ],
    AR: [
      "tv-ssc-2-ar",
      "tv-adsports-1-ar",
      "tv-bein-xtra1-ar",
      "tv-ktv-sport-plus-ar",
    ],
    EN: [
      "tv-tnt-sports-1-uk",
      "tv-dazn-combat-en",
      "tv-pfl-mma-en",
      "tv-mmatv-en",
      "tv-fightbox-en",
      "tv-swerve-combat-en",
      "tv-glory-kickboxing-en",
    ],
  },
  {
    match: /(tenis|tennis|atp|wta|wimbledon|roland|us\s*open|australian\s*open)/i,
    ES: ["tv-movistar-deportes-es", "tv-teledeporte-es", "tv-eurosport-1-es"],
    AR: ["tv-bein-hd5-ar", "tv-bein-hd6-ar", "tv-bein-hd7-ar"],
    EN: ["tv-tennis-channel-en", "tv-sky-sports-arena-uk", "tv-espn-us-en"],
  },
  {
    match: /(nfl|super\s*bowl|american\s*football|rugby|six\s*nations)/i,
    ES: ["tv-movistar-deportes-es", "tv-vamos-es", "tv-fox-deportes-es", "tv-espn-2-es"],
    AR: ["tv-bein-hd8-ar", "tv-ssc-2-ar"],
    EN: ["tv-nfl-network-en", "tv-sky-sports-main-uk", "tv-espn-us-en", "tv-tnt-sports-2-uk"],
  },
  {
    match: /(ciclismo|cycling|tour\s*de|giro|vuelta|golf|pga|masters|cricket|ipl)/i,
    ES: ["tv-eurosport-1-es", "tv-teledeporte-es", "tv-esport3-es"],
    AR: ["tv-bein-hd7-ar", "tv-alkass-2-ar"],
    EN: ["tv-pga-tour-en", "tv-willow-cricket-en", "tv-sky-sports-arena-uk"],
  },
];

const SPORT_FALLBACK_IDS = {
  Futbol: {
    ES: ["tv-movistar-laliga-es", "tv-movistar-campeones-es", "tv-dazn-1-es", "tv-espn-1-es", "tv-bein-xtra-es"],
    AR: ["tv-bein-hd1-ar", "tv-bein-hd2-ar", "tv-bein-hd3-ar", "tv-ssc-1-ar", "tv-alkass-1-ar", "tv-arryadia-ma"],
    EN: ["tv-sky-sports-pl-uk", "tv-tnt-sports-1-uk", "tv-golazo-en", "tv-bein-1-en", "tv-bein-xtra-en"],
  },
  Baloncesto: {
    ES: ["tv-movistar-deportes-es", "tv-vamos-es", "tv-dazn-baloncesto-es", "tv-esport3-es"],
    AR: ["tv-bein-hd9-ar", "tv-bein-hd8-ar", "tv-ssc-1-ar", "tv-arryadia-ma"],
    EN: ["tv-nba-tv-en", "tv-espn-us-en", "tv-tnt-sports-1-uk", "tv-sky-sports-arena-uk"],
  },
  Motor: {
    ES: ["tv-dazn-f1-es", "tv-dazn-motogp-es", "tv-redbull-es"],
    AR: ["tv-ssc-1-ar", "tv-bein-hd8-ar", "tv-oman-sports-ar"],
    EN: ["tv-sky-sports-f1-uk", "tv-tnt-sports-2-uk"],
  },
  MMA: {
    ES: ["tv-eurosport-1-es", "tv-pluto-deportes-es", "tv-espn-premium-es"],
    AR: ["tv-ssc-2-ar", "tv-adsports-1-ar", "tv-bein-xtra1-ar"],
    EN: ["tv-dazn-combat-en", "tv-pfl-mma-en", "tv-mmatv-en", "tv-fightbox-en", "tv-tnt-sports-1-uk"],
  },
  Tenis: {
    ES: ["tv-movistar-deportes-es", "tv-teledeporte-es", "tv-eurosport-1-es"],
    AR: ["tv-bein-hd5-ar", "tv-bein-hd6-ar"],
    EN: ["tv-tennis-channel-en", "tv-sky-sports-arena-uk"],
  },
  NFL: {
    ES: ["tv-movistar-deportes-es", "tv-fox-deportes-es"],
    AR: ["tv-bein-hd8-ar"],
    EN: ["tv-nfl-network-en", "tv-sky-sports-main-uk"],
  },
  Cricket: {
    ES: ["tv-espn-2-es"],
    AR: ["tv-alkass-2-ar"],
    EN: ["tv-willow-cricket-en", "tv-sky-sports-main-uk"],
  },
  Rugby: {
    ES: ["tv-movistar-deportes-es", "tv-teledeporte-es"],
    AR: ["tv-bein-hd7-ar"],
    EN: ["tv-tnt-sports-1-uk", "tv-sky-sports-arena-uk"],
  },
  Ciclismo: {
    ES: ["tv-eurosport-1-es", "tv-teledeporte-es", "tv-esport3-es"],
    AR: ["tv-bein-hd8-ar"],
    EN: ["tv-eurosport-1-es"],
  },
  Golf: {
    ES: ["tv-movistar-deportes-es"],
    AR: ["tv-bein-hd9-ar"],
    EN: ["tv-pga-tour-en", "tv-sky-sports-arena-uk"],
  },
};

export function getMappedChannelIdsForEvent(evento, targetLang = "ALL") {
  const haystack = `${evento?.liga || ""} ${evento?.deporte || ""} ${evento?.local || ""} ${evento?.visitante || ""}`;
  const sport = evento?.deporte || "Futbol";
  const sportDefaults = SPORT_FALLBACK_IDS[sport] || SPORT_FALLBACK_IDS.Futbol;

  let matched = null;
  for (const rule of COMPETITION_RULES) {
    if (rule.match.test(haystack)) {
      matched = rule;
      break;
    }
  }

  const pickLang = (lang) => {
    const primary = matched?.[lang] || [];
    const fallback = sportDefaults?.[lang] || [];
    return [...new Set([...primary, ...fallback])];
  };

  if (targetLang === "ES" || targetLang === "AR" || targetLang === "EN") {
    return { [targetLang]: pickLang(targetLang) };
  }

  return {
    ES: pickLang("ES"),
    AR: pickLang("AR"),
    EN: pickLang("EN"),
  };
}

export function getMappedChannelsForEvent(evento, allChannels = [], targetLang = "ALL", limitPerLang = 3) {
  const byId = new Map(allChannels.map((c) => [c.id, c]));
  const mapIds = getMappedChannelIdsForEvent(evento, targetLang);
  const out = [];

  for (const [lang, ids] of Object.entries(mapIds)) {
    let added = 0;
    for (const id of ids) {
      const ch = byId.get(id);
      if (ch) {
        out.push({ ...ch, mappedLang: lang });
        added += 1;
        if (added >= limitPerLang) break;
      }
    }
  }
  return out;
}
