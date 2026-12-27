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

function mapLiveTvLang(langLabel = "", context = "") {
  const lbl = String(langLabel || "").trim().toLowerCase();
  if (lbl) {
    if (/(spanish|español|espanol|spain|castellano)/i.test(lbl)) return "ES";
    if (/(arabic|arabe|árabe|arab)/i.test(lbl)) return "AR";
    return "EN";
  }
  const s = String(context || "").toLowerCase();
  if (/(spanish|español|espanol|castellano|linkflag\/7\.png)/i.test(s)) return "ES";
  if (/(arabic|arabe|árabe|beinsport|alkass|linkflag\/41\.png)/i.test(s)) return "AR";
  return "EN";
}

function langSortWeight(lang = "EN") {
  if (lang === "ES") return 0;
  if (lang === "AR") return 1;
  return 2;
}

const AD_IFRAME_SKIP_RE =
  /(?:ads\.|getbanner|player\/links|ltv_popup|apl\d+\.xyz|youtube\.com|youtu\.be|cpxinteractive)/i;

async function resolveLiveTvWebplayerTarget(wpTarget, signal = null) {
  try {
    const parsed = new URL(wpTarget.url);
    const tType = (parsed.searchParams.get("t") || "").toLowerCase();
    const channelId = (parsed.searchParams.get("c") || "").trim();
    if (tType === "tvope" && /^\d+$/.test(channelId)) {
      return {
        ...wpTarget,
        url: `https://emb.tvp69.xyz/p2p/?id=${channelId}`,
        ref: wpTarget.url,
      };
    }

    const resp = await fetchWithTimeout(
      buildProxyUrl(wpTarget.url, wpTarget.ref || ORIGIN),
      {},
      3000,
      signal
    );
    if (!resp.ok) return wpTarget;
    const html = await resp.text();
    const iframeRe = /<iframe\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi;
    let m;
    while ((m = iframeRe.exec(html)) !== null) {
      const rawSrc = m[1].trim().replace(/&amp;/g, "&");
      if (!rawSrc || AD_IFRAME_SKIP_RE.test(rawSrc)) continue;
      try {
        const abs = new URL(rawSrc, wpTarget.url).toString();
        if (/^https?:\/\//i.test(abs)) {
          return {
            ...wpTarget,
            url: abs,
            ref: wpTarget.url,
          };
        }
      } catch {
        // ignorar iframe inválido
      }
    }
  } catch {
    // fallback al webplayer2 original
  }
  return wpTarget;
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
            if (/t=(?:acestream|youtube)/i.test(rawHref)) continue;
            const abs = new URL(rawHref, ORIGIN).toString();
            if (seenPlayers.has(abs)) continue;
            seenPlayers.add(abs);

            const rawSlice = html.slice(Math.max(0, m.index - 1100), m.index + 120);
            const trStart = rawSlice.lastIndexOf("<tr");
            const ctxSlice = trStart >= 0 ? rawSlice.slice(trStart) : rawSlice;
            const langTitleMatch = ctxSlice.match(/linkflag\/\d+\.png[^>]*title="([^"]+)"|title="([^"]+)"[^>]*linkflag\/\d+\.png/i);
            const langLabel = langTitleMatch?.[1] || langTitleMatch?.[2] || "";
            const idioma = mapLiveTvLang(langLabel, ctxSlice);
            const rateMatch = ctxSlice.match(/(\d{2,3})<span[^>]*>%/i);
            const rateNum = rateMatch ? Number(rateMatch[1]) : 0;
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
              rateNum,
            });
          }
        } catch {
          // ignorar fallo de página del evento
        }
      })
    );

    if (playerTargets.length === 0 || signal?.aborted) return [];

    playerTargets.sort((a, b) => {
      const lDiff = langSortWeight(a.idioma) - langSortWeight(b.idioma);
      if (lDiff !== 0) return lDiff;
      return (b.rateNum || 0) - (a.rateNum || 0);
    });

    const unwrappedTargets = await Promise.all(
      playerTargets.slice(0, 6).map((tgt) => resolveLiveTvWebplayerTarget(tgt, signal))
    );

    if (signal?.aborted) return [];

    return extractCleanStreamsOnWorker(
      unwrappedTargets,
      this,
      "LiveTV Global HD",
      "EN",
      true,
      { ...options, extractTimeoutMs: 7500, graceAfterFirstMs: 1800 }
    );
  },
};

export default provider;
