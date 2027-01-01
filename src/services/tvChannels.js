import {
  buildHlsUrl,
  buildProxyUrl,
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
  {
    id: "tv-bein-hd1-ar",
    nombre: "beIN Sports HD 1 (Árabe)",
    idioma: "AR",
    categoria: "beIN Sports Arabia",
    calidad: "1080p",
    tipo: "bein-tunnel",
    slug: "bein-sports-hd-1",
    referer: "https://32.shootinggames1.com/",
    omxxUrl: "https://cp11.adabmedia.com/hls2/bein1.m3u8",
    splayerFallbacks: [
      "https://27day.publicvm.com/splayer/Live1.php",
    ],
    daddyId: "91",
    extraDaddyIds: ["578"],
  },
  ...Array.from({ length: 8 }, (_, idx) => {
    const num = idx + 2;
    return {
      id: `tv-bein-hd${num}-ar`,
      nombre: `beIN Sports HD ${num} (Árabe)`,
      idioma: "AR",
      categoria: "beIN Sports Arabia",
      calidad: "1080p",
      tipo: "bein-tunnel",
      experimental: true,
      requiresRelay: true,
      slug: `bein-sports-hd-${num}`,
      splayerFallbacks: [
        `https://27day.publicvm.com/splayer/Live${num}.php`,
      ],
      daddyId: String(90 + num),
    };
  }),
];

