import {
  buildHlsUrl,
  buildProxyUrl,
  extractCleanStreamsOnWorker,
  extractEmbedSourcesFromHtml,
  probeHlsSource,
} from "../providers/_extractor.js";
import { fetchWithTimeout, inspectProxyForbidden } from "../utils/network.js";

const BEIN_META = {
  id: "bein-arabia-247",
  nombre: "beIN Arabia Túnel",
  origen: "https://29.pinkshooters.com",
  idiomaDefault: "AR",
};

const BEIN_ARABIC_CHANNELS = [
  { num: 1, daddyId: "91", altSplayer: ["suuiiiii.publicvm.com", "san.publicvm.com", "xiteme3311.publicvm.com"] },
  { num: 2, daddyId: "92", altSplayer: ["suuiiiii.publicvm.com", "san.publicvm.com", "xiteme3311.publicvm.com"] },
  { num: 3, daddyId: "93", altSplayer: ["suuiiiii.publicvm.com", "san.publicvm.com", "xiteme3311.publicvm.com"] },
  { num: 4, daddyId: "94", altSplayer: ["suuiiiii.publicvm.com", "san.publicvm.com", "xiteme3311.publicvm.com"] },
  { num: 5, daddyId: "95", altSplayer: ["suuiiiii.publicvm.com", "san.publicvm.com", "xiteme3311.publicvm.com"] },
  { num: 6, daddyId: "96", altSplayer: ["suuiiiii.publicvm.com", "xiteme3311.publicvm.com", "san.publicvm.com"], livePathNum: 5 },
  { num: 7, daddyId: "97", altSplayer: ["suuiiiii.publicvm.com", "san.publicvm.com", "xiteme3311.publicvm.com"] },
  { num: 8, daddyId: "98", altSplayer: ["suuiiiii.publicvm.com", "san.publicvm.com", "xiteme3311.publicvm.com"] },
  { num: 9, daddyId: "99", altSplayer: ["suuiiiii.publicvm.com", "papsess.publicvm.com", "san.publicvm.com"], livePathNum: 1 },
].map(({ num, daddyId, altSplayer, livePathNum }) => ({
  id: `tv-bein-hd${num}-ar`,
  nombre: `beIN Sports HD ${num} (Árabe)`,
  idioma: "AR",
  categoria: "beIN Sports Arabia",
  calidad: "1080p",
  tipo: "bein-tunnel",
  num,
  slug: `bein-sports-hd-${num}`,
  daddyId,
  omxxUrl: `http://edge02.cdn.omxx.net/live/ar/qa/bein/bein_sport_${num}_fhd/index.m3u8`,
  omxxBackupUrl: `http://edge02.cdn.omxx.net/live/ar/qa/bein/bein_sport_${num}_hd/index.m3u8`,
  splayerFallbacks: altSplayer.map(
    (h) => `https://${h}/splayer/Live${livePathNum || num}.php`
  ),
}));

const BEIN_XTRA_ARABIC_CHANNELS = [
  {
    id: "tv-bein-xtra1-ar",
    nombre: "beIN SPORTS XTRA 1 (Árabe)",
    idioma: "AR",
    categoria: "beIN Sports Arabia",
    calidad: "1080p",
    tipo: "bein-tunnel",
    slug: "bein-sports-xtra-1",
    daddyId: "100",
    omxxUrl: "http://edge02.cdn.omxx.net/live/ar/qa/bein/bein_sport_xtra_1_hd/index.m3u8",
    splayerFallbacks: [
      "https://suuiiiii.publicvm.com/splayer/Live10.php",
      "https://papsess.publicvm.com/splayer/Live1.php",
      "https://san.publicvm.com/splayer/Live10.php",
    ],
  },
  {
    id: "tv-bein-xtra2-ar",
    nombre: "beIN SPORTS XTRA 2 (Árabe)",
    idioma: "AR",
    categoria: "beIN Sports Arabia",
    calidad: "1080p",
    tipo: "bein-tunnel",
    slug: "bein-sports-xtra-2",
    daddyId: "",
    omxxUrl: "http://edge02.cdn.omxx.net/live/ar/qa/bein/bein_sport_xtra_2_hd/index.m3u8",
    splayerFallbacks: [
      "https://suuiiiii.publicvm.com/splayer/Live2.php",
      "https://papsess.publicvm.com/splayer/Live2.php",
      "https://san.publicvm.com/splayer/Live1.php",
    ],
  },
];

const MOROCCO_HOME_CHANNELS = [
  {
    id: "tv-al-aoula-ma",
    nombre: "Al Aoula HD",
    idioma: "AR",
    categoria: "Marruecos TV",
    calidad: "1080p",
    tipo: "snrt-easybroadcast",
    easyBroadcastId: "73_aloula_w1dqfwm",
  },
  {
    id: "tv-2m-ma",
    nombre: "2M Maroc FHD",
    idioma: "AR",
    categoria: "Marruecos TV",
    calidad: "1080p",
    tipo: "hls",
    forceFullProxy: true,
    m3u8Url:
      "https://d2qh3gh0k5vp3v.cloudfront.net/v1/master/3722c60a815c199d9c0ef36c5b73da68a62b09d1/cc-n6pess5lwbghr/2M_ES.m3u8",
    backupM3u8Urls: [
      {
        url: "https://r.eu.cdn-redge.media/livehls/oeu/mt/live/2m_monde/live.livx/playlist.m3u8",
        label: "2M Monde HD (Respaldo)",
        forceFullProxy: true,
      },
    ],
  },
  {
    id: "tv-al-maghribia-ma",
    nombre: "Al Maghribia HD",
    idioma: "AR",
    categoria: "Marruecos TV",
    calidad: "1080p",
    tipo: "snrt-easybroadcast",
    easyBroadcastId: "73_almaghribia_83tz85q",
  },
  {
    id: "tv-mbc5-ma",
    nombre: "MBC 5 Maroc FHD",
    idioma: "AR",
    categoria: "Marruecos TV",
    calidad: "1080p",
    tipo: "hls",
    forceFullProxy: true,
    referer: "https://shahid.mbc.net/",
    m3u8Url:
      "https://shd-gcp-live.edgenextcdn.net/live/bitmovin-mbc-5/ee6b000cee0629411b666ab26cb13e9b/index.m3u8",
  },
  {
    id: "tv-medi1-ar-ma",
    nombre: "Medi1 TV Arabic FHD",
    idioma: "AR",
    categoria: "Marruecos TV",
    calidad: "1080p",
    tipo: "hls",
    m3u8Url: "https://cdn.live.easybroadcast.io/abr_corp/83_medi1tv-arabic_g90v4ec/playlist.m3u8",
  },
  {
    id: "tv-medi1-maghreb-ma",
    nombre: "Medi1 TV Maghreb FHD",
    idioma: "AR",
    categoria: "Marruecos TV",
    calidad: "1080p",
    tipo: "hls",
    m3u8Url: "https://cdn.live.easybroadcast.io/abr_corp/83_medi1tv-maghreb_jnbspmg/playlist.m3u8",
  },
  {
    id: "tv-medi1-afrique-ma",
    nombre: "Medi1 TV Afrique FHD",
    idioma: "AR",
    categoria: "Marruecos TV",
    calidad: "1080p",
    tipo: "hls",
    m3u8Url: "https://cdn.live.easybroadcast.io/abr_corp/83_medi1tv-afrique_tm7tu45/playlist.m3u8",
  },
  {
    id: "tv-tele-maroc-ma",
    nombre: "Tele Maroc FHD",
    idioma: "AR",
    categoria: "Marruecos TV",
    calidad: "1080p",
    tipo: "hls",
    forceFullProxy: true,
    m3u8Url: "http://edge02.cdn.omxx.net/live/ar/ma/xx/tele_maroc/index.m3u8",
  },
  {
    id: "tv-tamazight-ma",
    nombre: "Tamazight HD",
    idioma: "AR",
    categoria: "Marruecos TV",
    calidad: "1080p",
    tipo: "snrt-easybroadcast",
    easyBroadcastId: "73_tamazight_tccybxt",
  },
  {
    id: "tv-athaqafia-ma",
    nombre: "Athaqafia (Arrabia)",
    idioma: "AR",
    categoria: "Marruecos TV",
    calidad: "1080p",
    tipo: "snrt-easybroadcast",
    easyBroadcastId: "73_arrabia_hthcj4p",
  },
  {
    id: "tv-assadissa-ma",
    nombre: "Assadissa",
    idioma: "AR",
    categoria: "Marruecos TV",
    calidad: "1080p",
    tipo: "snrt-easybroadcast",
    easyBroadcastId: "73_assadissa_7b7u5n1",
  },
  {
    id: "tv-laayoune-ma",
    nombre: "Laayoune TV HD",
    idioma: "AR",
    categoria: "Marruecos TV",
    calidad: "720p",
    tipo: "hls",
    forceFullProxy: true,
    m3u8Url: "http://edge02.cdn.omxx.net/live/ar/ma/xx/laayoune/index.m3u8",
    backupSnrtId: "73_laayoune_pgagr52",
  },
  {
    id: "tv-aflam-ma",
    nombre: "Aflam TV Maroc",
    idioma: "AR",
    categoria: "Marruecos TV",
    calidad: "720p",
    tipo: "hls",
    forceFullProxy: true,
    m3u8Url: "http://edge02.cdn.omxx.net/live/ar/ma/xx/aflam/index.m3u8",
  },
  {
    id: "tv-chada-ma",
    nombre: "Chada TV HD",
    idioma: "AR",
    categoria: "Marruecos TV",
    calidad: "720p",
    tipo: "hls",
    m3u8Url: "https://edge13.vedge.infomaniak.com/livecast/ik:chadatv/manifest.m3u8",
  },
];

