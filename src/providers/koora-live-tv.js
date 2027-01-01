import {
  buildProxyUrl,
  resolverFuente,
  scoreStrictEventMatch,
  unwrapUrlToHls,
} from "./_extractor.js";
import { fetchWithTimeout, inspectProxyForbidden } from "../utils/network.js";

const provider = {
  id: "koora-live-tv",
  nombre: "Koora Live TV (Árabe)",
  deportes: ["Futbol", "Baloncesto", "Tenis"],
  origen: "https://shoot-yalla.com",
  idiomaDefault: "AR",
  buildSearchHurl(q) {
    if (!q) return "https://shoot-yalla.com/";
    return `https://shoot-yalla.com/?s=${encodeURIComponent(q)}`;
  },
  async buscar(evento, options = {}) {
    const { signal = null, onRejectedHost = null } = options;
    const out = [];
    const seen = new Set();

    try {
      const resp = await fetchWithTimeout(buildProxyUrl("https://shoot-yalla.com/", this.origen), {}, 3200, signal);
      if (resp.status === 403) {
        const blocked = await inspectProxyForbidden(resp, "https://shoot-yalla.com/", "proxy");
        if (blocked?.rejectedHost) onRejectedHost?.(blocked);
      } else if (resp.ok) {
        const html = await resp.text();
        const cards = html.split(/<div\s+class="match-card/i).slice(1);
        const liveTargets = [];
        for (const card of cards) {
          const lpMatch = card.match(/href\s*=\s*["']([^"']*\/livepage\/[^"']+)["']/i);
          if (!lpMatch) continue;
          const plain = card.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
          if (scoreStrictEventMatch(plain, evento) > 0) {
            const absUrl = new URL(lpMatch[1], "https://shoot-yalla.com/").toString();
            if (!liveTargets.includes(absUrl)) liveTargets.push(absUrl);
          }
        }
        if (liveTargets.length > 0 && !signal?.aborted) {
          const resolved = await Promise.allSettled(
            liveTargets.slice(0, 3).map((u) =>
              unwrapUrlToHls(u, "https://shoot-yalla.com/", this, this.nombre, "720p", true, {
                signal,
                onRejectedHost,
                fallbackOnFail: true,
              })
            )
          );
          for (const r of resolved) {
            if (r.status !== "fulfilled") continue;
            for (const s of r.value) {
              if (!seen.has(s.rawUrl)) {
                seen.add(s.rawUrl);
                out.push({ ...s, idioma: "AR", exacto: true });
              }
            }
          }
        }
      }
    } catch {
      // fallback to resolverFuente below
    }

    if (out.length > 0 || signal?.aborted) return out.slice(0, 8);

    const q = [evento.local, evento.visitante].filter(Boolean).join(" ");
    return resolverFuente(
      evento,
      this,
      [
        "https://yalmaa.asia/",
        "https://koratn.net/",
        "https://koora.city/",
        this.buildSearchHurl(q),
      ],
      options
    );
  },
};

export default provider;
