import {
  buildProxyUrl,
  extractCleanStreamsOnWorker,
  scoreStrictEventMatch,
} from "./_extractor.js";
import { fetchWithTimeout, inspectProxyForbidden } from "../utils/network.js";

const ORIGIN = "https://livetv.sx";

const SPORT_PAGES = {
  Futbol: "/enx/allupcomingsports/1/",
  Baloncesto: "/enx/allupcomingsports/3/",
  Tenis: "/enx/allupcomingsports/4/",
  MMA: "/enx/allupcomingsports/7/",
  Motor: "/enx/allupcomingsports/10/",
  NFL: "/enx/allupcomingsports/27/",
  Rugby: "/enx/allupcomingsports/33/",
  Cricket: "/enx/allupcomingsports/41/",
};

function mapLiveTvLang(context = "") {
  const s = context.toLowerCase();
  if (/(spanish|español|espanol|spain|castellano|linkflag\/16\.png)/i.test(s)) return "ES";
  if (/(arabic|arabe|árabe|arab|beinsport|alkass|linkflag\/41\.png)/i.test(s)) return "AR";
  return "EN";
}

const provider = {
  id: "livetv-sx",
  nombre: "LiveTV Global HD",
  deportes: [
    "Futbol",
    "Baloncesto",
    "Tenis",
    "MMA",
    "Motor",
    "NFL",
    "Cricket",
    "Rugby",
    "Ciclismo",
    "Golf",
  ],
  origen: ORIGIN,
  idiomaDefault: "EN",
  buildSearchHurl(_, evento) {
    const path = evento?.deporte ? SPORT_PAGES[evento.deporte] : "";
    return `${ORIGIN}${path || "/enx/"}`;
  },
  async buscar(evento, options = {}) {
    const { signal = null, onRejectedHost = null } = options;
    if (signal?.aborted) return [];

    const sportPath = evento?.deporte ? SPORT_PAGES[evento.deporte] : "";
    const listUrls = [...new Set([
      `${ORIGIN}${sportPath || "/enx/"}`,
      `${ORIGIN}/enx/`,
    ])];

    const eventMatches = [];
    const seenEvPaths = new Set();

    await Promise.allSettled(
      listUrls.map(async (listUrl) => {
        if (signal?.aborted) return;
        try {
          const resp = await fetchWithTimeout(buildProxyUrl(listUrl, ORIGIN), {}, 4000, signal);
          if (resp.status === 403) {
            const blocked = await inspectProxyForbidden(resp, listUrl, "proxy");
            if (blocked?.rejectedHost) onRejectedHost?.(blocked);
            return;
          }
          if (!resp.ok) return;
          const html = await resp.text();
          const anchorRe = /<a\b[^>]*href\s*=\s*["']([^"']*\/enx\/eventinfo\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
          let m;
          while ((m = anchorRe.exec(html)) !== null) {
            const abs = new URL(m[1], ORIGIN).toString();
            if (seenEvPaths.has(abs)) continue;
            const title = m[2].replace(/<[^>]+>/g, " ").replace(/&ndash;|&mdash;/gi, " ").replace(/\s+/g, " ").trim();
            const slug = abs.split("/eventinfo/")[1] || "";
            const score = scoreStrictEventMatch(`${title} ${slug.replace(/_/g, " ")}`, evento);
            if (score > 0) {
              seenEvPaths.add(abs);
              eventMatches.push({ url: abs, score });
            }
          }
        } catch {
          // ignorar fallo de listado
        }
      })
    );

    if (eventMatches.length === 0 || signal?.aborted) return [];
    eventMatches.sort((a, b) => b.score - a.score);

    const playerTargets = [];
    const seenPlayers = new Set();

    await Promise.allSettled(
      eventMatches.slice(0, 2).map(async (evMatch) => {
        if (signal?.aborted) return;
        try {
          const resp = await fetchWithTimeout(buildProxyUrl(evMatch.url, ORIGIN), {}, 4000, signal);
          if (!resp.ok) return;
          const html = await resp.text();

          const wpRe = /href\s*=\s*["'](\/webplayer2\.php\?[^"']+)["']/gi;
          let m;
          while ((m = wpRe.exec(html)) !== null) {
            const rawHref = m[1].replace(/&amp;/g, "&");
            if (/t=acestream/i.test(rawHref)) continue;
            const abs = new URL(rawHref, ORIGIN).toString();
            if (seenPlayers.has(abs)) continue;
            seenPlayers.add(abs);

            const ctxSlice = html.slice(Math.max(0, m.index - 1100), m.index + 120);
            const langTitleMatch = ctxSlice.match(/linkflag\/\d+\.png[^>]*title="([^"]+)"|title="([^"]+)"[^>]*linkflag\/\d+\.png/i);
            const langLabel = langTitleMatch?.[1] || langTitleMatch?.[2] || "";
            const idioma = mapLiveTvLang(`${langLabel} ${ctxSlice}`);
            const rateMatch = ctxSlice.match(/(\d{2,3})<span[^>]*>%/i);
            const label = langLabel
              ? `LiveTV HD (${langLabel})`
              : rateMatch
              ? `LiveTV HD · ${rateMatch[1]}%`
              : "LiveTV HD";

            playerTargets.push({
              url: abs,
              ref: evMatch.url,
              label,
              idioma,
            });
          }
        } catch {
          // ignorar fallo de página del evento
        }
      })
    );

    if (playerTargets.length === 0 || signal?.aborted) return [];

    return extractCleanStreamsOnWorker(
      playerTargets.slice(0, 6),
      this,
      "LiveTV Global HD",
      "EN",
      true,
      options
    );
  },
};

export default provider;