export const TV_CHANNELS_24_7 = [
  ...MOROCCO_HOME_CHANNELS,
  {
    id: "tv-movistar-campeones-es",
    nombre: "Movistar Liga de Campeones FHD",
    idioma: "ES",
    categoria: "Champions League en Español",
    calidad: "1080p",
    tipo: "es-multi",
    tvf90Slugs: ["mcampeones"],
    daddyId: "435",
  },
  {
    id: "tv-movistar-laliga-es",
    nombre: "Movistar LaLiga FHD",
    idioma: "ES",
    categoria: "LaLiga EA Sports en Español",
    calidad: "1080p",
    tipo: "es-multi",
    tvf90Slugs: ["mlaliga"],
    daddyId: "84",
  },
  {
    id: "tv-dazn-laliga-es",
    nombre: "DAZN LaLiga FHD",
    idioma: "ES",
    categoria: "LaLiga EA Sports en Español",
    calidad: "1080p",
    tipo: "es-multi",
    tvf90Slugs: ["daznlaliga"],
    daddyId: "538",
    footunderUrl: "https://footunder.online/tvtodo/dazn-laliga.php",
  },
  {
    id: "tv-dazn-1-es",
    nombre: "DAZN 1 España FHD",
    idioma: "ES",
    categoria: "Fútbol LaLiga y Champions",
    calidad: "1080p",
    tipo: "es-multi",
    omxxUrl: "http://edge02.cdn.omxx.net/live/es/es/unit/dazn_1_fhd/index.m3u8",
    tvf90Slugs: ["dazn1"],
    daddyId: "445",
    footunderUrl: "https://footunder.online/tvtodo/dazn1.php",
  },
  {
    id: "tv-dazn-2-es",
    nombre: "DAZN 2 España FHD",
    idioma: "ES",
    categoria: "Fútbol LaLiga y Europa",
    calidad: "1080p",
    tipo: "es-multi",
    omxxUrl: "http://edge02.cdn.omxx.net/live/es/es/unit/dazn_2_fhd/index.m3u8",
    tvf90Slugs: ["dazn2"],
    daddyId: "446",
    footunderUrl: "https://footunder.online/tvtodo/dazn2.php",
  },
  {
    id: "tv-dazn-3-es",
    nombre: "DAZN 3 España FHD",
    idioma: "ES",
    categoria: "Fútbol y Deportes España",
    calidad: "1080p",
    tipo: "es-multi",
    omxxUrl: "http://edge02.cdn.omxx.net/live/es/es/unit/dazn_3/index.m3u8",
    tvf90Slugs: ["dazn3"],
    daddyId: "447",
  },
  {
    id: "tv-dazn-4-es",
    nombre: "DAZN 4 España FHD",
    idioma: "ES",
    categoria: "Fútbol y Deportes España",
    calidad: "1080p",
    tipo: "es-multi",
    omxxUrl: "http://edge02.cdn.omxx.net/live/es/es/unit/dazn_4/index.m3u8",
    tvf90Slugs: ["dazn4"],
    daddyId: "448",
  },
  {
    id: "tv-vamos-es",
    nombre: "#Vamos Movistar FHD",
    idioma: "ES",
    categoria: "LaLiga y Programas Fútbol",
    calidad: "1080p",
    tipo: "es-multi",
    tvf90Slugs: ["vamos"],
    daddyId: "521",
  },
  {
    id: "tv-gol-play-es",
    nombre: "GOL PLAY España",
    idioma: "ES",
    categoria: "LaLiga en Abierto",
    calidad: "1080p",
    tipo: "es-multi",
    tvf90Slugs: ["golplay", "gol"],
    daddyId: "530",
  },
  {
    id: "tv-laliga-hypermotion-es",
    nombre: "LaLiga Hypermotion FHD",
    idioma: "ES",
    categoria: "LaLiga Segunda División",
    calidad: "1080p",
    tipo: "es-multi",
    tvf90Slugs: ["laligahypermotion"],
    daddyId: "539",
  },
  {
    id: "tv-bein-espanol-es",
    nombre: "beIN SPORTS en Español FHD",
    idioma: "ES",
    categoria: "LaLiga y Fútbol Internacional",
    calidad: "1080p",
    tipo: "es-multi",
    daddyId: "372",
  },
  {
    id: "tv-dsports-1-es",
    nombre: "DSports FHD (LaLiga / Copa)",
    idioma: "ES",
    categoria: "LaLiga y Copa del Rey en Español",
    calidad: "1080p",
    tipo: "es-multi",
    tvf90Slugs: ["dsports"],
    daddyId: "619",
  },
  {
    id: "tv-dsports-2-es",
    nombre: "DSports 2 FHD",
    idioma: "ES",
    categoria: "LaLiga y Copas en Español",
    calidad: "1080p",
    tipo: "es-multi",
    tvf90Slugs: ["dsports2"],
    daddyId: "620",
  },
  {
    id: "tv-dsports-plus-es",
    nombre: "DSports+ FHD",
    idioma: "ES",
    categoria: "Fútbol Europeo en Español",
    calidad: "1080p",
    tipo: "es-multi",
    tvf90Slugs: ["dsportsplus"],
    daddyId: "621",
  },
  {
    id: "tv-espn-deportes-es",
    nombre: "ESPN Deportes FHD",
    idioma: "ES",
    categoria: "LaLiga y Fútbol en Español",
    calidad: "1080p",
    tipo: "es-multi",
    daddyId: "375",
  },
  {
    id: "tv-espn-1-es",
    nombre: "ESPN 1 FHD (Champions / LaLiga)",
    idioma: "ES",
    categoria: "Champions League y LaLiga en Español",
    calidad: "1080p",
    tipo: "es-multi",
    tvf90Slugs: ["espn"],
    daddyId: "149",
    footunderUrl: "https://footunder.online/tvtodo/espn.php",
  },
  {
    id: "tv-espn-2-es",
    nombre: "ESPN 2 FHD (Champions / Europa)",
    idioma: "ES",
    categoria: "Champions League y Fútbol en Español",
    calidad: "1080p",
    tipo: "es-multi",
    tvf90Slugs: ["espn2"],
    daddyId: "150",
  },
  {
    id: "tv-espn-3-es",
    nombre: "ESPN 3 FHD (Fútbol Europeo)",
    idioma: "ES",
    categoria: "Champions League y Ligas en Español",
    calidad: "1080p",
    tipo: "es-multi",
    tvf90Slugs: ["espn3"],
    daddyId: "798",
  },
  {
    id: "tv-espn-premium-es",
    nombre: "ESPN Premium FHD",
    idioma: "ES",
    categoria: "Fútbol en Español",
    calidad: "1080p",
    tipo: "es-multi",
    tvf90Slugs: ["espnpremium"],
    daddyId: "387",
  },
  {
    id: "tv-tnt-sports-es",
    nombre: "TNT Sports FHD (Champions ES)",
    idioma: "ES",
    categoria: "Champions League en Español",
    calidad: "1080p",
    tipo: "es-multi",
    tvf90Slugs: ["tntsports"],
  },
  {
    id: "tv-fox-sports-1-es",
    nombre: "Fox Sports 1 FHD (Champions ES)",
    idioma: "ES",
    categoria: "Champions League en Español",
    calidad: "1080p",
    tipo: "es-multi",
    tvf90Slugs: ["foxsports"],
    daddyId: "787",
  },
  {
    id: "tv-fox-sports-2-es",
    nombre: "Fox Sports 2 FHD",
    idioma: "ES",
    categoria: "Fútbol Europeo en Español",
    calidad: "1080p",
    tipo: "es-multi",
    tvf90Slugs: ["foxsports2"],
    daddyId: "788",
  },
  {
    id: "tv-dazn-f1-es",
    nombre: "DAZN F1 España FHD",
    idioma: "ES",
    categoria: "Fórmula 1 y Motor en Español",
    calidad: "1080p",
    tipo: "es-multi",
    omxxUrl: "http://edge02.cdn.omxx.net/live/es/es/unit/dazn_f1_fhd/index.m3u8",
    tvf90Slugs: ["daznf1"],
    daddyId: "537",
  },
  {
    id: "tv-teledeporte-es",
    nombre: "Teledeporte (RTVE)",
    idioma: "ES",
    categoria: "Fútbol, Tenis y Polideportivo",
    calidad: "720p",
    tipo: "hls",
    m3u8Url: "https://rtvelivestream.rtve.es/rtvesec/tdp/tdp_main.m3u8",
  },
  {
    id: "tv-tyc-sports-es",
    nombre: "TyC Sports FHD",
    idioma: "ES",
    categoria: "Fútbol y Polideportivo",
    calidad: "1080p",
    tipo: "es-multi",
    tvf90Slugs: ["tycsports"],
    backupM3u8Urls: [
      {
        url: "https://amg26268-amg26268c14-freelivesports-emea-10267.playouts.now.amagi.tv/ts-us-e2-n2/playlist/amg26268-sportsstudio-tycsports-freelivesportsemea/playlist.m3u8",
        label: "TyC Sports (Respaldo Oficial)",
      },
    ],
  },
  {
    id: "tv-bein-xtra-es",
    nombre: "beIN SPORTS XTRA Español",
    idioma: "ES",
    categoria: "Fútbol Internacional",
    calidad: "1080p",
    tipo: "hls",
    m3u8Url: "https://dc1644a9jazgj.cloudfront.net/beIN_Sports_Xtra_Espanol.m3u8",
  },
  {
    id: "tv-fox-deportes-es",
    nombre: "Fox Deportes",
    idioma: "ES",
    categoria: "Fútbol, Motor y NFL",
    calidad: "720p",
    tipo: "hls",
    m3u8Url:
      "https://live-manifest.production-public.tubi.io/live/d906efca-1302-4e29-b0d9-9a1d7a305d69/playlist.m3u8",
  },
  {
    id: "tv-fifa-plus-es",
    nombre: "FIFA+ Spain",
    idioma: "ES",
    categoria: "Fútbol FIFA",
    calidad: "720p",
    tipo: "hls",
    m3u8Url:
      "https://d63fabad.wurl.com/master/f36d25e7e52f1ba8d7e56eb859c636563214f541/UmFrdXRlblRWLWVzX0ZJRkFQbHVzU3BhbmlzaF9ITFM/playlist.m3u8",
  },
  {
    id: "tv-fifa-latam-es",
    nombre: "FIFA+ Latinoamérica",
    idioma: "ES",
    categoria: "Fútbol FIFA",
    calidad: "720p",
    tipo: "hls",
    m3u8Url:
      "https://6c849fb3.wurl.com/master/f36d25e7e52f1ba8d7e56eb859c636563214f541/TEctbXhfRklGQVBsdXNTcGFuaXNoLTFfSExT/playlist.m3u8",
  },
  {
    id: "tv-pluto-deportes-es",
    nombre: "Pluto TV Deportes",
    idioma: "ES",
    categoria: "Fútbol y Combate",
    calidad: "720p",
    tipo: "hls",
    m3u8Url: "https://jmp2.uk/plu-5dcde07af1c85b0009b18651.m3u8",
  },
  {
    id: "tv-redbull-es",
    nombre: "Red Bull TV Español",
    idioma: "ES",
    categoria: "Motor y Deportes Extremos",
    calidad: "1080p",
    tipo: "hls",
    m3u8Url:
      "https://886bd3fbc782459f8de7555d32d7e9ce.mediatailor.us-west-2.amazonaws.com/v1/master/ba62fe743df0fe93366eba3a257d792884136c7f/LINEAR-957-WORBLATAMESFAST-WHALETVPLUS/957/whaletvplus/hls/master/playlist.m3u8",
  },
  {
    id: "tv-esport3-es",
    nombre: "Esport3 FHD",
    idioma: "ES",
    categoria: "Fútbol, Baloncesto y Ciclismo",
    calidad: "1080p",
    tipo: "hls",
    m3u8Url:
      "https://directes-tv-int.3catdirectes.cat/live-content/esport3-hls/master.m3u8",
  },
  {
    id: "tv-7tv-sevilla-es",
    nombre: "7TV Sevilla Deportes",
    idioma: "ES",
    categoria: "Fútbol Andaluz y Actualidad",
    calidad: "720p",
    tipo: "hls",
    m3u8Url: "https://especial7tv.gestec-video.com/hls/7TVSEVILLA.m3u8",
  },
  {
    id: "tv-movistar-deportes-es",
    nombre: "Movistar Deportes FHD (ACB / Euroliga / Tenis)",
    idioma: "ES",
    categoria: "Baloncesto, Tenis y Motor en Español",
    calidad: "1080p",
    tipo: "es-multi",
    omxxUrl: "http://edge02.cdn.omxx.net/live/es/es/unit/movistar_deportes_fhd/index.m3u8",
    tvf90Slugs: ["mdeportes", "movistardeportes"],
    daddyId: "522",
  },
  {
    id: "tv-dazn-baloncesto-es",
    nombre: "DAZN Baloncesto / ACB FHD",
    idioma: "ES",
    categoria: "Baloncesto Liga Endesa y Euroliga",
    calidad: "1080p",
    tipo: "es-multi",
    tvf90Slugs: ["daznbaloncesto", "dazn1", "vamos"],
    daddyId: "445",
  },
  {
    id: "tv-dazn-motogp-es",
    nombre: "DAZN MotoGP España FHD",
    idioma: "ES",
    categoria: "MotoGP y Motor en Español",
    calidad: "1080p",
    tipo: "es-multi",
    tvf90Slugs: ["daznmotogp", "dazn1"],
    daddyId: "537",
  },
  {
    id: "tv-eurosport-1-es",
    nombre: "Eurosport 1 España FHD",
    idioma: "ES",
    categoria: "UFC, Ciclismo y Tenis en Español",
    calidad: "1080p",
    tipo: "es-multi",
    omxxUrl: "http://edge02.cdn.omxx.net/live/es/es/unit/eurosport_1/index.m3u8",
    tvf90Slugs: ["eurosport1", "eurosport"],
    daddyId: "41",
  },
  {
    id: "tv-eurosport-2-es",
    nombre: "Eurosport 2 España FHD",
    idioma: "ES",
    categoria: "UFC, Motor y Polideportivo en Español",
    calidad: "1080p",
    tipo: "es-multi",
    omxxUrl: "http://edge02.cdn.omxx.net/live/es/es/unit/eurosport_2/index.m3u8",
    tvf90Slugs: ["eurosport2"],
    daddyId: "42",
  },
  {
    id: "tv-win-sports-es",
    nombre: "Win Sports+ LATAM FHD",
    idioma: "ES",
    categoria: "Fútbol LATAM en Español",
    calidad: "1080p",
    tipo: "es-multi",
    tvf90Slugs: ["winsportsplus", "winsports"],
  },
  {
    id: "tv-claro-sports-es",
    nombre: "Claro Sports LATAM FHD",
    idioma: "ES",
    categoria: "Polideportivo y Fútbol en Español",
    calidad: "1080p",
    tipo: "hls",
    m3u8Url: "https://dai.google.com/linear/hls/event/B2iE6s-8Q2y7W2k0yA5dXg/master.m3u8",
  },
  ...BEIN_ARABIC_CHANNELS,
  ...BEIN_XTRA_ARABIC_CHANNELS,
  {
    id: "tv-bein-qatar-ar",
    nombre: "beIN Sports HD Qatar",
    idioma: "AR",
    categoria: "beIN Sports Arabia",
    calidad: "1080p",
    tipo: "bein-tunnel",
    slug: "bein-sports-hd",
    daddyId: "578",
  },
  {
    id: "tv-bein-max-ar",
    nombre: "beIN SPORTS MAX Arabia",
    idioma: "AR",
    categoria: "beIN Sports Arabia",
    calidad: "1080p",
    tipo: "bein-tunnel",
    slug: "bein-sports-max",
    daddyId: "597",
  },
  {
    id: "tv-arryadia-ma",
    nombre: "Arryadia Sports FHD (Marruecos)",
    idioma: "AR",
    categoria: "Fútbol Marroquí y Baloncesto",
    calidad: "1080p",
    tipo: "snrt-easybroadcast",
    easyBroadcastId: "73_arryadia_k3u7l8d",
    backupM3u8Url: "http://edge02.cdn.omxx.net/live/ar/ma/xx/arryadia/index.m3u8",
    backupForceFullProxy: true,
  },
  {
    id: "tv-ssc-1-ar",
    nombre: "SSC Sports 1 FHD (Árabe)",
    idioma: "AR",
    categoria: "Saudi Pro League, F1 y Baloncesto",
    calidad: "1080p",
    tipo: "bein-tunnel",
    slug: "ssc-sport-1",
    omxxUrl: "http://edge02.cdn.omxx.net/live/ar/sa/ssc/ssc_1_fhd/index.m3u8",
    omxxBackupUrl: "http://edge02.cdn.omxx.net/live/ar/sa/ssc/ssc_1_hd/index.m3u8",
    splayerFallbacks: ["https://suuiiiii.publicvm.com/splayer/Live1.php"],
  },
  {
    id: "tv-ssc-2-ar",
    nombre: "SSC Sports 2 FHD (Árabe)",
    idioma: "AR",
    categoria: "Saudi Pro League, UFC y Motor",
    calidad: "1080p",
    tipo: "bein-tunnel",
    slug: "ssc-sport-2",
    omxxUrl: "http://edge02.cdn.omxx.net/live/ar/sa/ssc/ssc_2_fhd/index.m3u8",
    omxxBackupUrl: "http://edge02.cdn.omxx.net/live/ar/sa/ssc/ssc_2_hd/index.m3u8",
    splayerFallbacks: ["https://suuiiiii.publicvm.com/splayer/Live2.php"],
  },
  {
    id: "tv-ssc-extra1-ar",
    nombre: "SSC Extra 1 FHD (Árabe)",
    idioma: "AR",
    categoria: "SSC Arabia",
    calidad: "1080p",
    tipo: "bein-tunnel",
    slug: "ssc-extra-1",
    omxxUrl: "http://edge02.cdn.omxx.net/live/ar/sa/ssc/ssc_extra_1_fhd/index.m3u8",
  },
  {
    id: "tv-adsports-1-ar",
    nombre: "Abu Dhabi Sports 1 FHD (Árabe)",
    idioma: "AR",
    categoria: "Serie A, Copas y Combate",
    calidad: "1080p",
    tipo: "hls",
    forceFullProxy: true,
    m3u8Url: "http://edge02.cdn.omxx.net/live/ar/ae/adsports/ad_sport_1/index.m3u8",
  },
  {
    id: "tv-adsports-2-ar",
    nombre: "Abu Dhabi Sports 2 FHD (Árabe)",
    idioma: "AR",
    categoria: "Fútbol y Polideportivo Árabe",
    calidad: "1080p",
    tipo: "hls",
    forceFullProxy: true,
    m3u8Url: "http://edge02.cdn.omxx.net/live/ar/ae/adsports/ad_sport_2/index.m3u8",
  },
  {
    id: "tv-ontime-1-ar",
    nombre: "OnTime Sports 1 FHD (Árabe)",
    idioma: "AR",
    categoria: "Fútbol Egipcio y Africano",
    calidad: "1080p",
    tipo: "hls",
    forceFullProxy: true,
    m3u8Url: "http://edge02.cdn.omxx.net/live/ar/eg/ontime/ontime_1/index.m3u8",
  },
  {
    id: "tv-alkass-1-ar",
    nombre: "Alkass One FHD",
    idioma: "AR",
    categoria: "Fútbol Árabe y Copas",
    calidad: "1080p",
    tipo: "hls",
    forceFullProxy: true,
    m3u8Url: "http://edge02.cdn.omxx.net/live/ar/qa/alkass/alkass_1/index.m3u8",
  },
  {
    id: "tv-alkass-2-ar",
    nombre: "Alkass Two FHD",
    idioma: "AR",
    categoria: "Fútbol Árabe y Copas",
    calidad: "1080p",
    tipo: "hls",
    forceFullProxy: true,
    m3u8Url: "http://edge02.cdn.omxx.net/live/ar/qa/alkass/alkass_2/index.m3u8",
  },
  {
    id: "tv-alkass-3-ar",
    nombre: "Alkass Three FHD",
    idioma: "AR",
    categoria: "Fútbol Árabe y Copas",
    calidad: "1080p",
    tipo: "hls",
    forceFullProxy: true,
    m3u8Url: "http://edge02.cdn.omxx.net/live/ar/qa/alkass/alkass_3/index.m3u8",
  },
  {
    id: "tv-alkass-4-ar",
    nombre: "Alkass Four FHD",
    idioma: "AR",
    categoria: "Fútbol Árabe y Copas",
    calidad: "1080p",
    tipo: "hls",
    forceFullProxy: true,
    m3u8Url: "http://edge02.cdn.omxx.net/live/ar/qa/alkass/alkass_4/index.m3u8",
  },
  {
    id: "tv-ktv-sport-ar",
    nombre: "KTV Sport FHD",
    idioma: "AR",
    categoria: "Fútbol Árabe e Internacional",
    calidad: "1080p",
    tipo: "hls",
    m3u8Url: "https://kwtspta.cdn.mangomolo.com/sp/smil:sp.stream.smil/chunklist.m3u8",
  },
  {
    id: "tv-ktv-sport-plus-ar",
    nombre: "KTV Sport Plus FHD",
    idioma: "AR",
    categoria: "Deportes en Árabe",
    calidad: "1080p",
    tipo: "hls",
    m3u8Url:
      "https://kwtsplta.cdn.mangomolo.com/spl/smil:spl.stream.smil/chunklist.m3u8",
  },
  {
    id: "tv-jordan-sport-ar",
    nombre: "Jordan Sport FHD",
    idioma: "AR",
    categoria: "Fútbol Árabe",
    calidad: "1080p",
    tipo: "hls",
    m3u8Url: "https://jrtv-live.ercdn.net/jordansporthd/jordansporthd.m3u8",
  },
  {
    id: "tv-nrt-sport-ar",
    nombre: "NRT Sport",
    idioma: "AR",
    categoria: "Fútbol y Noticias",
    calidad: "720p",
    tipo: "hls",
    m3u8Url: "https://andam.uk/ytlive/nrtsport/index.m3u8",
  },
  {
    id: "tv-oman-sports-ar",
    nombre: "Oman Sports TV FHD",
    idioma: "AR",
    categoria: "Fútbol y Motor",
    calidad: "1080p",
    tipo: "hls",
    m3u8Url:
      "https://partneta.cdn.mgmlcdn.com/omsport/smil:omsport.stream.smil/chunklist.m3u8",
  },
  {
    id: "tv-oman-mubashir-ar",
    nombre: "Oman TV Mubashir FHD",
    idioma: "AR",
    categoria: "Eventos en Directo",
    calidad: "1080p",
    tipo: "hls",
    m3u8Url:
      "https://partwota.cdn.mgmlcdn.com/omlive/smil:omlive.stream.smil/chunklist.m3u8",
  },
  {
    id: "tv-iraqia-sport-ar",
    nombre: "Al Iraqia Sport",
    idioma: "AR",
    categoria: "Fútbol Árabe",
    calidad: "720p",
    tipo: "hls",
    m3u8Url: "https://imn-live.esite-lab.com/hls/iraqia-sports-1.m3u8",
  },
  {
    id: "tv-bahrain-1-ar",
    nombre: "Bahrain Sports 1",
    idioma: "AR",
    categoria: "Fútbol y Polideportivo",
    calidad: "720p",
    tipo: "hls",
    m3u8Url:
      "https://5c7b683162943.streamlock.net/live/ngrp:sportsone_all/playlist.m3u8",
  },
  {
    id: "tv-bahrain-2-ar",
    nombre: "Bahrain Sports 2",
    idioma: "AR",
    categoria: "Fútbol y Polideportivo",
    calidad: "720p",
    tipo: "hls",
    m3u8Url:
      "https://5c7b683162943.streamlock.net/live/ngrp:bahrainsportstwo_all/playlist.m3u8",
  },
  {
    id: "tv-bein-xtra-en",
    nombre: "beIN SPORTS XTRA",
    idioma: "EN",
    categoria: "Football & Combat",
    calidad: "1080p",
    tipo: "hls",
    m3u8Url: "https://bein-xtra-bein.amagi.tv/playlist.m3u8",
  },
  {
    id: "tv-golazo-en",
    nombre: "CBS Sports Golazo Network",
    idioma: "EN",
    categoria: "Champions & Europe",
    calidad: "720p",
    tipo: "hls",
    m3u8Url:
      "https://dai.google.com/linear/hls/event/7f3Wv6f7QEKfQna22jHqLQ/master.m3u8",
  },
  {
    id: "tv-realmadrid-en",
    nombre: "Real Madrid TV English FHD",
    idioma: "EN",
    categoria: "Football",
    calidad: "1080p",
    tipo: "hls",
    m3u8Url: "https://rmtv.akamaized.net/hls/live/2043154/rmtv-en-web/master.m3u8",
  },
  {
    id: "tv-bein-1-en",
    nombre: "beIN Sports English 1 FHD",
    idioma: "EN",
    categoria: "Football, Champions & Sports",
    calidad: "1080p",
    tipo: "bein-tunnel",
    slug: "bein-sports-english-1",
    daddyId: "61",
    omxxUrl: "http://edge02.cdn.omxx.net/live/ar/qa/bein/bein_sport_1_en_hd/index.m3u8",
  },
  {
    id: "tv-bein-2-en",
    nombre: "beIN Sports English 2 FHD",
    idioma: "EN",
    categoria: "Football, Champions & Sports",
    calidad: "1080p",
    tipo: "bein-tunnel",
    slug: "bein-sports-english-2",
    daddyId: "90",
  },
  {
    id: "tv-pfl-mma-en",
    nombre: "PFL MMA FHD",
    idioma: "EN",
    categoria: "MMA & Combat",
    calidad: "1080p",
    tipo: "hls",
    m3u8Url: "https://jmp2.uk/plu-64f6180130ab3300083d896b.m3u8",
  },
  {
    id: "tv-mmatv-en",
    nombre: "MMA-TV.com FHD",
    idioma: "EN",
    categoria: "MMA & Combat",
    calidad: "1080p",
    tipo: "hls",
    m3u8Url: "https://streams2.sofast.tv/vglive-sk-462904/playlist.m3u8",
  },
  {
    id: "tv-fightbox-en",
    nombre: "FightBox HD",
    idioma: "EN",
    categoria: "MMA, Kickboxing & Combat",
    calidad: "1080p",
    tipo: "hls",
    m3u8Url: "https://nosignal1.antenaplay.ro/hls/fightbox-hd/index.m3u8",
  },
  {
    id: "tv-swerve-combat-en",
    nombre: "Swerve Combat FHD",
    idioma: "EN",
    categoria: "MMA, Bare Knuckle & Combat",
    calidad: "1080p",
    tipo: "hls",
    forceFullProxy: true,
    m3u8Url: "https://linear-253.frequency.stream/mt/roku/253/hls/master/playlist.m3u8",
  },
  {
    id: "tv-glory-kickboxing-en",
    nombre: "Glory Kickboxing FHD",
    idioma: "EN",
    categoria: "Kickboxing & MMA",
    calidad: "1080p",
    tipo: "hls",
    forceFullProxy: true,
    m3u8Url:
      "https://6f972d29.wurl.com/master/f36d25e7e52f1ba8d7e56eb859c636563214f541/UmFrdXRlblRWLWV1X0dsb3J5S2lja2JveGluZ19ITFM/playlist.m3u8",
  },
  {
    id: "tv-dazn-combat-en",
    nombre: "DAZN Combat",
    idioma: "EN",
    categoria: "Boxing & MMA",
    calidad: "720p",
    tipo: "hls",
    m3u8Url: "https://jmp2.uk/plu-64d626ac9b414d000820e2fc.m3u8",
  },
  {
    id: "tv-bellator-en",
    nombre: "Bellator MMA",
    idioma: "EN",
    categoria: "MMA & Combat",
    calidad: "720p",
    tipo: "hls",
    m3u8Url: "https://jmp2.uk/plu-5ebc8688f3697d00072f7cf8.m3u8",
  },
  {
    id: "tv-persiana-fight-en",
    nombre: "Persiana Fight",
    idioma: "EN",
    categoria: "MMA & Wrestling",
    calidad: "720p",
    tipo: "hls",
    m3u8Url: "https://fighthls.persiana.live/hls/stream.m3u8",
  },
  {
    id: "tv-tvs-boxing-en",
    nombre: "TVS Boxing",
    idioma: "EN",
    categoria: "Boxing & Combat",
    calidad: "720p",
    tipo: "hls",
    m3u8Url: "https://rpn.bozztv.com/gusa/gusa-tvsboxing/index.m3u8",
  },
  {
    id: "tv-tennis-channel-en",
    nombre: "Tennis Channel FHD",
    idioma: "EN",
    categoria: "ATP & WTA Tennis",
    calidad: "1080p",
    tipo: "hls",
    m3u8Url:
      "https://cdn-ue1-prod.tsv2.amagi.tv/linear/amg01444-tennischannelth-tennischannelnl-samsungnl/playlist.m3u8",
  },
  {
    id: "tv-pga-tour-en",
    nombre: "PGA Tour FHD",
    idioma: "EN",
    categoria: "Golf",
    calidad: "1080p",
    tipo: "hls",
    m3u8Url: "https://d11k1mnrgfposz.cloudfront.net/playlist.m3u8",
  },
  {
    id: "tv-talksport-en",
    nombre: "talkSPORT FHD",
    idioma: "EN",
    categoria: "Premier League & News",
    calidad: "1080p",
    tipo: "hls",
    m3u8Url:
      "https://af7a8b4e.wurl.com/master/f36d25e7e52f1ba8d7e56eb859c636563214f541/TEctZ2JfdGFsa1NQT1JUX0hMUw/playlist.m3u8",
  },
  {
    id: "tv-willow-cricket-en",
    nombre: "Willow Sports (Cricket FHD)",
    idioma: "EN",
    categoria: "International Cricket",
    calidad: "1080p",
    tipo: "hls",
    m3u8Url: "https://d36r8jifhgsk5j.cloudfront.net/Willow_TV1080p.m3u8",
  },
  {
    id: "tv-espn-ocho-en",
    nombre: "ESPN8: The Ocho",
    idioma: "EN",
    categoria: "Live Sports",
    calidad: "1080p",
    tipo: "hls",
    m3u8Url: "https://d3b6q2ou5kp8ke.cloudfront.net/ESPNTheOcho.m3u8",
  },
  {
    id: "tv-sky-sports-pl-uk",
    nombre: "Sky Sports Premier League FHD (UK)",
    idioma: "EN",
    categoria: "Premier League UK",
    calidad: "1080p",
    tipo: "bein-tunnel",
    slug: "sky-sports-premier-league",
    daddyId: "130",
    omxxUrl: "http://edge02.cdn.omxx.net/live/en/uk/sky/sky_sports_premier_league_fhd/index.m3u8",
  },
  {
    id: "tv-sky-sports-main-uk",
    nombre: "Sky Sports Main Event FHD (UK)",
    idioma: "EN",
    categoria: "UK Sports & Football",
    calidad: "1080p",
    tipo: "bein-tunnel",
    slug: "sky-sports-main-event",
    daddyId: "38",
    omxxUrl: "http://edge02.cdn.omxx.net/live/en/uk/sky/sky_sports_main_event_fhd/index.m3u8",
  },
  {
    id: "tv-sky-sports-f1-uk",
    nombre: "Sky Sports F1 FHD (UK)",
    idioma: "EN",
    categoria: "Formula 1 & Motorsport",
    calidad: "1080p",
    tipo: "bein-tunnel",
    slug: "sky-sports-f1",
    daddyId: "60",
    omxxUrl: "http://edge02.cdn.omxx.net/live/en/uk/sky/sky_sports_f1_fhd/index.m3u8",
  },
  {
    id: "tv-sky-sports-arena-uk",
    nombre: "Sky Sports Arena FHD (UK)",
    idioma: "EN",
    categoria: "Basketball, Tennis & Darts",
    calidad: "1080p",
    tipo: "bein-tunnel",
    slug: "sky-sports-arena",
    daddyId: "36",
  },
  {
    id: "tv-tnt-sports-1-uk",
    nombre: "TNT Sports 1 FHD (Champions / UFC)",
    idioma: "EN",
    categoria: "Champions League & UFC UK",
    calidad: "1080p",
    tipo: "bein-tunnel",
    slug: "tnt-sports-1",
    daddyId: "31",
    omxxUrl: "http://edge02.cdn.omxx.net/live/en/uk/tnt/tnt_sports_1_fhd/index.m3u8",
  },
  {
    id: "tv-tnt-sports-2-uk",
    nombre: "TNT Sports 2 FHD (Europa / MotoGP)",
    idioma: "EN",
    categoria: "Europa League & Motorsport UK",
    calidad: "1080p",
    tipo: "bein-tunnel",
    slug: "tnt-sports-2",
    daddyId: "32",
    omxxUrl: "http://edge02.cdn.omxx.net/live/en/uk/tnt/tnt_sports_2_fhd/index.m3u8",
  },
  {
    id: "tv-premier-sports-uk",
    nombre: "Premier Sports 1 FHD (LaLiga UK)",
    idioma: "EN",
    categoria: "LaLiga & Rugby UK",
    calidad: "1080p",
    tipo: "bein-tunnel",
    slug: "premier-sports-1",
    daddyId: "451",
  },
  {
    id: "tv-espn-us-en",
    nombre: "ESPN USA FHD",
    idioma: "EN",
    categoria: "NBA, Football, LaLiga & F1 US",
    calidad: "1080p",
    tipo: "bein-tunnel",
    slug: "espn-usa",
    daddyId: "44",
    omxxUrl: "http://edge02.cdn.omxx.net/live/en/us/espn/espn_1_fhd/index.m3u8",
  },
  {
    id: "tv-nba-tv-en",
    nombre: "NBA TV FHD (Basketball US)",
    idioma: "EN",
    categoria: "NBA & Basketball",
    calidad: "1080p",
    tipo: "bein-tunnel",
    slug: "nba-tv",
    daddyId: "404",
  },
  {
    id: "tv-nfl-network-en",
    nombre: "NFL Network FHD (US)",
    idioma: "EN",
    categoria: "NFL & American Football",
    calidad: "1080p",
    tipo: "bein-tunnel",
    slug: "nfl-network",
    daddyId: "405",
  },
];

