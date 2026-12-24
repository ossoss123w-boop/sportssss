import {
  buildProxyUrl,
  detectQuality,
  isCloudflareSafeUrl,
  scoreStrictEventMatch,
  unwrapUrlToHls,
} from "./_extractor.js";
import { fetchWithTimeout, inspectProxyForbidden } from "../utils/network.js";

const ADSTRIM_API = "https://adstrim.quest/api/matches";

const provider = {
  id: "adstrim",
  nombre: "AdStrim API FHD (ES/EN)",
  deportes: [
    "Futbol",
    "MMA",
    "Baloncesto",
    "NFL",
    "Motor",
    "Tenis",
    "Cricket",
    "Rugby",
    "Golf",
  ],
  origen: "https://adstrim.quest",
  idiomaDefault: "ES",
  buildSearchHurl() {
    return "https://tvrojadirecta.me/";
  },
  async buscar(evento, options = {}) {
    const { signal = null, onRejectedHost = null } = options;
    try {
      let json = null;
      try {
        const directResp = await fetchWithTimeout(ADSTRIM_API, {}, 3800, signal);
        if (directResp.ok) {
          json = await directResp.json();
        }
      } catch {
        // fallback via Worker proxy below
      }

      if (!json && !signal?.aborted) {
        const resp = await fetchWithTimeout(
          buildProxyUrl(ADSTRIM_API, "https://tvrojadirecta.me/"),
          {},
          4500,
          signal
        );
        if (resp.status === 403) {
          const blocked = await inspectProxyForbidden(resp, ADSTRIM_API, "proxy");
          if (blocked?.rejectedHost) onRejectedHost?.(blocked);
          return [];
        }
        if (!resp.ok) return [];
        json = await resp.json();
      }

      const list = Array.isArray(json)
        ? json
        : Array.isArray(json?.matches)
        ? json.matches
        : [];
      if (list.length === 0) return [];

      const ranked = list
        .map((m) => {
          const text = `${m.homeTeam || ""} ${m.awayTeam || ""} ${m.leagueName || ""}`;
          return { match: m, score: scoreStrictEventMatch(text, evento) };
        })
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score);

      if (ranked.length === 0) return [];

      const iframeUrls = [];
      const seenIfr = new Set();
      for (const { match } of ranked.slice(0, 2)) {
        for (const key of Object.keys(match)) {
          if (!/^iframe\d*$/i.test(key)) continue;
          const rawUrl = String(match[key] || "").trim();
          if (rawUrl && isCloudflareSafeUrl(rawUrl) && !seenIfr.has(rawUrl)) {
            seenIfr.add(rawUrl);
            iframeUrls.push({
              url: rawUrl,
              canal: match.leagueName
                ? `${match.leagueName} · ${key.toUpperCase()}`
                : "AdStrim FHD",
            });
          }
        }
      }

      const resolved = await Promise.allSettled(
        iframeUrls.slice(0, 5).map((item) =>
          unwrapUrlToHls(
            item.url,
            "https://tvrojadirecta.me/",
            this,
            item.canal,
            detectQuality(item.canal) || "1080p",
            true,
            { signal, onRejectedHost, fallbackOnFail: true }
          )
        )
      );

      const out = [];
      const seenOut = new Set();
      for (const r of resolved) {
        if (r.status !== "fulfilled") continue;
        for (const s of r.value) {
          if (!seenOut.has(s.rawUrl)) {
            seenOut.add(s.rawUrl);
            out.push({
              ...s,
              idioma: evento.deporte === "NFL" || evento.deporte === "MMA" ? "EN" : "ES",
              exacto: true,
            });
          }
        }
      }
      return out.slice(0, 8);
    } catch {
      return [];
    }
  },
};

export default provider;
