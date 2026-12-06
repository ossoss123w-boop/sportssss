import { createDirectHlsSource } from "./_extractor.js";

const CHANNELS_ES = [
  {
    canal: "beIN SPORTS XTRA en Español",
    url: "https://dc1644a9jazgj.cloudfront.net/beIN_Sports_Xtra_Espanol.m3u8",
    calidad: "1080p",
    deportes: ["Futbol", "Motor", "MMA", "Tenis", "Baloncesto"],
  },
  {
    canal: "ESPN Colombia FHD",
    url: "http://181.78.211.244:8005/play/a08q/index.m3u8",
    calidad: "1080p",
    deportes: ["Futbol", "Baloncesto", "NFL", "Tenis", "MMA", "Motor", "Golf"],
  },
  {
    canal: "DSports Uruguay Premium FHD",
    url: "http://186.33.57.100:8000/play/a2o3/index.m3u8",
    calidad: "1080p",
    deportes: ["Futbol", "Baloncesto", "Tenis"],
  },
  {
    canal: "ESPN 2 Colombia FHD",
    url: "http://38.211.118.56:50002/play/a0fa/index.m3u8",
    calidad: "1080p",
    deportes: ["Futbol", "Baloncesto", "Tenis", "NFL", "MMA"],
  },
  {
    canal: "TyC Sports FHD",
    url: "https://amg26268-amg26268c14-freelivesports-emea-10267.playouts.now.amagi.tv/ts-us-e2-n2/playlist/amg26268-sportsstudio-tycsports-freelivesportsemea/playlist.m3u8",
    calidad: "1080p",
    deportes: ["Futbol", "Baloncesto", "Tenis", "MMA"],
  },
  {
    canal: "Entel Gol+ FHD",
    url: "http://186.33.57.100:8000/play/a2il/index.m3u8",
    calidad: "1080p",
    deportes: ["Futbol"],
  },
  {
    canal: "ESPN 4 Latinoamérica FHD",
    url: "http://181.78.197.59:8000/play/a07n/index.m3u8",
    calidad: "1080p",
    deportes: ["Futbol", "Motor", "Rugby", "NFL"],
  },
  {
    canal: "ESPN 5 Latinoamérica FHD",
    url: "http://181.78.12.119:16123/play/ch19/index.m3u8",
    calidad: "1080p",
    deportes: ["Futbol", "Baloncesto", "Tenis", "Ciclismo"],
  },
  {
    canal: "Red Bull TV Español FHD",
    url: "https://886bd3fbc782459f8de7555d32d7e9ce.mediatailor.us-west-2.amazonaws.com/v1/master/ba62fe743df0fe93366eba3a257d792884136c7f/LINEAR-957-WORBLATAMESFAST-WHALETVPLUS/957/whaletvplus/hls/master/playlist.m3u8",
    calidad: "1080p",
    deportes: ["Motor", "Ciclismo", "MMA"],
  },
  {
    canal: "Fox Deportes HD",
    url: "https://live-manifest.production-public.tubi.io/live/d906efca-1302-4e29-b0d9-9a1d7a305d69/playlist.m3u8",
    calidad: "720p",
    deportes: ["Futbol", "NFL", "MMA", "Motor"],
  },
  {
    canal: "Fox Sports HD",
    url: "http://45.184.109.10/live/69393EAE6ADBC65A68F942022362A202/1552.m3u8",
    calidad: "720p",
    deportes: ["Futbol", "Motor", "MMA", "NFL"],
  },
  {
    canal: "FIFA+ Spain HD",
    url: "https://d63fabad.wurl.com/master/f36d25e7e52f1ba8d7e56eb859c636563214f541/UmFrdXRlblRWLWVzX0ZJRkFQbHVzU3BhbmlzaF9ITFM/playlist.m3u8",
    calidad: "720p",
    deportes: ["Futbol"],
  },
  {
    canal: "Esport3 Originals FHD",
    url: "https://directes-tv-int.3catdirectes.cat/live-content/esport3-hls/master.m3u8",
    calidad: "1080p",
    deportes: ["Futbol", "Baloncesto", "Ciclismo", "Motor"],
  },
];

const provider = {
  id: "teledeporte-hd",
  nombre: "Canales Deportes 1080p (ES)",
  deportes: ["Futbol", "Motor", "Baloncesto", "NFL", "Tenis", "MMA", "Ciclismo", "Rugby", "Golf"],
  origen: "https://futbollibrehoy.org",
  idiomaDefault: "ES",
  buildSearchHurl() {
    return "https://pelotalibretotal.org/";
  },
  async buscar(evento) {
    const dep = evento?.deporte || "Futbol";
    const matched = CHANNELS_ES.filter((c) => c.deportes.includes(dep));
    const pool = matched.length > 0 ? matched : CHANNELS_ES.slice(0, 6);
    return pool.slice(0, 8).map((c) =>
      createDirectHlsSource({
        providerMeta: this,
        m3u8Url: c.url,
        referer: c.url,
        canal: c.canal,
        calidad: c.calidad,
        idioma: "ES",
      })
    );
  },
};

export default provider;