async function fetchProxyText(targetUrl, referer, { signal = null, onRejectedHost = null } = {}) {
  try {
    const resp = await fetchWithTimeout(buildProxyUrl(targetUrl, referer), {}, 4200, signal);
    if (resp.status === 403) {
      const blocked = await inspectProxyForbidden(resp, targetUrl, "proxy");
      if (blocked?.rejectedHost) onRejectedHost?.(blocked);
      return null;
    }
    if (!resp.ok) return null;
    return await resp.text();
  } catch {
    return null;
  }
}

async function resolveSplayerPage(splayerUrl, referer, canal, options = {}) {
  const idioma = canal.idioma || "AR";
  const edgePure = await extractCleanStreamsOnWorker(
    [{ url: splayerUrl, ref: referer, label: canal.nombre, idioma }],
    BEIN_META,
    canal.nombre,
    idioma,
    true,
    options
  );
  if (edgePure.length > 0) {
    return {
      hls: edgePure.map((s) => ({
        ...s,
        proveedorId: canal.id,
        proveedor: idioma === "AR" ? "beIN / Árabe · Vídeo Puro" : "Canal Directo · Vídeo Puro",
        canal: canal.nombre,
        idioma,
      })),
    };
  }

  const html = await fetchProxyText(splayerUrl, referer, options);
  if (!html) return { hls: [] };

  const found = extractEmbedSourcesFromHtml(html, splayerUrl, BEIN_META, canal.nombre, true);
  const hlsCandidates = found.filter((s) => s.tipo === "hls").slice(0, 2);
  const verifiedHls = [];

  for (const hlsSrc of hlsCandidates) {
    if (options.signal?.aborted) break;
    const probed = await probeHlsSource(hlsSrc, options);
    if (probed?.verificado) {
      verifiedHls.push({
        ...probed,
        proveedorId: canal.id,
        proveedor: idioma === "AR" ? "beIN / Árabe · Vídeo Puro" : "Canal Directo · Vídeo Puro",
        canal: canal.nombre,
        idioma,
      });
    }
  }

  return { hls: verifiedHls };
}