const BEIN_XTRA_ARABIC_CHANNELS = [];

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
    directPlay: true,
    m3u8Url: "https://cdn.live.easybroadcast.io/abr_corp/83_medi1tv-arabic_g90v4ec/playlist.m3u8",
  },
  {
    id: "tv-medi1-maghreb-ma",
    nombre: "Medi1 TV Maghreb FHD",
    idioma: "AR",
    categoria: "Marruecos TV",
    calidad: "1080p",
    tipo: "hls",
    directPlay: true,
    m3u8Url: "https://cdn.live.easybroadcast.io/abr_corp/83_medi1tv-maghreb_jnbspmg/playlist.m3u8",
  },
  {
    id: "tv-medi1-afrique-ma",
    nombre: "Medi1 TV Afrique FHD",
    idioma: "AR",
    categoria: "Marruecos TV",
    calidad: "1080p",
    tipo: "hls",
    directPlay: true,
    m3u8Url: "https://cdn.live.easybroadcast.io/abr_corp/83_medi1tv-afrique_tm7tu45/playlist.m3u8",
  },
  {
    id: "tv-tele-maroc-ma",
    nombre: "Tele Maroc FHD",
    idioma: "AR",
    categoria: "Marruecos TV",
    calidad: "1080p",
    tipo: "restream",
    restreamVideoId: "20e758359ddc43c5a4cd9c2eca7a8763",
    restreamEmbedUrl: "https://player.restream.io/?token=20e758359ddc43c5a4cd9c2eca7a8763",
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
    tipo: "snrt-easybroadcast",
    easyBroadcastId: "73_laayoune_pgagr52",
  },
  {
    id: "tv-aflam-ma",
    nombre: "Aflam TV Maroc",
    idioma: "AR",
    categoria: "Marruecos TV",
    calidad: "1080p",
    tipo: "hls",
    forceFullProxy: true,
    referer: "https://shahid.mbc.net/",
    m3u8Url: "https://shd-amg-fast.edgenextcdn.net/tx001/playlist.m3u8",
  },
  {
    id: "tv-chada-ma",
    nombre: "Chada TV HD",
    idioma: "AR",
    categoria: "Marruecos TV",
    calidad: "720p",
    tipo: "hls",
    directPlay: true,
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
    streamxSlugs: ["mligacampeones"],
    tvf90Slugs: ["mcampeones"],
    daddyId: "435",
    extraDaddyIds: ["521", "436", "35"],
  },
  {
    id: "tv-movistar-laliga-es",
    nombre: "Movistar LaLiga FHD",
    idioma: "ES",
    categoria: "LaLiga EA Sports en Español",
    calidad: "1080p",
    tipo: "es-multi",
    streamxSlugs: ["mlaliga"],
    tvf90Slugs: ["mlaliga"],
    daddyId: "84",
    extraDaddyIds: ["276", "415", "521"],
  },
  {
    id: "tv-dazn-laliga-es",
    nombre: "DAZN LaLiga FHD",
    idioma: "ES",
    categoria: "LaLiga EA Sports en Español",
    calidad: "1080p",
    tipo: "es-multi",
    streamxSlugs: ["daznlaliga"],
    tvf90Slugs: ["daznlaliga"],
    daddyId: "538",
    extraDaddyIds: ["276", "446", "415"],
  },
  {
    id: "tv-dazn-1-es",
    nombre: "DAZN 1 España FHD",
    idioma: "ES",
    categoria: "Fútbol LaLiga y Champions",
    calidad: "1080p",
    tipo: "es-multi",
    tvf90Slugs: ["dazn1"],
    daddyId: "445",
    extraDaddyIds: ["230", "446", "447", "448"],
  },
  {
    id: "tv-laliga-hypermotion-es",
    nombre: "LaLiga Hypermotion FHD",
    idioma: "ES",
    categoria: "LaLiga Segunda División",
    calidad: "1080p",
    tipo: "es-multi",
    streamxSlugs: ["laligahypermotion"],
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
    tvf90Slugs: ["beinsportes"],
    daddyId: "372",
  },
  {
    id: "tv-dsports-1-es",
    nombre: "DSports FHD (LaLiga / Copa)",
    idioma: "ES",
    categoria: "LaLiga y Copa del Rey en Español",
    calidad: "1080p",
    tipo: "es-multi",
    streamxSlugs: ["dsports", "dsportscl", "dsportscol"],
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
    streamxSlugs: ["dsports2"],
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
    streamxSlugs: ["dsportsplus"],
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
    streamxSlugs: ["espndeportes"],
    daddyId: "375",
  },
  {
    id: "tv-espn-1-es",
    nombre: "ESPN 1 FHD (Champions / LaLiga)",
    idioma: "ES",
    categoria: "Champions League y LaLiga en Español",
    calidad: "1080p",
    tipo: "es-multi",
    streamxSlugs: ["espnar", "espn"],
    tvf90Slugs: ["espn"],
    daddyId: "149",
    extraDaddyIds: ["44", "925"],
  },
  {
    id: "tv-espn-2-es",
    nombre: "ESPN 2 FHD (Champions / Europa)",
    idioma: "ES",
    categoria: "Champions League y Fútbol en Español",
    calidad: "1080p",
    tipo: "es-multi",
    streamxSlugs: ["espn2ar", "espn2"],
    tvf90Slugs: ["espn2"],
    daddyId: "150",
    extraDaddyIds: ["45", "926"],
  },
  {
    id: "tv-espn-3-es",
    nombre: "ESPN 3 FHD (Fútbol Europeo)",
    idioma: "ES",
    categoria: "Champions League y Ligas en Español",
    calidad: "1080p",
    tipo: "es-multi",
    streamxSlugs: ["espn3"],
    tvf90Slugs: ["espn3"],
    daddyId: "798",
    extraDaddyIds: ["927", "888"],
  },
  {
    id: "tv-espn-premium-es",
    nombre: "ESPN Premium FHD",
    idioma: "ES",
    categoria: "Fútbol en Español",
    calidad: "1080p",
    tipo: "es-multi",
    streamxSlugs: ["espnpremium"],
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
    streamxSlugs: ["tntsports", "tntsportschile"],
    tvf90Slugs: ["tntsports"],
    daddyId: "388",
    extraDaddyIds: ["642", "31"],
  },
  {
    id: "tv-fox-sports-1-es",
    nombre: "Fox Sports 1 FHD (Champions ES)",
    idioma: "ES",
    categoria: "Champions League en Español",
    calidad: "1080p",
    tipo: "es-multi",
    streamxSlugs: ["fox1ar", "foxsports1mx"],
    tvf90Slugs: ["foxsports"],
    daddyId: "787",
    extraDaddyIds: ["39"],
  },
  {
    id: "tv-fox-sports-2-es",
    nombre: "Fox Sports 2 FHD",
    idioma: "ES",
    categoria: "Fútbol Europeo en Español",
    calidad: "1080p",
    tipo: "es-multi",
    streamxSlugs: ["fox2ar", "foxsports2mx"],
    tvf90Slugs: ["foxsports2"],
    daddyId: "788",
    extraDaddyIds: ["758"],
  },
  {
    id: "tv-dazn-f1-es",
    nombre: "DAZN F1 España FHD",
    idioma: "ES",
    categoria: "Fórmula 1 y Motor en Español",
    calidad: "1080p",
    tipo: "es-multi",
    streamxSlugs: ["daznf1"],
    tvf90Slugs: ["daznf1"],
    daddyId: "537",
    extraDaddyIds: ["60", "274"],
  },
  {
    id: "tv-teledeporte-es",
    nombre: "Teledeporte (RTVE)",
    idioma: "ES",
    categoria: "Fútbol, Tenis y Polideportivo",
    calidad: "720p",
    tipo: "hls",
    directPlay: true,
    m3u8Url: "https://rtvelivestream.rtve.es/rtvesec/tdp/tdp_main.m3u8",
    daddyId: "529",
  },
  {
    id: "tv-tyc-sports-es",
    nombre: "TyC Sports FHD",
    idioma: "ES",
    categoria: "Fútbol y Polideportivo",
    calidad: "1080p",
    tipo: "es-multi",
    streamxSlugs: ["tycsports"],
    tvf90Slugs: ["tycsports"],
    daddyId: "746",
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
    forceFullProxy: true,
    m3u8Url: "https://dc1644a9jazgj.cloudfront.net/beIN_Sports_Xtra_Espanol.m3u8",
    backupM3u8Urls: [
      {
        url: "https://bein-esp-xumo.amagi.tv/playlist.m3u8",
        label: "beIN SPORTS XTRA Español (Xumo FHD)",
        directPlay: true,
      },
    ],
  },
  {
    id: "tv-fox-deportes-es",
    nombre: "Fox Deportes",
    idioma: "ES",
    categoria: "Fútbol, Motor y NFL",
    calidad: "1080p",
    tipo: "es-multi",
    streamxSlugs: ["fox_deportes_usa"],
    tvf90Slugs: ["foxdeportes"],
    daddyId: "643",
  },
  {
    id: "tv-fifa-plus-es",
    nombre: "FIFA+ Spain",
    idioma: "ES",
    categoria: "Fútbol FIFA",
    calidad: "720p",
    tipo: "hls",
    forceFullProxy: true,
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
    forceFullProxy: true,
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
    directPlay: true,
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
  ...BEIN_ARABIC_CHANNELS,
  ...BEIN_XTRA_ARABIC_CHANNELS,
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
    forceFullProxy: true,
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
    daddyId: "910",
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
    id: "tv-bein-2-en",
    nombre: "beIN Sports English 2 FHD",
    idioma: "EN",
    categoria: "Football, Champions & Sports",
    calidad: "1080p",
    tipo: "hls",
    forceFullProxy: true,
    m3u8Url: "https://ranapkz.site/RANAPKX73/MAXCDN9/play.php?id=1313540",
    daddyId: "90",
    extraDaddyIds: ["61", "425", "100"],
  },
  {
    id: "tv-pfl-mma-en",
    nombre: "PFL MMA FHD",
    idioma: "EN",
    categoria: "MMA & Combat",
    calidad: "1080p",
    tipo: "hls",
    m3u8Url: "https://jmp2.uk/plu-64f6180130ab3300083d896b.m3u8",
    daddyId: "757",
    extraDaddyIds: ["997", "89"],
  },
  {
    id: "tv-mmatv-en",
    nombre: "MMA-TV.com FHD",
    idioma: "EN",
    categoria: "MMA & Combat",
    calidad: "1080p",
    tipo: "hls",
    m3u8Url: "https://streams2.sofast.tv/vglive-sk-462904/playlist.m3u8",
    daddyId: "757",
    extraDaddyIds: ["997"],
  },
  {
    id: "tv-fightbox-en",
    nombre: "FightBox HD",
    idioma: "EN",
    categoria: "MMA, Kickboxing & Combat",
    calidad: "1080p",
    tipo: "hls",
    m3u8Url: "https://nosignal1.antenaplay.ro/hls/fightbox-hd/index.m3u8",
    backupM3u8Urls: [
      {
        url: "https://webtvstream.bhtelecom.ba/fightbox.m3u8",
        label: "FightBox HD (Respaldo Europeo)",
        directPlay: true,
      },
    ],
    daddyId: "757",
    extraDaddyIds: ["997", "89", "31"],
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
    daddyId: "757",
    extraDaddyIds: ["376"],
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
    daddyId: "997",
    extraDaddyIds: ["757"],
  },
  {
    id: "tv-dazn-combat-en",
    nombre: "DAZN Combat",
    idioma: "EN",
    categoria: "Boxing & MMA",
    calidad: "720p",
    tipo: "hls",
    m3u8Url: "https://jmp2.uk/plu-64d626ac9b414d000820e2fc.m3u8",
    daddyId: "31",
    extraDaddyIds: ["32", "757"],
  },
  {
    id: "tv-bellator-en",
    nombre: "Bellator MMA",
    idioma: "EN",
    categoria: "MMA & Combat",
    calidad: "720p",
    tipo: "hls",
    m3u8Url: "https://jmp2.uk/plu-5ebc8688f3697d00072f7cf8.m3u8",
    daddyId: "757",
    extraDaddyIds: ["89"],
  },
  {
    id: "tv-persiana-fight-en",
    nombre: "Persiana Fight",
    idioma: "EN",
    categoria: "MMA & Wrestling",
    calidad: "720p",
    tipo: "hls",
    m3u8Url: "https://fighthls.persiana.live/hls/stream.m3u8",
    daddyId: "376",
    extraDaddyIds: ["757"],
  },
  {
    id: "tv-tvs-boxing-en",
    nombre: "TVS Boxing",
    idioma: "EN",
    categoria: "Boxing & Combat",
    calidad: "720p",
    tipo: "hls",
    m3u8Url: "https://rpn.bozztv.com/gusa/gusa-tvsboxing/index.m3u8",
    daddyId: "31",
    extraDaddyIds: ["757"],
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
    daddyId: "40",
    extraDaddyIds: ["46", "576"],
  },
  {
    id: "tv-pga-tour-en",
    nombre: "PGA Tour FHD",
    idioma: "EN",
    categoria: "Golf",
    calidad: "1080p",
    tipo: "hls",
    forceFullProxy: true,
    m3u8Url: "https://d11k1mnrgfposz.cloudfront.net/playlist.m3u8",
    daddyId: "318",
    extraDaddyIds: ["70", "422"],
  },
  {
    id: "tv-talksport-en",
    nombre: "talkSPORT FHD",
    idioma: "EN",
    categoria: "Premier League & News",
    calidad: "1080p",
    tipo: "hls",
    forceFullProxy: true,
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
    backupM3u8Urls: [
      {
        url: "https://streams2.sofast.tv/ptnr-yupptv/title-cricketgold/v1/master/611d79b11b77e2f571934fd80ca1413453772ac7/b2048bb8-1686-4432-aa50-647245383e0c/manifest.m3u8",
        label: "Cricket Gold FHD (Respaldo 1080p)",
        directPlay: true,
      },
    ],
    daddyId: "346",
    extraDaddyIds: ["598", "370", "369"],
  },
  {
    id: "tv-espn-ocho-en",
    nombre: "ESPN8: The Ocho",
    idioma: "EN",
    categoria: "Live Sports",
    calidad: "1080p",
    tipo: "hls",
    forceFullProxy: true,
    m3u8Url: "https://d3b6q2ou5kp8ke.cloudfront.net/ESPNTheOcho.m3u8",
  },
];

