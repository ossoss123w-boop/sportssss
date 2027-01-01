import {
  buildProxyUrl,
  detectQuality,
  isCloudflareSafeUrl,
  resolverFuente,
  scoreStrictEventMatch,
  unwrapUrlToHls,
} from "./_extractor.js";
import { fetchWithTimeout } from "../utils/network.js";

const PIRLO_API = "https://pirlo.store/api/agenda";

const provider = {
  id: "pirlotv",
  nombre: "Pirlo TV HD (ES)",
  deportes: ["Futbol", "Motor", "Baloncesto", "Tenis", "MMA"],
  origen: "https://pirlo.store",
  idiomaDefault: "ES",
  buildSearchHurl() {
    return "https://pirlo.store/";
  },
  async buscar(evento, options = {}) {
    const { signal = null, onRejectedHost = null } = options;
    try {
      const resp = await fetchWithTimeout(buildProxyUrl(PIRLO_API, this.origen), {}, 3200, signal);
      if (resp.ok) {
        const json = await resp.json();
        const items = Array.isArray(json?.events) ? json.events : [];
        const matched = items
          .map((ev) => ({
            ev,
            score: scoreStrictEventMatch(`${ev.title || ""} ${ev.sport || ""}`, evento),
          }))
          .filter((x) => x.score > 0)
          .sort((a, b) => b.score - a.score);

        if (matched.length > 0) {
          const picks = matched
            .slice(0, 2)
            .flatMap((entry) =>
              (Array.isArray(entry.ev.embeds) ? entry.ev.embeds : []).map((emb) => ({
                canal: emb.name || entry.ev.title || "Pirlo TV HD",
                url: emb.url || emb.iframe || "",
              }))
            )
            .filter((x) => x.url && isCloudflareSafeUrl(x.url));

          const resolved = await Promise.allSettled(
            picks.slice(0, 5).map((p) =>
              unwrapUrlToHls(p.url, this.origen, this, p.canal, detectQuality(p.canal), true, {
                signal,
                onRejectedHost,
                fallbackOnFail: true,
              })
            )
          );
          const out = [];
          const seen = new Set();
          for (const r of resolved) {
            if (r.status !== "fulfilled") continue;
            for (const s of r.value) {
              if (!seen.has(s.rawUrl)) {
                seen.add(s.rawUrl);
                out.push({ ...s, idioma: "ES", exacto: true });
              }
            }
          }
          if (out.length > 0) return out.slice(0, 8);
        }
      }
    } catch {
      // fallback to HTML mirrors below
    }

    if (signal?.aborted) return [];
    return resolverFuente(evento, this, [
      "https://mitarjeta.mobi/",
      "https://tarjetavirtual.mobi/",
      "https://rojadirectavivo.com/",
      "https://tarjetaroja.info/",
    ], options);
  },
};

export default provider;
