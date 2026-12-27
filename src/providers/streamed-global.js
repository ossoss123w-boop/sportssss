import {
  buildProxyUrl,
  extractCleanStreamsOnWorker,
  scoreStrictEventMatch,
} from "./_extractor.js";
import { fetchWithTimeout } from "../utils/network.js";

const STREAMED_HOSTS = ["https://streamed.su", "https://streamed.pk"];

const SPORT_MAP = {
  football: "Futbol",
  soccer: "Futbol",
  basketball: "Baloncesto",
  "american-football": "NFL",
  fight: "MMA",
  mma: "MMA",
  boxing: "MMA",
  "motor-sports": "Motor",
  tennis: "Tenis",
  cricket: "Cricket",
  rugby: "Rugby",
  golf: "Golf",
  cycling: "Ciclismo",
};

function normalizeLang(lang = "") {
  const l = String(lang || "").toLowerCase();
  if (l.includes("span") || l === "es" || l.includes("espa")) return "ES";
  if (l.includes("arab") || l === "ar") return "AR";
  return "EN";
}

const provider = {
  id: "streamed-global",
  nombre: "Streamed Global HD (ES/AR/EN)",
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
  origen: "https://streamed.su",
  idiomaDefault: "EN",
  buildSearchHurl() {
    return "https://streamed.su/";
  },
  async buscar(evento, options = {}) {
    const { signal = null } = options;
    const hosts = [...STREAMED_HOSTS].sort(() => Math.random() - 0.5);

    for (const host of hosts) {
      if (signal?.aborted) break;
      try {
        const apiUrl = `${host}/api/matches/live`;
        let matches = null;
        try {
          const direct = await fetchWithTimeout(apiUrl, {}, 3500, signal);
          if (direct.ok) matches = await direct.json();
        } catch {
          // fallback proxy
        }
        if (!matches && !signal?.aborted) {
          const proxied = await fetchWithTimeout(buildProxyUrl(apiUrl, `${host}/`), {}, 4200, signal);
          if (proxied.ok) matches = await proxied.json();
        }
        if (!Array.isArray(matches) || matches.length === 0) continue;

        const ranked = matches
          .map((m) => {
            const cat = SPORT_MAP[String(m.category || "").toLowerCase()] || "";
            if (evento.deporte && cat && cat !== evento.deporte) return { m, score: 0 };
            const title = `${m.title || ""} ${m.teams?.home?.name || ""} ${m.teams?.away?.name || ""}`;
            return { m, score: scoreStrictEventMatch(title, evento) };
          })
          .filter((x) => x.score > 0)
          .sort((a, b) => b.score - a.score);

        if (ranked.length === 0) continue;

        const topSources = (ranked[0].m.sources || []).slice(0, 5);
        const embedCandidates = [];

        await Promise.allSettled(
          topSources.map(async (srcObj) => {
            if (!srcObj?.source || !srcObj?.id || signal?.aborted) return;
            const sApi = `${host}/api/stream/${encodeURIComponent(srcObj.source)}/${encodeURIComponent(srcObj.id)}`;
            let list = null;
            try {
              const r = await fetchWithTimeout(buildProxyUrl(sApi, `${host}/`), {}, 3500, signal);
              if (r.ok) list = await r.json();
            } catch {
              // ignore
            }
            if (!Array.isArray(list)) return;
            for (const item of list.slice(0, 3)) {
              if (item?.embedUrl) {
                embedCandidates.push({
                  url: item.embedUrl,
                  ref: `${host}/`,
                  label: item.hd ? `${srcObj.source.toUpperCase()} FHD` : srcObj.source.toUpperCase(),
                  idioma: normalizeLang(item.language),
                });
              }
            }
          })
        );

        if (embedCandidates.length === 0) continue;
        const pure = await extractCleanStreamsOnWorker(
          embedCandidates.slice(0, 6),
          this,
          "Streamed Global HD",
          "EN",
          true,
          options
        );
        if (pure.length > 0) return pure;
      } catch {
        // try next mirror
      }
    }

    return [];
  },
};

export default provider;
