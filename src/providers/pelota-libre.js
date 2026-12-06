import {
  buildProxyUrl,
  scoreTextAgainstEvent,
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

      const ranked = items
        .map((item) => {
          const desc = item?.attributes?.diary_description || "";
          let score = scoreTextAgainstEvent(desc, evento);
          if (evento.deporte === "Futbol" && /(laliga|premier|champions|serie a|bundesliga|ligue 1|libertadores)/i.test(desc)) {
            score += 1;
          }
          if (evento.deporte === "Motor" && /(formula|f1|motogp|indy|nascar)/i.test(desc)) {
            score += 4;
          }
          if (evento.deporte === "Baloncesto" && /(nba|acb|endesa|euroliga|baloncesto)/i.test(desc)) {
            score += 4;
          }
          if (evento.deporte === "MMA" && /(ufc|mma|boxeo|boxing)/i.test(desc)) {
            score += 4;
          }
          return { item, score };
        })
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score);

      const picks = (ranked.length > 0 ? ranked : items.slice(0, 2).map((item) => ({ item })))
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
          unwrapUrlToHls(p.url, this.origen, this, p.canal, "1080p")
        )
      );

      const out = [];
      const seenRaw = new Set();
      for (const r of resolved) {
        if (r.status !== "fulfilled") continue;
        for (const s of r.value) {
          if (!seenRaw.has(s.rawUrl)) {
            seenRaw.add(s.rawUrl);
            out.push({ ...s, idioma: "ES" });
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
