import { buildHlsUrl, buildProxyUrl } from "../providers/_extractor.js";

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
    id: "tv-bein-hd1-ar",
    nombre: "beIN Sports HD 1 (Árabe)",
    idioma: "AR",
    categoria: "beIN Arabia",
    calidad: "1080p",
    tipo: "albaplayer",
    albaUrl: "https://1.shootinggames1.com/albaplayer/bein-sports-hd-1/?serv=1",
  },
  {
    id: "tv-bein-hd2-ar",
    nombre: "beIN Sports HD 2 (Árabe)",
    idioma: "AR",
    categoria: "beIN Arabia",
    calidad: "1080p",
    tipo: "albaplayer",
    albaUrl: "https://1.shootinggames1.com/albaplayer/bein-sports-hd-2/?serv=1",
  },
  {
    id: "tv-bein-hd3-ar",
    nombre: "beIN Sports HD 3 (Árabe)",
    idioma: "AR",
    categoria: "beIN Arabia",
    calidad: "1080p",
    tipo: "albaplayer",
    albaUrl: "https://1.shootinggames1.com/albaplayer/bein-sports-hd-3/?serv=2",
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

export async function resolverCanalTv24(canal) {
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

  if (canal.tipo === "albaplayer" && canal.albaUrl) {
    try {
      const resp = await fetch(buildProxyUrl(canal.albaUrl, "https://1.shootinggames1.com/"));
      if (!resp.ok) return [];
      const html = await resp.text();
      const ifr = [...html.matchAll(/<iframe[^>]+src=["']([^"']+)["']/gi)]
        .map((m) => m[1])
        .find((u) => !u.includes("albaplayer"));
      if (!ifr) return [];

      if (ifr.includes("blogssimo.blogspot.com")) {
        const bResp = await fetch(buildProxyUrl(ifr, canal.albaUrl));
        if (bResp.ok) {
          const bHtml = await bResp.text();
          const m3u8 = bHtml.match(/["'](https?:\/\/[^"'\s<>]+\.m3u8(?:\?[^"'\s<>]*)?)["']/i)?.[1];
          if (m3u8) {
            return [
              {
                proveedorId: canal.id,
                proveedor: "beIN Arabia",
                canal: canal.nombre,
                tipo: "hls",
                url: buildHlsUrl(m3u8, ifr),
                rawUrl: m3u8,
                referer: ifr,
                calidad: canal.calidad || "1080p",
                idioma: "AR",
                verificado: false,
                exacto: true,
              },
            ];
          }
        }
      }

      return [
        {
          proveedorId: canal.id,
          proveedor: "beIN Arabia",
          canal: canal.nombre,
          tipo: "iframe",
          url: ifr,
          rawUrl: ifr,
          referer: canal.albaUrl,
          calidad: "HD",
          idioma: "AR",
          verificado: false,
          exacto: true,
        },
      ];
    } catch {
      return [];
    }
  }

  return [];
}
