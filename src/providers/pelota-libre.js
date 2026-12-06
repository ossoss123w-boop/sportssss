import {
  buildProxyUrl,
  detectQuality,
  scoreStrictEventMatch,
  unwrapUrlToHls,
} from "./_extractor.js";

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
  async buscar(evento) {
    try {
      const resp = await fetch(buildProxyUrl(AGENDA_API, this.origen));
      if (!resp.ok) return [];
      const json = await resp.json();
      const items = Array.isArray(json?.data) ? json.data : [];
      if (items.length === 0) return [];

      // Strict exact match ONLY — never fall back to unrelated fixtures!
      const ranked = items
        .map((item) => {
          const desc = item?.attributes?.diary_description || "";
          return { item, score: scoreStrictEventMatch(desc, evento) };
        })
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score);

      if (ranked.length === 0) return [];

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
          unwrapUrlToHls(p.url, this.origen, this, p.canal, detectQuality(p.canal), true)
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
      return out;
    } catch {
      return [];
    }
  },
};

export default provider;
