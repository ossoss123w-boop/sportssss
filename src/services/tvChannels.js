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
  { num: 1, daddyId: "91", altSplayer: ["san.publicvm.com", "xiteme3311.publicvm.com"] },
  { num: 2, daddyId: "92", altSplayer: ["san.publicvm.com", "xiteme3311.publicvm.com"] },
  { num: 3, daddyId: "93", altSplayer: ["san.publicvm.com", "xiteme3311.publicvm.com"] },
  { num: 4, daddyId: "94", altSplayer: ["san.publicvm.com", "xiteme3311.publicvm.com"] },
  { num: 5, daddyId: "95", altSplayer: ["san.publicvm.com", "xiteme3311.publicvm.com"] },
  { num: 6, daddyId: "96", altSplayer: ["xiteme3311.publicvm.com", "san.publicvm.com"], livePathNum: 5 },
  { num: 7, daddyId: "97", altSplayer: ["san.publicvm.com", "xiteme3311.publicvm.com"] },
  { num: 8, daddyId: "98", altSplayer: ["san.publicvm.com", "xiteme3311.publicvm.com"] },
  { num: 9, daddyId: "99", altSplayer: ["papsess.publicvm.com", "san.publicvm.com"], livePathNum: 1 },
].map(({ num, daddyId, altSplayer, livePathNum }) => ({
  id: `tv-bein-hd${num}-ar`,
  nombre: `beIN Sports HD ${num} (Árabe)`,
  idioma: "AR",
  categoria: "beIN Sports Arabia",
  calidad: "1080p",
  tipo: "bein-tunnel",
  slug: `bein-sports-hd-${num}`,
  daddyId,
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
    splayerFallbacks: [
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
    splayerFallbacks: [
      "https://papsess.publicvm.com/splayer/Live2.php",
      "https://san.publicvm.com/splayer/Live1.php",
    ],
  },
];

export const TV_CHANNELS_24_7 = [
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
    id: "tv-realmadrid-es",
    nombre: "Real Madrid TV Español FHD",
    idioma: "ES",
    categoria: "Fútbol y Club Oficial",
    calidad: "1080p",
    tipo: "hls",
    m3u8Url: "https://rmtv.akamaized.net/hls/live/2043153/rmtv-es-web/master.m3u8",
  },
  {
    id: "tv-tyc-sports-es",
    nombre: "TyC Sports FHD",
    idioma: "ES",
    categoria: "Fútbol y Polideportivo",
    calidad: "1080p",
    tipo: "hls",
    m3u8Url:
      "https://amg26268-amg26268c14-freelivesports-emea-10267.playouts.now.amagi.tv/ts-us-e2-n2/playlist/amg26268-sportsstudio-tycsports-freelivesportsemea/playlist.m3u8",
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
  ...BEIN_ARABIC_CHANNELS,
  ...BEIN_XTRA_ARABIC_CHANNELS,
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
  const html = await fetchProxyText(splayerUrl, referer, options);
  if (!html) return { hls: [], iframe: null };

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
        proveedor: "beIN Arabia · Túnel Directo",
        canal: canal.nombre,
        idioma: "AR",
      });
    }
  }

  return {
    hls: verifiedHls,
    iframe: {
      proveedorId: canal.id,
      proveedor: "beIN Arabia · Túnel Proxy",
      canal: canal.nombre,
      tipo: "iframe",
      url: splayerUrl,
      rawUrl: splayerUrl,
      referer,
      calidad: canal.calidad || "1080p",
      idioma: "AR",
      verificado: false,
      exacto: true,
    },
  };
}

