import {
  buildProxyUrl,
  createDirectHlsSource,
  extractEmbedSourcesFromHtml,
} from "./_extractor.js";

const BEIN_CHANNELS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

const provider = {
  id: "bein-arabia-hd",
  nombre: "beIN Sports Arabia FHD (AR)",
  deportes: ["Futbol", "Baloncesto", "Tenis", "MMA", "Motor"],
  origen: "https://1.shootinggames1.com",
  idiomaDefault: "AR",
  buildSearchHurl() {
    return "https://yalla-shoot.trade/matches-today/";
  },
  async buscar(evento) {
    const liga = (evento?.liga || "").toLowerCase();
    // Prioritize beIN HD channels most likely carrying major leagues or Arabic matches
    const channelOrder = /champions|laliga|premier|botola|caf/.test(liga)
      ? [1, 2, 3, 4, 5, 6, 7, 8, 9]
      : [1, 2, 4, 5, 6, 3, 7, 8, 9];

    const out = [];
    const seen = new Set();

    const probeChannel = async (num) => {
      const albaUrl = `https://1.shootinggames1.com/albaplayer/bein-sports-hd-${num}/?serv=1`;
      try {
        const resp = await fetch(buildProxyUrl(albaUrl, this.origen));
        if (!resp.ok) return;
        const html = await resp.text();
        const iframeMatches = [...html.matchAll(/<iframe[^>]+src=["']([^"']+)["']/gi)].map(
          (m) => m[1]
        );
        for (const ifr of iframeMatches) {
          if (ifr.includes("albaplayer")) continue;
          if (ifr.includes("blogssimo.blogspot.com")) {
            const bResp = await fetch(buildProxyUrl(ifr, albaUrl));
            if (!bResp.ok) continue;
            const bHtml = await bResp.text();
            const m3u8Match = bHtml.match(
              /["'](https?:\/\/[^"'\s<>]+\.m3u8(?:\?[^"'\s<>]*)?)["']/i
            );
            if (m3u8Match && !seen.has(m3u8Match[1])) {
              seen.add(m3u8Match[1]);
              out.push(
                createDirectHlsSource({
                  providerMeta: this,
                  m3u8Url: m3u8Match[1],
                  referer: ifr,
                  canal: `beIN Sports HD ${num} (Árabe)`,
                  calidad: "1080p",
                  idioma: "AR",
                })
              );
              return;
            }
          } else {
            const inner = extractEmbedSourcesFromHtml(
              `<iframe src="${ifr}"></iframe>`,
              albaUrl,
              this,
              `beIN Sports HD ${num} (Árabe)`
            );
            for (const s of inner) {
              if (!seen.has(s.rawUrl)) {
                seen.add(s.rawUrl);
                out.push({ ...s, idioma: "AR" });
              }
            }
          }
        }
      } catch {
        // skip failing channel
      }
    };

    await Promise.allSettled(channelOrder.slice(0, 6).map((n) => probeChannel(n)));
    return out.slice(0, 8);
  },
};

export default provider;
