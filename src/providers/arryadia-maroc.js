import { createDirectHlsSource } from "./_extractor.js";

const CHANNELS_AR = [
  {
    canal: "Arryadia HD (Marruecos · Botola Pro)",
    url: "http://149.100.11.252:8000/play/a065/index.m3u8",
    calidad: "720p",
    deportes: ["Futbol", "Baloncesto", "Tenis", "Ciclismo"],
    moroccoPriority: true,
  },
  {
    canal: "KTV Sport FHD (Árabe)",
    url: "https://kwtspta.cdn.mangomolo.com/sp/smil:sp.stream.smil/chunklist.m3u8",
    calidad: "1080p",
    deportes: ["Futbol", "Baloncesto", "Tenis", "MMA"],
  },
  {
    canal: "KTV Sport Plus FHD (Árabe)",
    url: "https://kwtsplta.cdn.mangomolo.com/spl/smil:spl.stream.smil/chunklist.m3u8",
    calidad: "1080p",
    deportes: ["Futbol", "Baloncesto", "Motor"],
  },
  {
    canal: "Oman Sports TV FHD (Árabe)",
    url: "https://partneta.cdn.mgmlcdn.com/omsport/smil:omsport.stream.smil/chunklist.m3u8",
    calidad: "1080p",
    deportes: ["Futbol", "Motor", "Baloncesto"],
  },
  {
    canal: "Al Iraqia Sport HD (Árabe)",
    url: "https://imn-live.esite-lab.com/hls/iraqia-sports-1.m3u8",
    calidad: "720p",
    deportes: ["Futbol", "MMA"],
  },
  {
    canal: "Bahrain Sports 1 HD (Árabe)",
    url: "https://5c7b683162943.streamlock.net/live/ngrp:sportsone_all/playlist.m3u8",
    calidad: "720p",
    deportes: ["Futbol", "Motor", "Baloncesto"],
  },
  {
    canal: "Bahrain Sports 2 HD (Árabe)",
    url: "https://5c7b683162943.streamlock.net/live/ngrp:bahrainsportstwo_all/playlist.m3u8",
    calidad: "720p",
    deportes: ["Futbol", "Tenis", "Motor"],
  },
];

const provider = {
  id: "arryadia-maroc",
  nombre: "Arryadia & Arab TV FHD (AR)",
  deportes: ["Futbol", "Baloncesto", "Motor", "Tenis", "MMA", "Ciclismo"],
  origen: "https://snrtlive.ma",
  idiomaDefault: "AR",
  buildSearchHurl() {
    return "https://snrtlive.ma/ar";
  },
  async buscar(evento) {
    const dep = evento?.deporte || "Futbol";
    const liga = (evento?.liga || "").toLowerCase();
    const esMarruecos = /botola|marruecos|caf|wydad|raja|berkane|far/.test(
      `${liga} ${evento?.local || ""} ${evento?.visitante || ""}`.toLowerCase()
    );

    const matched = CHANNELS_AR.filter((c) => c.deportes.includes(dep));
    const ordered = [...(matched.length ? matched : CHANNELS_AR)].sort((a, b) => {
      if (esMarruecos) {
        return (b.moroccoPriority ? 1 : 0) - (a.moroccoPriority ? 1 : 0);
      }
      return 0;
    });

    return ordered.map((c) =>
      createDirectHlsSource({
        providerMeta: this,
        m3u8Url: c.url,
        referer: c.url,
        canal: c.canal,
        calidad: c.calidad,
        idioma: "AR",
      })
    );
  },
};

export default provider;