function extractChannelHost(rawUrl = "") {
  try {
    return new URL(rawUrl).hostname || "";
  } catch {
    return "";
  }
}

async function fetchProxyPage(
  targetUrl,
  referer,
  { signal = null, onRejectedHost = null, diagnostics = null } = {}
) {
  const host = extractChannelHost(targetUrl);
  try {
    const resp = await fetchWithTimeout(buildProxyUrl(targetUrl, referer), {}, 4200, signal);
    if (resp.status === 403) {
      const blocked = await inspectProxyForbidden(resp, targetUrl, "proxy");
      if (blocked?.rejectedHost) onRejectedHost?.(blocked);
      const errHost = blocked?.rejectedHost || host;
      diagnostics?.push({
        code: 403,
        host: errHost,
        reason: `HTTP 403 en ${errHost || "origen"}`,
      });
      return null;
    }
    if (!resp.ok) {
      diagnostics?.push({
        code: resp.status,
        host,
        reason: `HTTP ${resp.status} en ${host || "origen"}`,
      });
      return null;
    }
    const text = await resp.text();
    const finalUrl = resp.headers?.get?.("X-Final-Url") || targetUrl;
    return { text, finalUrl };
  } catch (err) {
    if (!signal?.aborted) {
      const isTimeout = err?.name === "AbortError";
      diagnostics?.push({
        code: isTimeout ? "TIMEOUT" : "CORS/RED",
        host,
        reason: isTimeout
          ? `Timeout en ${host || "origen"}`
          : `Error de red/CORS en ${host || "origen"}`,
      });
    }
    return null;
  }
}

async function fetchProxyText(targetUrl, referer, options = {}) {
  const page = await fetchProxyPage(targetUrl, referer, options);
  return page?.text ?? null;
}

const DEAD_OR_NON_LIVE_EMBED_RE =
  /(?:youtube\.com|youtu\.be|1\.shootinggames1\.com\/albaplayer\/.*\?serv=0)/i;

function getExpectedBeinNumber(canal) {
  const m = String(canal?.id || "").match(/^tv-bein-hd(\d+)-ar$/i);
  return m ? Number(m[1]) : 0;
}

