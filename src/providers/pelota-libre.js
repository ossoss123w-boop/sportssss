import {
  buildProxyUrl,
  detectQuality,
  resolverFuente,
  scoreStrictEventMatch,
  unwrapUrlToHls,
} from "./_extractor.js";
import { fetchWithTimeout, inspectProxyForbidden } from "../utils/network.js";

const AGENDA_API = "https://api.wqxag.com/diaries.json";

function decodeEmbedIframe(embedIframe = "") {
  const m = String(embedIframe).match(/[?&]r=([^&]+)/);
  if (m) {
    try {
      const url = atob(decodeURIComponent(m[1]));
      if (url.startsWith("http")) return url;
    } catch {
      // ignore invalid base64
    }
  }
  return embedIframe.startsWith("http") ? embedIframe : null;
}

const provider = {
  id: "pelota-libre",
  nombre: "Pelota Libre FHD (ES)",
  deportes: ["Futbol", "Motor", "Baloncesto", "Tenis", "MMA", "NFL", "Ciclismo", "Golf"],
  origen: "https://pelotalibretotal.org",
  idiomaDefault: "ES",
  buildSearchHurl() {
    return "https://pelotalibretotal.org/";
  },
  async buscar(evento, options = {}) {
    const { signal = null, onRejectedHost = null } = options;
    try {
      const resp = await fetchWithTimeout(buildProxyUrl(AGENDA_API, this.origen), {}, 3500, signal);
      if (resp.status === 403) {
        const blocked = await inspectProxyForbidden(resp, AGENDA_API, "proxy");
        if (blocked?.rejectedHost) onRejectedHost?.(blocked);
      } else if (resp.ok) {
        const json = await resp.json();
        const items = Array.isArray(json?.data) ? json.data : [];
        if (items.length > 0) {
          const ranked = items
            .map((item) => {
              const attr = item?.attributes || {};
              const desc = `${attr.diary_description || ""} ${attr.home_team || ""} ${attr.away_team || ""}`;
              return { item, score: scoreStrictEventMatch(desc, evento) };
            })
            .filter((x) => x.score > 0)
            .sort((a, b) => b.score - a.score);

          if (ranked.length > 0) {
            const picks = ranked
              .slice(0, 2)
              .flatMap((entry) => {
                const embeds = entry.item?.attributes?.embeds?.data || [];
                return embeds.map((emb) => ({
                  canal: emb?.attributes?.embed_name || "Pelota Libre HD",
                  url: decodeEmbedIframe(emb?.attributes?.embed_iframe || ""),
                }));
              })
              .filter((x) => x.url);

            const deduped = [];
            const seen = new Set();
            for (const p of picks) {
              if (!seen.has(p.url)) {
                seen.add(p.url);
                deduped.push(p);
              }
            }

            const resolved = await Promise.allSettled(
              deduped.slice(0, 6).map((p) =>
                unwrapUrlToHls(p.url, this.origen, this, p.canal, detectQuality(p.canal), true, {
                  signal,
                  onRejectedHost,
                  fallbackOnFail: true,
                })
              )
            );

            const out = [];
            const seenRaw = new Set();
            for (const r of resolved) {
              if (r.status !== "fulfilled") continue;
              for (const s of r.value) {
                if (!seenRaw.has(s.rawUrl)) {
                  seenRaw.add(s.rawUrl);
                  out.push({ ...s, idioma: "ES", exacto: true });
                }
              }
            }
            if (out.length > 0) return out;
          }
        }
      }
    } catch {
      // fallback to HTML mirrors below
    }

    if (signal?.aborted) return [];
    return resolverFuente(
      evento,
      this,
      ["https://pelotalibretotal.org/", "https://pelotalibremas.org/", "https://depelotas.site/"],
      options
    );
  },
};

export default provider;