async function resolveDaddyBackupSources(daddyId, label, idioma, options = {}) {
  if (!daddyId || options.signal?.aborted) return [];
  // Nunca emitir iframes rotos tipo dembed.st: extraer exclusivamente flujos .m3u8 verificados en el Edge
  const mirrorTargets = [
    { url: `https://thedaddy.pk/stream/stream-${daddyId}.php`, ref: "https://thedaddy.pk/", label, idioma },
    { url: `https://dlstreams.pk/stream/stream-${daddyId}.php`, ref: "https://thedaddy.pk/", label, idioma },
    { url: `https://thedaddy.li/stream/stream-${daddyId}.php`, ref: "https://thedaddy.li/", label, idioma },
  ].sort(() => Math.random() - 0.5);

  const extracted = await extractCleanStreamsOnWorker(
    mirrorTargets,
    { id: `daddy-${daddyId}`, nombre: label, origen: "https://thedaddy.pk", idiomaDefault: idioma },
    label,
    idioma,
    true,
    options
  );
  return extracted;
}

async function resolveTvf90StreamSources(slugs = [], label, idioma, options = {}) {
  if (!Array.isArray(slugs) || slugs.length === 0 || options.signal?.aborted) return [];
  const endpoints = ["5.php", "canal.php", "1.php"];
  const candidates = [];

  for (const slug of slugs.slice(0, 2)) {
    for (const ep of endpoints) {
      candidates.push({
        url: `https://tvf90.com/${ep}?stream=${encodeURIComponent(slug)}`,
        ref: "https://pelotalibretotal.org/",
        label,
        idioma,
      });
    }
    candidates.push({
      url: `https://streamtp10.com/global1.php?stream=${encodeURIComponent(slug)}`,
      ref: "https://pelotalibretotal.org/",
      label,
      idioma,
    });
  }

  return extractCleanStreamsOnWorker(
    candidates.slice(0, 6),
    { id: "tvf90", nombre: "Señal Española · HTML5 Directo", origen: "https://tvf90.com", idiomaDefault: idioma },
    label,
    idioma,
    true,
    options
  );
}