export function isWrongBeinChannelUrl(rawUrl, canal) {
  const expected = getExpectedBeinNumber(canal);
  if (!expected || !rawUrl) return false;
  const s = String(rawUrl);
  const liveMatch = s.match(/\/Live(\d+)\.php/i);
  if (liveMatch && Number(liveMatch[1]) !== expected) return true;
  const hlsMatch = s.match(/\/hls\/(\d+)\//i);
  if (hlsMatch && Number(hlsMatch[1]) !== expected) return true;
  return false;
}

async function resolveSplayerPage(splayerUrl, referer, canal, options = {}) {
  const page = await fetchProxyPage(splayerUrl, referer, options);
  if (!page?.text) return { hls: [], iframe: null };

  const effectiveSplayerUrl = page.finalUrl || splayerUrl;
  if (isWrongBeinChannelUrl(effectiveSplayerUrl, canal)) {
    return { hls: [], iframe: null };
  }

  const found = extractEmbedSourcesFromHtml(
    page.text,
    effectiveSplayerUrl,
    BEIN_META,
    canal.nombre,
    true
  );
  const hlsCandidates = found
    .filter((s) => s.tipo === "hls" && !isWrongBeinChannelUrl(s.rawUrl || s.url, canal))
    .slice(0, 2);
  const verifiedHls = [];

  for (const hlsSrc of hlsCandidates) {
    if (options.signal?.aborted) break;
    const rawHls = hlsSrc.rawUrl || "";
    let probed = null;

    if (/^https:\/\//i.test(rawHls) && !/publicvm\.com/i.test(rawHls)) {
      probed = await probeHlsSource(
        {
          ...hlsSrc,
          url: rawHls,
          rawUrl: rawHls,
          directPlay: true,
          forceFullProxy: false,
        },
        options
      ).catch(() => null);
    }

    if (!probed?.verificado && !options.signal?.aborted) {
      const hlsFullUrl = hlsSrc.url?.includes("&full=1") ? hlsSrc.url : `${hlsSrc.url}&full=1`;
      probed = await probeHlsSource(
        { ...hlsSrc, url: hlsFullUrl, directPlay: false, forceFullProxy: true },
        options
      ).catch(() => null);
    }

    if (probed?.verificado) {
      verifiedHls.push({
        ...probed,
        proveedorId: canal.id,
        proveedor: "beIN · HTML5 Directo",
        canal: canal.nombre,
        idioma: canal.idioma || "AR",
      });
    } else if (probed?.probeError) {
      options.diagnostics?.push(probed.probeError);
    }
  }

  // Si la página splayer contenía un .m3u8 directo pero devolvió 404/caído,
  // no devolvemos ese splayer como iframe roto delante de otros respaldos vivos.
  const shouldReturnIframe =
    verifiedHls.length === 0 &&
    hlsCandidates.length === 0 &&
    !DEAD_OR_NON_LIVE_EMBED_RE.test(effectiveSplayerUrl);

  return {
    hls: verifiedHls,
    iframe: shouldReturnIframe
      ? {
          proveedorId: canal.id,
          proveedor: "beIN Arabia · Túnel Proxy",
          canal: canal.nombre,
          tipo: "iframe",
          url: effectiveSplayerUrl,
          rawUrl: effectiveSplayerUrl,
          referer,
          calidad: canal.calidad || "1080p",
          idioma: canal.idioma || "AR",
          verificado: false,
          exacto: true,
        }
      : null,
  };
}

async function resolveDaddyBackupSources(daddyId, label, idioma, options = {}) {
  if (!daddyId || options.signal?.aborted) return [];
  const results = [];
  const seen = new Set();
  const suffixOffset = Number(options.suffixOffset || 0);
  const addSrc = (url, referer, suffix) => {
    if (!url || seen.has(url) || /dembed\.st/i.test(url)) return;
    seen.add(url);
    results.push({
      proveedorId: "daddylive",
      proveedor: `DaddyLive HD (${suffix})`,
      canal: `${label} · ${suffix}`,
      tipo: "iframe",
      url,
      rawUrl: url,
      referer,
      calidad: "1080p",
      idioma,
      verificado: true,
      exacto: true,
    });
  };

  // Priorizar dlstreams.pk y thedaddy.li (thedaddy.pk responde 301 -> thedaddy.li -> dlstreams.pk)
  const dlstreamsUrl = `https://dlstreams.pk/stream/stream-${daddyId}.php`;
  const thedaddyLiStreamUrl = `https://thedaddy.li/stream/stream-${daddyId}.php`;
  const watchUrl = `https://dlstreams.pk/watch.php?id=${daddyId}`;

  addSrc(dlstreamsUrl, watchUrl, `Respaldo ${1 + suffixOffset}`);
  addSrc(thedaddyLiStreamUrl, watchUrl, `Respaldo ${2 + suffixOffset}`);
  addSrc(watchUrl, "https://dlstreams.pk/", `Respaldo ${3 + suffixOffset}`);
  return results;
}

export function decodeStreamxPlaybackUrl(html) {
  if (!html || typeof html !== "string") return "";
  let idx = html.indexOf("var cdnpeerPayload");
  if (idx < 0) idx = html.indexOf("var playbackURL");
  if (idx < 0) return "";
  const chunk = html.slice(idx, idx + 18000);
  const arrMatch = chunk.match(
    /(\w+)\s*=\s*(\[\[\d+\s*,\s*"[^"]+"\](?:\s*,\s*\[\d+\s*,\s*"[^"]+"\])*\]);/
  );
  if (!arrMatch) return "";
  let arr;
  try {
    arr = JSON.parse(arrMatch[2]);
  } catch {
    return "";
  }
  const arrEnd = chunk.indexOf(arrMatch[0]) + arrMatch[0].length;
  const afterArr = chunk.slice(arrEnd, arrEnd + 800);
  const keyExprMatch = afterArr.match(/var\s+k\s*=\s*(\w+)\(\)\s*\+\s*(\w+)\(\);/);
  if (!keyExprMatch) return "";
  const fn1Match = afterArr.match(
    new RegExp(`function\\s+${keyExprMatch[1]}\\(\\)\\s*\\{\\s*return\\s+(\\d+)\\s*;\\s*\\}`)
  );
  const fn2Match = afterArr.match(
    new RegExp(`function\\s+${keyExprMatch[2]}\\(\\)\\s*\\{\\s*return\\s+(\\d+)\\s*;\\s*\\}`)
  );
  if (!fn1Match || !fn2Match) return "";
  const k = parseInt(fn1Match[1], 10) + parseInt(fn2Match[1], 10);
  arr.sort((a, b) => a[0] - b[0]);
  let decoded = "";
  for (const entry of arr) {
    if (!Array.isArray(entry) || typeof entry[1] !== "string") continue;
    try {
      const digits = atob(entry[1]).replace(/\D/g, "");
      if (!digits) continue;
      decoded += String.fromCharCode(parseInt(digits, 10) - k);
    } catch {
      return "";
    }
  }
  const trimmed = decoded.trim();
  if (/^https?:\/\/.+\.m3u8/i.test(trimmed)) return trimmed;
  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (typeof parsed?.src === "string" && /^https?:\/\/.+\.m3u8/i.test(parsed.src)) {
        return parsed.src;
      }
    } catch {
      // fall through to regex extract
    }
  }
  const m3u8Match = trimmed.match(/https?:\/\/[^"'\s<>]+\.m3u8(?:\?[^"'\s<>]*)?/i);
  return m3u8Match ? m3u8Match[0] : "";
}

async function resolveStreamxStreamSources(slugs = [], label, idioma, options = {}) {
  if (!Array.isArray(slugs) || slugs.length === 0 || options.signal?.aborted) return [];
  const hosts = ["https://streamxhd1.com", "https://streamxhd.com"];
  const candidates = [];

  for (const slug of slugs.slice(0, 2)) {
    for (const host of hosts) {
      candidates.push({
        host,
        pageUrl: `${host}/live1.php?stream=${encodeURIComponent(slug)}`,
      });
    }
  }

  const fetched = await Promise.allSettled(
    candidates.map(async ({ host, pageUrl }) => {
      const html = await fetchProxyText(pageUrl, `${host}/canales/`, options);
      if (!html) return null;
      const decodedUrl = decodeStreamxPlaybackUrl(html);
      if (!decodedUrl) {
        options.diagnostics?.push({
          code: "SIN_HLS",
          host: extractChannelHost(host),
          reason: `Sin flujo HLS en ${extractChannelHost(host) || host}`,
        });
        return null;
      }
      return {
        proveedorId: "streamxhd",
        proveedor: "Fútbol HD · HTML5 Directo",
        canal: label,
        tipo: "hls",
        url: `${buildHlsUrl(decodedUrl, `${host}/`)}&full=1`,
        rawUrl: decodedUrl,
        referer: `${host}/`,
        forceFullProxy: true,
        calidad: "1080p",
        idioma,
        exacto: true,
      };
    })
  );

  const uniqueCandidates = [];
  const seen = new Set();
  for (const res of fetched) {
    if (res.status !== "fulfilled" || !res.value) continue;
    if (!seen.has(res.value.rawUrl)) {
      seen.add(res.value.rawUrl);
      uniqueCandidates.push(res.value);
    }
  }

  if (uniqueCandidates.length === 0) return [];

  const probed = await Promise.allSettled(
    uniqueCandidates.slice(0, 2).map((src) => probeHlsSource(src, options))
  );
  const verified = [];
  for (const p of probed) {
    if (p.status === "fulfilled" && p.value?.verificado) {
      verified.push({
        ...p.value,
        forceFullProxy: true,
        proveedor: "Fútbol HD · HTML5 Directo",
        canal: label,
        idioma,
        exacto: true,
      });
    } else if (p.status === "fulfilled" && p.value?.probeError) {
      options.diagnostics?.push(p.value.probeError);
    }
  }
  return verified;
}

async function resolveTvf90StreamSources(slugs = [], label, idioma, options = {}) {
  if (!Array.isArray(slugs) || slugs.length === 0 || options.signal?.aborted) return [];
  const endpoints = ["5.php", "canal.php", "1.php"];
  const candidates = [];

  for (const slug of slugs.slice(0, 2)) {
    for (const ep of endpoints) {
      candidates.push(`https://tvf90.com/${ep}?stream=${encodeURIComponent(slug)}`);
    }
  }

  const fetched = await Promise.allSettled(
    candidates.map(async (pageUrl) => {
      const html = await fetchProxyText(pageUrl, "https://pelotalibretotal.org/", options);
      if (!html) return [];
      const found = extractEmbedSourcesFromHtml(
        html,
        pageUrl,
        { id: "tvf90", nombre: "Fútbol HD · Directo", origen: "https://tvf90.com", idiomaDefault: idioma },
        label,
        true
      );
      return found.filter((s) => s.tipo === "hls");
    })
  );

  const hlsList = [];
  const seen = new Set();
  for (const res of fetched) {
    if (res.status !== "fulfilled") continue;
    for (const s of res.value) {
      const key = s.rawUrl || s.url;
      if (key && !seen.has(key)) {
        seen.add(key);
        hlsList.push(s);
      }
    }
  }

  if (hlsList.length === 0) return [];

  const probed = await Promise.allSettled(
    hlsList.slice(0, 3).map((src) => probeHlsSource(src, options))
  );
  const verified = [];
  for (const p of probed) {
    if (p.status === "fulfilled" && p.value?.verificado) {
      verified.push({
        ...p.value,
        proveedor: "Fútbol HD · HTML5 Directo",
        canal: label,
        idioma,
        exacto: true,
      });
    } else if (p.status === "fulfilled" && p.value?.probeError) {
      options.diagnostics?.push(p.value.probeError);
    }
  }
  return verified;
}

async function resolveBeinTunnel(canal, options = {}) {
  const { signal = null, onRejectedHost = null } = options;
  const idioma = canal.idioma || "AR";
  const hlsSources = [];
  const iframeSources = [];
  const seenUrls = new Set();
  const diagnostics = [];
  const extractorOpts = { ...options, diagnostics };

  const pushUnique = (targetList, item) => {
    const key = item?.rawUrl || item?.url;
    if (!key || seenUrls.has(key)) return;
    seenUrls.add(key);
    targetList.push(item);
  };

  // Paso 0: Sondeo en paralelo de flujos HTML5 directos si el canal define omxxUrl
  const probeOmxx = (rawUrl, labelTag) => {
    if (!rawUrl || signal?.aborted) return Promise.resolve(null);
    const omxxRef = canal.referer || rawUrl;
    return probeHlsSource(
      {
        proveedorId: `${canal.id}-${labelTag}`,
        proveedor: `beIN · ${labelTag}`,
        canal: `${canal.nombre} · ${labelTag}`,
        tipo: "hls",
        url: `${buildHlsUrl(rawUrl, omxxRef)}&full=1`,
        rawUrl,
        referer: omxxRef,
        forceFullProxy: true,
        calidad: labelTag.includes("FHD") ? "1080p" : "720p",
        idioma,
        exacto: true,
      },
      { signal, onRejectedHost }
    );
  };

  const omxxFhdPromise = probeOmxx(canal.omxxUrl, "HTML5 FHD");
  const omxxHdPromise = probeOmxx(canal.omxxBackupUrl, "HTML5 HD Respaldo");

  // Paso 1: Sondeo en paralelo de splayerFallbacks[0] + salto dinámico (pinkshooters -> albaplayer)
  const splayerTargets = [];
  const addSplayerTarget = (url, ref) => {
    if (!url || DEAD_OR_NON_LIVE_EMBED_RE.test(url)) return;
    if (!splayerTargets.some((t) => t.url === url)) {
      splayerTargets.push({ url, ref });
    }
  };

  const fallbacks = Array.isArray(canal.splayerFallbacks) ? canal.splayerFallbacks : [];
  const primaryFallbackPromise =
    fallbacks[0] && !signal?.aborted
      ? resolveSplayerPage(fallbacks[0], "https://36.shootinggames1.com/", { ...canal, idioma }, extractorOpts)
      : Promise.resolve(null);

  const scrapePinkTargets = async () => {
    if (!canal.slug) return [];
    const foundTargets = [];
    const pinkUrl = `https://29.pinkshooters.com/${canal.slug}`;
    const pinkHtml = await fetchProxyText(pinkUrl, "https://yalla-shoot.trade/", options);
    const playerCandidates = [];

    if (pinkHtml) {
      const iframes = [...pinkHtml.matchAll(/<iframe[^>]+src=["']([^"']+)["']/gi)]
        .map((m) => m[1])
        .filter((u) => /shootinggames|albaplayer|publicvm|blogssimo/i.test(u));
      for (const u of iframes) {
        if (!isWrongBeinChannelUrl(u, canal) && !playerCandidates.some((p) => p.url === u)) {
          playerCandidates.push({ url: u, ref: pinkUrl });
        }
      }
    }

    if (playerCandidates.length === 0) {
      playerCandidates.push({
        url: `https://36.shootinggames1.com/albaplayer/${canal.slug}/`,
        ref: pinkUrl,
      });
    }

    for (const cand of playerCandidates.slice(0, 2)) {
      if (signal?.aborted) break;
      if (/\/splayer\//i.test(cand.url)) {
        if (!isWrongBeinChannelUrl(cand.url, canal)) {
          foundTargets.push({ url: cand.url, ref: cand.ref });
        }
        continue;
      }
      const albaHtml = await fetchProxyText(cand.url, cand.ref, options);
      if (!albaHtml) continue;
      const innerIframes = [...albaHtml.matchAll(/<iframe[^>]+src=["']([^"']+)["']/gi)]
        .map((m) => m[1])
        .filter((u) => u && !/albaplayer\/.*\?serv=/i.test(u) && !isWrongBeinChannelUrl(u, canal));
      for (const inner of innerIframes.slice(0, 2)) {
        foundTargets.push({ url: inner, ref: cand.url });
      }
    }
    return foundTargets;
  };

  // Paso 2: Resolver en paralelo flujos directos, respaldo splayer primario, scrape y DaddyLive
  const daddyIds = [
    canal.daddyId,
    ...(Array.isArray(canal.extraDaddyIds) ? canal.extraDaddyIds : []),
  ].filter(Boolean);

  const daddyBackupsPromise = Promise.allSettled(
    daddyIds.map((dId, idx) =>
      resolveDaddyBackupSources(dId, canal.nombre, idioma, {
        ...options,
        suffixOffset: idx * 3,
      })
    )
  ).then((parts) =>
    parts.flatMap((p) => (p.status === "fulfilled" && Array.isArray(p.value) ? p.value : []))
  );

  const resolveChainWithScrape = async () => {
    const [primaryFbRes, scraped] = await Promise.all([
      primaryFallbackPromise,
      scrapePinkTargets(),
    ]);
    const out = [];
    if (primaryFbRes) out.push(primaryFbRes);
    if (primaryFbRes?.hls?.length > 0 || signal?.aborted) {
      return out;
    }
    for (const st of scraped) addSplayerTarget(st.url, st.ref);
    for (const fb of fallbacks.slice(1)) {
      addSplayerTarget(fb, "https://36.shootinggames1.com/");
    }
    const extraTargets = splayerTargets.filter((t) => t.url !== fallbacks[0]).slice(0, 2);
    if (extraTargets.length > 0) {
      const rest = await Promise.allSettled(
        extraTargets.map((tgt) =>
          resolveSplayerPage(tgt.url, tgt.ref, { ...canal, idioma }, extractorOpts)
        )
      );
      for (const r of rest) {
        if (r.status === "fulfilled" && r.value) out.push(r.value);
      }
    }
    return out;
  };

  const [omxxFhdRes, omxxHdRes, daddyBackups, splayerResults] = await Promise.all([
    omxxFhdPromise,
    omxxHdPromise,
    daddyBackupsPromise,
    resolveChainWithScrape(),
  ]);

  if (omxxFhdRes?.verificado) {
    pushUnique(hlsSources, {
      ...omxxFhdRes,
      proveedorId: `${canal.id}-fhd`,
      proveedor: "beIN · HTML5 FHD",
      canal: canal.nombre,
      idioma,
      forceFullProxy: true,
    });
  } else if (omxxFhdRes?.probeError) {
    diagnostics.push(omxxFhdRes.probeError);
  }
  if (omxxHdRes?.verificado) {
    pushUnique(hlsSources, {
      ...omxxHdRes,
      proveedorId: `${canal.id}-hd`,
      proveedor: "beIN · HTML5 HD Respaldo",
      canal: `${canal.nombre} · Respaldo HD`,
      idioma,
      forceFullProxy: true,
    });
  } else if (omxxHdRes?.probeError) {
    diagnostics.push(omxxHdRes.probeError);
  }

  for (const val of splayerResults || []) {
    if (!val) continue;
    for (const h of val.hls || []) {
      pushUnique(hlsSources, { ...h, idioma });
    }
    if (val.iframe) {
      pushUnique(iframeSources, { ...val.iframe, idioma });
    }
  }

  const dedupedBackups = [];
  for (const b of daddyBackups || []) {
    const key = b.rawUrl || b.url;
    if (key && !seenUrls.has(key)) {
      seenUrls.add(key);
      dedupedBackups.push(b);
    }
  }

  const uniqueReasons = Array.from(
    new Set(diagnostics.map((d) => d?.reason).filter(Boolean))
  ).slice(0, 3);
  const diagText = uniqueReasons.join(" · ");
  const backups = [...dedupedBackups, ...iframeSources];

  if (hlsSources.length === 0 && diagText && backups.length > 0) {
    return backups.map((src) => ({
      ...src,
      extractorDiagnostics: diagText,
    }));
  }

  return [...hlsSources, ...backups];
}

async function resolveSpanishMulti(canal, options = {}) {
  const { signal = null, onRejectedHost = null } = options;
  const idioma = canal.idioma || "ES";
  const hlsSources = [];
  const iframeSources = [];
  const seenUrls = new Set();
  const diagnostics = [];
  const extractorOpts = { ...options, diagnostics };

  const pushUnique = (targetList, item) => {
    const key = item?.rawUrl || item?.url;
    if (!key || seenUrls.has(key)) return;
    seenUrls.add(key);
    targetList.push(item);
  };

  const probeOmxx = () =>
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

  const runExtractorsOnce = async () => {
    const [omxxRes, streamxRes, tvf90Res] = await Promise.allSettled([
      probeOmxx(),
      resolveStreamxStreamSources(canal.streamxSlugs, canal.nombre, idioma, extractorOpts),
      resolveTvf90StreamSources(canal.tvf90Slugs, canal.nombre, idioma, extractorOpts),
    ]);

    if (omxxRes?.status === "fulfilled" && omxxRes.value?.verificado) {
      pushUnique(hlsSources, {
        ...omxxRes.value,
        forceFullProxy: true,
      });
    } else if (omxxRes?.status === "fulfilled" && omxxRes.value?.probeError) {
      diagnostics.push(omxxRes.value.probeError);
    }

    if (streamxRes?.status === "fulfilled" && Array.isArray(streamxRes.value)) {
      for (const s of streamxRes.value) {
        pushUnique(hlsSources, s);
      }
    }

    if (tvf90Res?.status === "fulfilled" && Array.isArray(tvf90Res.value)) {
      for (const s of tvf90Res.value) {
        pushUnique(hlsSources, s);
      }
    }
  };

  const daddyIds = [
    canal.daddyId,
    ...(Array.isArray(canal.extraDaddyIds) ? canal.extraDaddyIds : []),
  ].filter(Boolean);

  const daddyPromise = Promise.allSettled(
    daddyIds.map((dId, idx) =>
      resolveDaddyBackupSources(dId, canal.nombre, idioma, {
        ...options,
        suffixOffset: idx * 3,
      })
    )
  ).then((parts) =>
    parts.flatMap((p) => (p.status === "fulfilled" && Array.isArray(p.value) ? p.value : []))
  );

  await runExtractorsOnce();

  // Orden obligatorio: extractor + probe -> 1 reintento del extractor si no hay HLS -> solo entonces degradar a embed/daddy
  const hasAnyExtractorInput = Boolean(
    canal.omxxUrl ||
      (Array.isArray(canal.streamxSlugs) && canal.streamxSlugs.length > 0) ||
      (Array.isArray(canal.tvf90Slugs) && canal.tvf90Slugs.length > 0)
  );
  if (hlsSources.length === 0 && hasAnyExtractorInput && !signal?.aborted) {
    diagnostics.length = 0;
    await runExtractorsOnce();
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

  const daddyRes = await Promise.resolve(daddyPromise).catch(() => []);
  if (Array.isArray(daddyRes)) {
    for (const b of daddyRes) {
      pushUnique(iframeSources, b);
    }
  }

  if (canal.footunderUrl) {
    pushUnique(iframeSources, {
      proveedorId: `${canal.id}-footunder`,
      proveedor: "FootUnder · Respaldo ES",
      canal: `${canal.nombre} · Respaldo Web`,
      tipo: "iframe",
      url: canal.footunderUrl,
      rawUrl: canal.footunderUrl,
      referer: "https://www.tarjetarojatv.center/",
      calidad: canal.calidad || "1080p",
      idioma,
      verificado: true,
      exacto: true,
    });
  }

  const uniqueReasons = Array.from(
    new Set(diagnostics.map((d) => d?.reason).filter(Boolean))
  ).slice(0, 3);
  const diagText = uniqueReasons.join(" · ");

  if (hlsSources.length === 0 && diagText && iframeSources.length > 0) {
    return iframeSources.map((src) => ({
      ...src,
      extractorDiagnostics: diagText,
    }));
  }

  return [...hlsSources, ...iframeSources];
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

  sources.push({
    proveedorId: `${canal.id}-iframe`,
    proveedor: "SNRT Player Oficial",
    canal: `${canal.nombre} · Player Oficial`,
    tipo: "iframe",
    url: playerUrl,
    rawUrl: playerUrl,
    referer: "https://snrtlive.ma/",
    directEmbed: true,
    calidad: canal.calidad || "1080p",
    idioma: canal.idioma || "AR",
    verificado: true,
    exacto: true,
  });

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

async function resolveRestreamChannel(canal, options = {}) {
  const videoId = canal.restreamVideoId;
  if (!videoId) return [];
  const apiUrl = `https://player-backend.restream.io/public/videos/${videoId}`;
  const refUrl = canal.restreamEmbedUrl || "https://player.restream.io/";
  const sources = [];

  const jsonText = await fetchProxyText(apiUrl, refUrl, options);
  if (jsonText) {
    try {
      const parsed = JSON.parse(jsonText);
      const hlsCandidates = [parsed?.videoUrlHls, parsed?.backupVideoUrlHls].filter(
        (u) => typeof u === "string" && /^https?:\/\/.+\.m3u8/i.test(u)
      );
      hlsCandidates.forEach((hlsUrl, idx) => {
        sources.push({
          proveedorId: idx === 0 ? canal.id : `${canal.id}-bk-${idx}`,
          proveedor: idx === 0 ? "Tele Maroc · HTML5 FHD" : "Tele Maroc · Respaldo HLS",
          canal: idx === 0 ? canal.nombre : `${canal.nombre} · Respaldo`,
          tipo: "hls",
          url: `${buildHlsUrl(hlsUrl, refUrl)}&full=1`,
          rawUrl: hlsUrl,
          referer: refUrl,
          forceFullProxy: true,
          calidad: canal.calidad || "1080p",
          idioma: canal.idioma || "AR",
          verificado: true,
          exacto: true,
        });
      });
    } catch {
      // mantener respaldo iframe
    }
  }

  if (canal.restreamEmbedUrl) {
    sources.push({
      proveedorId: `${canal.id}-embed`,
      proveedor: "Tele Maroc · Player Oficial",
      canal: `${canal.nombre} · Player Web`,
      tipo: "iframe",
      url: canal.restreamEmbedUrl,
      rawUrl: canal.restreamEmbedUrl,
      referer: "https://www.telemaroc.tv/",
      directEmbed: true,
      calidad: canal.calidad || "1080p",
      idioma: canal.idioma || "AR",
      verificado: true,
      exacto: true,
    });
  }

  return sources;
}

export function getChannelDefaultRefUrl(canal) {
  if (!canal) return "";
  if (canal.m3u8Url) return canal.m3u8Url;
  if (canal.omxxUrl) return canal.omxxUrl;
  if (canal.restreamEmbedUrl) return canal.restreamEmbedUrl;
  if (canal.easyBroadcastId) {
    return `https://snrt.player.easybroadcast.io/events/${canal.easyBroadcastId}`;
  }
  if (canal.slug) return `https://29.pinkshooters.com/${canal.slug}`;
  if (Array.isArray(canal.streamxSlugs) && canal.streamxSlugs.length > 0) {
    return `https://streamxhd1.com/live1.php?stream=${canal.streamxSlugs[0]}`;
  }
  if (Array.isArray(canal.tvf90Slugs) && canal.tvf90Slugs.length > 0) {
    return `https://tvf90.com/5.php?stream=${canal.tvf90Slugs[0]}`;
  }
  if (canal.daddyId) return `https://dlstreams.pk/watch.php?id=${canal.daddyId}`;
  return "";
}

export function applyChannelOverride(canal, override) {
  if (!canal || !override) return canal;
  return {
    ...canal,
    paused: Boolean(override.paused),
    customUrl: typeof override.customUrl === "string" ? override.customUrl.trim() : "",
    playMode: override.playMode || "auto",
  };
}

export function applyChannelOverridesToList(channels = [], overridesMap = {}) {
  return channels.map((c) => applyChannelOverride(c, overridesMap?.[c.id]));
}

export function filterActiveChannels(channels = [], overridesMap = {}) {
  return applyChannelOverridesToList(channels, overridesMap).filter((c) => !c.paused);
}

const relayHealthCache = new Map();
const RELAY_HEALTH_TTL_MS = 15000;

export async function checkRelayHealth(baseUrl, signal = null) {
  const cleanBase = String(baseUrl || "").trim().replace(/\/+$/, "");
  if (!/^https?:\/\/.+/i.test(cleanBase)) {
    return { ok: false, code: "SIN_URL", host: "", reason: "VITE_RELAY_BASE no configurada" };
  }
  const host = extractChannelHost(cleanBase);
  const cached = relayHealthCache.get(cleanBase);
  if (cached && Date.now() - cached.ts < RELAY_HEALTH_TTL_MS) {
    return cached.result;
  }

  try {
    const resp = await fetchWithTimeout(`${cleanBase}/health`, { mode: "cors" }, 2500, signal);
    const result =
      resp.status === 200
        ? { ok: true, code: 200, host, reason: "" }
        : {
            ok: false,
            code: resp.status,
            host,
            reason: `Relay ${host}/health devolvió HTTP ${resp.status}`,
          };
    relayHealthCache.set(cleanBase, { ts: Date.now(), result });
    return result;
  } catch (err) {
    if (signal?.aborted) {
      return { ok: false, code: "ABORTED", host, reason: "Comprobación cancelada" };
    }
    const isTimeout = err?.name === "AbortError";
    const result = {
      ok: false,
      code: isTimeout ? "TIMEOUT" : "CORS/RED",
      host,
      reason: isTimeout
        ? `Timeout (2.5 s) en ${host}/health`
        : `Sin respuesta o CORS bloqueado en ${host}/health`,
    };
    relayHealthCache.set(cleanBase, { ts: Date.now(), result });
    return result;
  }
}

export function getGlobalRelayBaseUrl() {
  const raw =
    typeof import.meta !== "undefined" && import.meta.env
      ? String(import.meta.env.VITE_RELAY_BASE || "")
      : "";
  const cleaned = raw.trim().replace(/\/+$/, "");
  return /^https?:\/\/.+/i.test(cleaned) ? cleaned : "";
}

export function getRelayBaseUrl(override = null) {
  const custom =
    override && override.playMode === "relay" && typeof override.customUrl === "string"
      ? override.customUrl.trim().replace(/\/+$/, "")
      : "";
  if (/^https?:\/\/.+/i.test(custom)) {
    return custom;
  }
  return getGlobalRelayBaseUrl();
}

function buildRelayMasterUrl(baseUrl, channelId) {
  const cleanBase = String(baseUrl || "").trim().replace(/\/+$/, "");
  if (!/^https?:\/\/.+/i.test(cleanBase) || !channelId) return "";
  if (/\/master\.m3u8(?:\?|$|#)/i.test(cleanBase)) {
    return cleanBase;
  }
  return `${cleanBase}/c/${encodeURIComponent(channelId)}/master.m3u8`;
}

export function buildRelaySource(canal, baseUrl) {
  const masterUrl = buildRelayMasterUrl(baseUrl, canal?.id);
  if (!masterUrl) return null;
  return {
    proveedorId: `${canal.id}-relay`,
    proveedor: "Relay Externo · HLS",
    canal: canal.nombre,
    tipo: "hls",
    url: masterUrl,
    rawUrl: masterUrl,
    referer: masterUrl,
    directPlay: true,
    forceFullProxy: false,
    calidad: canal.calidad || "1080p",
    idioma: canal.idioma || "AR",
    verificado: true,
    exacto: true,
    isRelay: true,
  };
}

function resolveCustomChannelSources(canal) {
  const mode = canal?.playMode || "auto";
  if (mode === "relay") {
    const relayBase = getRelayBaseUrl(canal);
    const relaySrc = relayBase ? buildRelaySource(canal, relayBase) : null;
    return relaySrc ? [relaySrc] : [];
  }

  const url = String(canal?.customUrl || "").trim();
  if (!/^https?:\/\/.+/i.test(url)) return [];
  const idioma = canal.idioma || "ES";
  const calidad = canal.calidad || "1080p";
  const isHttps = /^https:\/\//i.test(url);
  const isM3u8 = /\.m3u8(\?|$|#)/i.test(url);
  const isHtml5Video = /\.(?:mp4|webm)(\?|$|#)/i.test(url);

  if (mode === "hls-direct") {
    return [
      {
        proveedorId: `${canal.id}-custom-hls-direct`,
        proveedor: "Enlace Propietario · Directo",
        canal: canal.nombre,
        tipo: "hls",
        url,
        rawUrl: url,
        referer: url,
        directPlay: isHttps,
        forceFullProxy: !isHttps,
        calidad,
        idioma,
        verificado: true,
        exacto: true,
      },
    ];
  }

  if (mode === "hls-proxy") {
    return [
      {
        proveedorId: `${canal.id}-custom-hls-proxy`,
        proveedor: "Enlace Propietario · Proxy HLS",
        canal: canal.nombre,
        tipo: "hls",
        url: `${buildHlsUrl(url, url)}&full=1`,
        rawUrl: url,
        referer: url,
        directPlay: false,
        forceFullProxy: true,
        calidad,
        idioma,
        verificado: true,
        exacto: true,
      },
    ];
  }

  if (mode === "iframe-direct") {
    return [
      {
        proveedorId: `${canal.id}-custom-iframe-direct`,
        proveedor: "Enlace Propietario · Web Directa",
        canal: canal.nombre,
        tipo: "iframe",
        url,
        rawUrl: url,
        referer: url,
        directEmbed: true,
        calidad,
        idioma,
        verificado: true,
        exacto: true,
      },
    ];
  }

  if (mode === "iframe-proxy") {
    return [
      {
        proveedorId: `${canal.id}-custom-iframe-proxy`,
        proveedor: "Enlace Propietario · Túnel Proxy",
        canal: canal.nombre,
        tipo: "iframe",
        url,
        rawUrl: url,
        referer: url,
        directEmbed: false,
        calidad,
        idioma,
        verificado: true,
        exacto: true,
      },
    ];
  }

  // Modo automático
  if (isHtml5Video) {
    return [
      {
        proveedorId: `${canal.id}-custom-mp4`,
        proveedor: "Enlace Propietario · Vídeo Directo",
        canal: canal.nombre,
        tipo: "html5",
        url: isHttps ? url : buildProxyUrl(url, url),
        rawUrl: url,
        referer: url,
        calidad,
        idioma,
        verificado: true,
        exacto: true,
      },
    ];
  }

  if (isM3u8) {
    const list = [];
    if (isHttps) {
      list.push({
        proveedorId: `${canal.id}-custom-hls`,
        proveedor: "Enlace Propietario · HLS Directo",
        canal: canal.nombre,
        tipo: "hls",
        url,
        rawUrl: url,
        referer: url,
        directPlay: true,
        forceFullProxy: false,
        calidad,
        idioma,
        verificado: true,
        exacto: true,
      });
    }
    list.push({
      proveedorId: `${canal.id}-custom-hls-bk`,
      proveedor: "Enlace Propietario · HLS Proxy",
      canal: `${canal.nombre} · Respaldo Proxy`,
      tipo: "hls",
      url: `${buildHlsUrl(url, url)}&full=1`,
      rawUrl: url,
      referer: url,
      directPlay: false,
      forceFullProxy: true,
      calidad,
      idioma,
      verificado: true,
      exacto: true,
    });
    return list;
  }

  return [
    {
      proveedorId: `${canal.id}-custom-web`,
      proveedor: "Enlace Propietario · Web",
      canal: canal.nombre,
      tipo: "iframe",
      url,
      rawUrl: url,
      referer: url,
      directEmbed: true,
      calidad,
      idioma,
      verificado: true,
      exacto: true,
    },
  ];
}

export async function resolverCanalTv24(canal, options = {}) {
  if (!canal) return [];
  const override = options.overrides?.[canal.id];
  const effectiveCanal = override ? applyChannelOverride(canal, override) : canal;

  if (effectiveCanal.paused) {
    return [];
  }

  let relayHealthError = null;
  let checkedRelayUrl = "";

  if (effectiveCanal.playMode === "relay") {
    const relayBase = getRelayBaseUrl(effectiveCanal);
    if (relayBase) {
      checkedRelayUrl = relayBase;
      const health = await checkRelayHealth(relayBase, options.signal);
      if (health.ok) {
        const relaySrc = buildRelaySource(effectiveCanal, relayBase);
        if (relaySrc) return [relaySrc];
      } else {
        relayHealthError = health;
      }
    }
  } else if (effectiveCanal.customUrl) {
    const customSources = resolveCustomChannelSources(effectiveCanal);
    if (customSources.length > 0) {
      return customSources;
    }
  }

  if (effectiveCanal.requiresRelay) {
    const globalRelay = getGlobalRelayBaseUrl();
    if (globalRelay && globalRelay !== checkedRelayUrl) {
      const health = await checkRelayHealth(globalRelay, options.signal);
      if (health.ok) {
        const relaySrc = buildRelaySource(effectiveCanal, globalRelay);
        if (relaySrc) return [relaySrc];
      } else if (!relayHealthError) {
        relayHealthError = health;
      }
    }
  }

  const withRelayDiag = (list) =>
    relayHealthError && Array.isArray(list) && list.length > 0
      ? list.map((item) => ({ ...item, relayHealthError }))
      : list;

  if (effectiveCanal.tipo === "snrt-easybroadcast") {
    return withRelayDiag(await resolveSnrtEasyBroadcast(effectiveCanal, options));
  }
  if (effectiveCanal.tipo === "restream") {
    return withRelayDiag(await resolveRestreamChannel(effectiveCanal, options));
  }
  if (effectiveCanal.tipo === "hls" && effectiveCanal.m3u8Url) {
    const entries = [
      {
        url: effectiveCanal.m3u8Url,
        label: effectiveCanal.nombre,
        forceFullProxy: effectiveCanal.forceFullProxy,
        directPlay: effectiveCanal.directPlay,
      },
      ...(effectiveCanal.backupM3u8Urls || []),
    ];
    const primarySources = entries.map((entry, idx) => {
      const canDirectPlay = Boolean(
        (entry.directPlay ?? effectiveCanal.directPlay) && /^https:\/\//i.test(entry.url)
      );
      const needsFull =
        !canDirectPlay && Boolean(entry.forceFullProxy || /^http:\/\//i.test(entry.url));
      const ref = entry.referer ?? effectiveCanal.referer ?? entry.url;
      return {
        proveedorId: idx === 0 ? effectiveCanal.id : `${effectiveCanal.id}-bk-${idx}`,
        proveedor: idx === 0 ? "Canales TV 24/7" : "Canales TV · Respaldo",
        canal: entry.label || effectiveCanal.nombre,
        tipo: "hls",
        url: canDirectPlay
          ? entry.url
          : `${buildHlsUrl(entry.url, ref)}${needsFull ? "&full=1" : ""}`,
        rawUrl: entry.url,
        referer: ref,
        directPlay: canDirectPlay,
        forceFullProxy: needsFull,
        calidad: effectiveCanal.calidad || "1080p",
        idioma: effectiveCanal.idioma || "ES",
        verificado: true,
        exacto: true,
      };
    });
    const extraBackups = [];
    if (effectiveCanal.backupSnrtId) {
      const snrtBackups = await resolveSnrtEasyBroadcast(
        { ...effectiveCanal, easyBroadcastId: effectiveCanal.backupSnrtId, backupM3u8Url: "" },
        options
      );
      extraBackups.push(...snrtBackups);
    }
    const daddyIds = [
      effectiveCanal.daddyId,
      ...(Array.isArray(effectiveCanal.extraDaddyIds) ? effectiveCanal.extraDaddyIds : []),
    ].filter(Boolean);
    if (daddyIds.length > 0) {
      const daddyRes = await Promise.allSettled(
        daddyIds.map((dId, idx) =>
          resolveDaddyBackupSources(dId, effectiveCanal.nombre, effectiveCanal.idioma || "EN", {
            ...options,
            suffixOffset: idx * 3,
          })
        )
      );
      for (const part of daddyRes) {
        if (part.status === "fulfilled" && Array.isArray(part.value)) {
          extraBackups.push(...part.value);
        }
      }
    }
    return withRelayDiag([...primarySources, ...extraBackups]);
  }

  if (effectiveCanal.tipo === "bein-tunnel") {
    return withRelayDiag(await resolveBeinTunnel(effectiveCanal, options));
  }

  if (effectiveCanal.tipo === "es-multi") {
    return withRelayDiag(await resolveSpanishMulti(effectiveCanal, options));
  }

  return [];
}
