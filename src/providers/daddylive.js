import {
  buildProxyUrl,
  extractCleanStreamsOnWorker,
  isCloudflareSafeUrl,
  scoreStrictEventMatch,
} from "./_extractor.js";
import { fetchWithTimeout, inspectProxyForbidden } from "../utils/network.js";

const DADDY_ORIGINS = ["https://thedaddy.pk", "https://thedaddy.li", "https://dlstreams.pk"];

const provider = {
  id: "daddylive",
  nombre: "DaddyLive HD",
  deportes: [
    "Futbol",
    "MMA",
    "Motor",
    "Baloncesto",
    "NFL",
    "Tenis",
    "Cricket",
    "Rugby",
    "Ciclismo",
    "Golf",
  ],
  origen: "https://thedaddy.pk",
  idiomaDefault: "EN",
  buildSearchHurl() {
    return "https://thedaddy.pk/";
  },
  async buscar(evento, options = {}) {
    const { signal = null, onRejectedHost = null } = options;
    const candidateEmbeds = [];
    const seen = new Set();

    const originsShuffled = [...DADDY_ORIGINS].sort(() => Math.random() - 0.5);

    for (const origin of originsShuffled) {
      if (signal?.aborted || candidateEmbeds.length >= 6) break;
      try {
        const resp = await fetchWithTimeout(
          buildProxyUrl(`${origin}/`, origin),
          {},
          4500,
          signal
        );
        if (resp.status === 403) {
          const blocked = await inspectProxyForbidden(resp, `${origin}/`, "proxy");
          if (blocked?.rejectedHost) onRejectedHost?.(blocked);
          continue;
        }
        if (!resp.ok) continue;
        const html = await resp.text();

        const eventBlockRegex =
          /<div\s+class="schedule__event"[\s\S]*?<span\s+class="schedule__eventTitle">([\s\S]*?)<\/span>[\s\S]*?<div\s+class="schedule__channels">([\s\S]*?)<\/div>\s*<\/div>/gi;

        const matches = [];
        let m;
        while ((m = eventBlockRegex.exec(html)) !== null) {
          const title = m[1].replace(/<[^>]+>/g, " ").trim();
          const score = scoreStrictEventMatch(title, evento);
          if (score > 0) {
            matches.push({ title, channelsHtml: m[2], score });
          }
        }

        matches.sort((a, b) => b.score - a.score);
        if (matches.length === 0) continue;

        const linkRegex =
          /<a[^>]+href\s*=\s*["']([^"']*(?:watch|stream)[^"']*id=\d+[^"']*|[^"']*stream-\d+\.php[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;
        for (const block of matches.slice(0, 2)) {
          let lm;
          while ((lm = linkRegex.exec(block.channelsHtml)) !== null) {
            const href = new URL(lm[1], origin).toString();
            const label = lm[2].replace(/<[^>]+>/g, " ").trim() || "DaddyLive HD";
            const idMatch = href.match(/(?:[?&]id=|stream-)(\d+)/);
            if (!idMatch) continue;
            const streamId = idMatch[1];
            const mirrors = [
              { url: `${origin}/casting/stream-${streamId}.php`, ref: `${origin}/`, label, idioma: "EN" },
              { url: `${origin}/plus/stream-${streamId}.php`, ref: `${origin}/`, label, idioma: "EN" },
              { url: `${origin}/stream/stream-${streamId}.php`, ref: `${origin}/`, label, idioma: "EN" },
              { url: `https://dlstreams.pk/stream/stream-${streamId}.php`, ref: "https://thedaddy.pk/", label, idioma: "EN" },
              { url: href, ref: `${origin}/`, label, idioma: "EN" },
            ];
            for (const cand of mirrors) {
              if (isCloudflareSafeUrl(cand.url) && !seen.has(cand.url)) {
                seen.add(cand.url);
                candidateEmbeds.push(cand);
              }
            }
          }
        }
      } catch {
        // probar siguiente espejo
      }
    }

    if (candidateEmbeds.length === 0 || signal?.aborted) return [];

    // Extraer únicamente flujos de vídeo puro (.m3u8 / .mp4) en el Worker; descartar iframes caídos tipo dembed.st
    return extractCleanStreamsOnWorker(
      candidateEmbeds.slice(0, 6),
      this,
      "DaddyLive HD",
      "EN",
      true,
      options
    );
  },
};

export default provider;