async function resolveBeinTunnel(canal, options = {}) {
  const { signal = null, onRejectedHost = null } = options;
  const hlsSources = [];
  const iframeSources = [];
  const seenUrls = new Set();

  const pushUnique = (targetList, item) => {
    const key = item?.rawUrl || item?.url;
    if (!key || seenUrls.has(key)) return;
    seenUrls.add(key);
    targetList.push(item);
  };

  // Paso 1: Salto dinámico en directo (pinkshooters -> shootinggames1/albaplayer -> splayer/blogssimo)
  const pinkUrl = `https://29.pinkshooters.com/${canal.slug}`;
  const pinkHtml = await fetchProxyText(pinkUrl, "https://yalla-shoot.trade/", options);

  const playerCandidates = [];
  if (pinkHtml) {
    const iframes = [...pinkHtml.matchAll(/<iframe[^>]+src=["']([^"']+)["']/gi)]
      .map((m) => m[1])
      .filter((u) => /shootinggames|albaplayer|publicvm|blogssimo/i.test(u));
    for (const u of iframes) {
      if (!playerCandidates.some((p) => p.url === u)) {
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

  const splayerTargets = [];
  for (const cand of playerCandidates.slice(0, 2)) {
    if (signal?.aborted) break;
    if (/\/splayer\//i.test(cand.url)) {
      splayerTargets.push(cand);
      continue;
    }
    const albaHtml = await fetchProxyText(cand.url, cand.ref, options);
    if (!albaHtml) continue;
    const innerIframes = [...albaHtml.matchAll(/<iframe[^>]+src=["']([^"']+)["']/gi)]
      .map((m) => m[1])
      .filter((u) => u && !u.includes("albaplayer"));
    for (const inner of innerIframes.slice(0, 2)) {
      splayerTargets.push({ url: inner, ref: cand.url });
    }
  }

  // Añadir nodos splayer verificados de respaldo (por si albaplayer devuelve 403)
  for (const fb of canal.splayerFallbacks || []) {
    if (!splayerTargets.some((t) => t.url === fb)) {
      splayerTargets.push({ url: fb, ref: "https://35.shootinggames1.com/" });
    }
  }

  // Paso 2: Resolver splayer en paralelo y verificar .m3u8 activos antes de promover
  const resolvedList = await Promise.allSettled(
    splayerTargets
      .slice(0, 3)
      .map((tgt) => resolveSplayerPage(tgt.url, tgt.ref, canal, { signal, onRejectedHost }))
  );

  for (const res of resolvedList) {
    if (res.status !== "fulfilled" || !res.value) continue;
    for (const h of res.value.hls) {
      pushUnique(hlsSources, h);
    }
    if (res.value.iframe) {
      pushUnique(iframeSources, res.value.iframe);
    }
  }

  // Paso 3: Respaldo DaddyLive (dembed.st) desenvuelto desde thedaddy.pk
  const backupSources = [];
  if (canal.daddyId && !signal?.aborted) {
    const watchUrl = `https://thedaddy.pk/watch.php?id=${canal.daddyId}`;
    let daddyEmbed = `https://dembed.st/premiumtv/daddy.php?id=${canal.daddyId}`;
    const watchHtml = await fetchProxyText(watchUrl, "https://thedaddy.pk/", options);
    if (watchHtml) {
      const m = watchHtml.match(/<iframe[^>]+src=["']([^"']+)["']/i);
      if (m && m[1]) {
        try {
          daddyEmbed = new URL(m[1], watchUrl).toString();
        } catch {
          // mantener dembed.st
        }
      }
    }
    pushUnique(backupSources, {
      proveedorId: "daddylive",
      proveedor: "DaddyLive HD (Respaldo)",
      canal: `${canal.nombre} · Respaldo`,
      tipo: "iframe",
      url: daddyEmbed,
      rawUrl: daddyEmbed,
      referer: watchUrl,
      calidad: "1080p",
      idioma: "AR",
      verificado: false,
      exacto: true,
    });
  }

  return [...hlsSources, ...iframeSources, ...backupSources];
}

export async function resolverCanalTv24(canal, options = {}) {
  if (!canal) return [];
  if (canal.tipo === "hls" && canal.m3u8Url) {
    return [
      {
        proveedorId: canal.id,
        proveedor: "Canales TV 24/7",
        canal: canal.nombre,
        tipo: "hls",
        url: buildHlsUrl(canal.m3u8Url, canal.m3u8Url),
        rawUrl: canal.m3u8Url,
        referer: canal.m3u8Url,
        calidad: canal.calidad || "1080p",
        idioma: canal.idioma || "ES",
        verificado: true,
        exacto: true,
      },
    ];
  }

  if (canal.tipo === "bein-tunnel") {
    return resolveBeinTunnel(canal, options);
  }

  return [];
}