async function resolveBeinTunnel(canal, options = {}) {
  const { signal = null, onRejectedHost = null } = options;
  const idioma = canal.idioma || "AR";
  const hlsSources = [];
  const seenUrls = new Set();

  const pushUnique = (targetList, item) => {
    const key = item?.rawUrl || item?.url;
    if (!key || seenUrls.has(key)) return;
    seenUrls.add(key);
    targetList.push(item);
  };

  // Paso 0: Sondeo en paralelo de flujos HTML5 directos 24/7 (omxx FHD + HD independiente)
  const probeOmxx = (rawUrl, labelTag) =>
    rawUrl && !signal?.aborted
      ? probeHlsSource(
          {
            proveedorId: `${canal.id}-${labelTag}`,
            proveedor: `beIN · ${labelTag}`,
            canal: `${canal.nombre} · ${labelTag}`,
            tipo: "hls",
            url: `${buildHlsUrl(rawUrl, rawUrl)}&full=1`,
            rawUrl,
            referer: rawUrl,
            forceFullProxy: true,
            calidad: labelTag.includes("FHD") ? "1080p" : "720p",
            idioma,
            exacto: true,
          },
          { signal, onRejectedHost }
        )
      : Promise.resolve(null);

  const omxxFhdPromise = probeOmxx(canal.omxxUrl, "HTML5 FHD");
  const omxxHdPromise = probeOmxx(canal.omxxBackupUrl, "HTML5 HD Respaldo");

  // Paso 1: Salto dinámico en directo (pinkshooters -> albaplayer ?serv=0..3 -> yallapro / splayer / siiir)
  const pinkUrl = `https://29.pinkshooters.com/${canal.slug}`;
  const pinkHtml = await fetchProxyText(pinkUrl, "https://yalla-shoot.trade/", options);

  const playerCandidates = [];
  if (pinkHtml) {
    const iframes = [...pinkHtml.matchAll(/<iframe[^>]+src=["']([^"']+)["']/gi)]
      .map((m) => m[1])
      .filter((u) => /shootinggames|albaplayer|publicvm|blogssimo|yallapro/i.test(u));
    for (const u of iframes) {
      if (!playerCandidates.some((p) => p.url === u)) {
        playerCandidates.push({ url: u, ref: pinkUrl });
      }
    }
  }

  if (playerCandidates.length === 0 && canal.slug) {
    playerCandidates.push({
      url: `https://36.shootinggames1.com/albaplayer/${canal.slug}/`,
      ref: pinkUrl,
    });
  }

  const splayerTargets = [];
  if (canal.num && canal.num >= 1 && canal.num <= 9 && idioma === "AR") {
    splayerTargets.push({
      url: `https://yallapro.xyz/live${canal.num}`,
      ref: "https://36.shootinggames1.com/",
    });
  }

  for (const cand of playerCandidates.slice(0, 2)) {
    if (signal?.aborted) break;
    if (/\/splayer\/|yallapro\.xyz/i.test(cand.url)) {
      splayerTargets.push(cand);
      continue;
    }
    const albaPages = [cand.url];
    if (/albaplayer/i.test(cand.url) && !/\?serv=/.test(cand.url)) {
      const baseAlba = cand.url.split("?")[0];
      albaPages.push(`${baseAlba}?serv=1`, `${baseAlba}?serv=2`, `${baseAlba}?serv=3`);
    }
    const albaFetched = await Promise.allSettled(
      albaPages.map((pUrl) => fetchProxyText(pUrl, cand.ref, options))
    );
    for (let i = 0; i < albaFetched.length; i += 1) {
      const res = albaFetched[i];
      if (res.status !== "fulfilled" || !res.value) continue;
      const innerIframes = [...res.value.matchAll(/<iframe[^>]+src=["']([^"']+)["']/gi)]
        .map((m) => m[1])
        .filter((u) => u && !/albaplayer\/.*\?serv=/i.test(u));
      for (const inner of innerIframes.slice(0, 2)) {
        if (!splayerTargets.some((t) => t.url === inner)) {
          splayerTargets.push({ url: inner, ref: albaPages[i] });
        }
      }
    }
  }

  for (const fb of canal.splayerFallbacks || []) {
    if (!splayerTargets.some((t) => t.url === fb)) {
      splayerTargets.push({ url: fb, ref: "https://35.shootinggames1.com/" });
    }
  }

  // Paso 2: Resolver en paralelo todas las fuentes HLS, splayer y DaddyLive
  const [omxxFhdRes, omxxHdRes, daddyBackupsRes, ...resolvedList] = await Promise.allSettled([
    omxxFhdPromise,
    omxxHdPromise,
    resolveDaddyBackupSources(canal.daddyId, canal.nombre, idioma, options),
    ...splayerTargets
      .slice(0, 6)
      .map((tgt) => resolveSplayerPage(tgt.url, tgt.ref, { ...canal, idioma }, { signal, onRejectedHost })),
  ]);

  if (omxxFhdRes?.status === "fulfilled" && omxxFhdRes.value?.verificado) {
    pushUnique(hlsSources, {
      ...omxxFhdRes.value,
      proveedorId: `${canal.id}-fhd`,
      proveedor: "beIN · HTML5 FHD",
      canal: canal.nombre,
      idioma,
      forceFullProxy: true,
    });
  }
  if (omxxHdRes?.status === "fulfilled" && omxxHdRes.value?.verificado) {
    pushUnique(hlsSources, {
      ...omxxHdRes.value,
      proveedorId: `${canal.id}-hd`,
      proveedor: "beIN · HTML5 HD Respaldo",
      canal: `${canal.nombre} · Respaldo HD`,
      idioma,
      forceFullProxy: true,
    });
  }

  for (const res of resolvedList) {
    if (res.status !== "fulfilled" || !res.value) continue;
    for (const h of res.value.hls || []) {
      pushUnique(hlsSources, { ...h, idioma });
    }
  }

  const backupSources =
    daddyBackupsRes?.status === "fulfilled" && Array.isArray(daddyBackupsRes.value)
      ? daddyBackupsRes.value
      : [];
  for (const b of backupSources) {
    pushUnique(hlsSources, { ...b, idioma });
  }

  return hlsSources;
}

async function resolveSpanishMulti(canal, options = {}) {
  const { signal = null, onRejectedHost = null } = options;
  const idioma = canal.idioma || "ES";
  const hlsSources = [];
  const seenUrls = new Set();

  const pushUnique = (targetList, item) => {
    const key = item?.rawUrl || item?.url;
    if (!key || seenUrls.has(key)) return;
    seenUrls.add(key);
    targetList.push(item);
  };

  const omxxPromise =
    canal.omxxUrl && !signal?.aborted
      ? probeHlsSource(
          {
            proveedorId: `${canal.id}-omxx`,
            proveedor: "Canales TV · HTML5 FHD",
            canal: canal.nombre,
            tipo: "hls",
            url: `${buildHlsUrl(canal.omxxUrl, canal.omxxUrl)}&full=1`,
            rawUrl: canal.omxxUrl,
            referer: canal.omxxUrl,
            forceFullProxy: true,
            calidad: canal.calidad || "1080p",
            idioma,
            exacto: true,
          },
          { signal, onRejectedHost }
        )
      : Promise.resolve(null);

  const tvf90Promise = resolveTvf90StreamSources(
    canal.tvf90Slugs,
    canal.nombre,
    idioma,
    options
  );

  const daddyPromise = resolveDaddyBackupSources(
    canal.daddyId,
    canal.nombre,
    idioma,
    options
  );

  const [omxxRes, tvf90Res, daddyRes] = await Promise.allSettled([
    omxxPromise,
    tvf90Promise,
    daddyPromise,
  ]);

  if (omxxRes?.status === "fulfilled" && omxxRes.value?.verificado) {
    pushUnique(hlsSources, {
      ...omxxRes.value,
      forceFullProxy: true,
    });
  }

  if (tvf90Res?.status === "fulfilled" && Array.isArray(tvf90Res.value)) {
    for (const s of tvf90Res.value) {
      pushUnique(hlsSources, s);
    }
  }

  for (const entry of canal.backupM3u8Urls || []) {
    const needsFull = Boolean(entry.forceFullProxy || /^http:\/\//i.test(entry.url));
    const ref = entry.referer ?? canal.referer ?? entry.url;
    pushUnique(hlsSources, {
      proveedorId: `${canal.id}-bk`,
      proveedor: "Canales TV · Respaldo HLS",
      canal: entry.label || `${canal.nombre} · Respaldo`,
      tipo: "hls",
      url: `${buildHlsUrl(entry.url, ref)}${needsFull ? "&full=1" : ""}`,
      rawUrl: entry.url,
      referer: ref,
      forceFullProxy: needsFull,
      calidad: canal.calidad || "1080p",
      idioma,
      verificado: true,
      exacto: true,
    });
  }

  if (daddyRes?.status === "fulfilled" && Array.isArray(daddyRes.value)) {
    for (const b of daddyRes.value) {
      pushUnique(hlsSources, { ...b, idioma });
    }
  }

  if (canal.footunderUrl && hlsSources.length === 0) {
    const footExtracted = await extractCleanStreamsOnWorker(
      [{ url: canal.footunderUrl, ref: "https://www.tarjetarojatv.center/", label: canal.nombre, idioma }],
      { id: `${canal.id}-foot`, nombre: canal.nombre, origen: "https://footunder.online", idiomaDefault: idioma },
      canal.nombre,
      idioma,
      true,
      options
    );
    for (const s of footExtracted) {
      pushUnique(hlsSources, { ...s, idioma });
    }
  }

  return hlsSources;
}

export const TV_CHANNELS_ZAPPING_ORDER = [
  ...MOROCCO_HOME_CHANNELS,
  ...BEIN_ARABIC_CHANNELS,
  ...BEIN_XTRA_ARABIC_CHANNELS,
  ...TV_CHANNELS_24_7.filter(
    (c) =>
      !MOROCCO_HOME_CHANNELS.some((m) => m.id === c.id) &&
      !BEIN_ARABIC_CHANNELS.some((b) => b.id === c.id) &&
      !BEIN_XTRA_ARABIC_CHANNELS.some((x) => x.id === c.id)
  ),
];

async function resolveSnrtEasyBroadcast(canal, options = {}) {
  const id = canal.easyBroadcastId;
  if (!id) return [];
  const playlistBase = `https://cdn.live.easybroadcast.io/abr_corp/${id}/playlist.m3u8`;
  const playerUrl = `https://snrt.player.easybroadcast.io/events/${id}`;
  const tokenUrl = `https://token.easybroadcast.io/all?url=${encodeURIComponent(playlistBase)}`;
  const sources = [];

  const tokText = await fetchProxyText(tokenUrl, playerUrl, options);
  const cleanedTok = (tokText || "").trim();
  if (cleanedTok && /^token=/.test(cleanedTok)) {
    const signedM3u8 = `${playlistBase}?${cleanedTok}`;
    sources.push({
      proveedorId: canal.id,
      proveedor: "SNRT Oficial · HTML5 HD",
      canal: canal.nombre,
      tipo: "hls",
      url: buildHlsUrl(signedM3u8, playerUrl),
      rawUrl: signedM3u8,
      referer: playerUrl,
      forceFullProxy: false,
      calidad: canal.calidad || "1080p",
      idioma: canal.idioma || "AR",
      verificado: true,
      exacto: true,
    });
  }

  if (canal.backupM3u8Url) {
    const needsFull = Boolean(
      canal.backupForceFullProxy || /^http:\/\//i.test(canal.backupM3u8Url)
    );
    sources.push({
      proveedorId: `${canal.id}-bk`,
      proveedor: "Canales TV · Respaldo",
      canal: `${canal.nombre} · Respaldo`,
      tipo: "hls",
      url: `${buildHlsUrl(canal.backupM3u8Url, canal.backupM3u8Url)}${needsFull ? "&full=1" : ""}`,
      rawUrl: canal.backupM3u8Url,
      referer: canal.backupM3u8Url,
      forceFullProxy: needsFull,
      calidad: canal.calidad || "720p",
      idioma: canal.idioma || "AR",
      verificado: true,
      exacto: true,
    });
  }

  return sources;
}

export async function resolverCanalTv24(canal, options = {}) {
  if (!canal) return [];
  if (canal.tipo === "snrt-easybroadcast") {
    return resolveSnrtEasyBroadcast(canal, options);
  }
  if (canal.tipo === "hls" && canal.m3u8Url) {
    const entries = [
      { url: canal.m3u8Url, label: canal.nombre, forceFullProxy: canal.forceFullProxy },
      ...(canal.backupM3u8Urls || []),
    ];
    const primarySources = entries.map((entry, idx) => {
      const needsFull = Boolean(entry.forceFullProxy || /^http:\/\//i.test(entry.url));
      const ref = entry.referer ?? canal.referer ?? entry.url;
      return {
        proveedorId: idx === 0 ? canal.id : `${canal.id}-bk-${idx}`,
        proveedor: idx === 0 ? "Canales TV 24/7" : "Canales TV · Respaldo",
        canal: entry.label || canal.nombre,
        tipo: "hls",
        url: `${buildHlsUrl(entry.url, ref)}${needsFull ? "&full=1" : ""}`,
        rawUrl: entry.url,
        referer: ref,
        forceFullProxy: needsFull,
        calidad: canal.calidad || "1080p",
        idioma: canal.idioma || "ES",
        verificado: true,
        exacto: true,
      };
    });
    if (canal.backupSnrtId) {
      const snrtBackups = await resolveSnrtEasyBroadcast(
        { ...canal, easyBroadcastId: canal.backupSnrtId, backupM3u8Url: "" },
        options
      );
      return [...primarySources, ...snrtBackups];
    }
    return primarySources;
  }

  if (canal.tipo === "bein-tunnel") {
    return resolveBeinTunnel(canal, options);
  }

  if (canal.tipo === "es-multi") {
    return resolveSpanishMulti(canal, options);
  }

  return [];
}
