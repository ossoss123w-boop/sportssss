import {
  buildProxyUrl,
  resolverFuente,
  scoreStrictEventMatch,
  unwrapUrlToHls,
} from "./_extractor.js";
import { fetchWithTimeout, inspectProxyForbidden } from "../utils/network.js";

const provider = {
  id: "yalla-shoot",
  nombre: "Yalla Shoot HD (Árabe)",
  deportes: ["Futbol", "Baloncesto", "Tenis"],
  origen: "https://yalla-shoot.trade",
  idiomaDefault: "AR",
  buildSearchHurl(q) {
    if (!q) return "https://yalla-shoot.trade/matches-today/";
    return `https://yalla-shoot.trade/?s=${encodeURIComponent(q)}`;
  },
  async buscar(evento, options = {}) {
    const { signal = null, onRejectedHost = null } = options;
    const out = [];
    const seen = new Set();

    await Promise.allSettled(
      [
        "https://yalla-shoot.trade/matches-today/",
        "https://yallashoot.store/matches-today/",
        "https://yalla4.website/matches-today/",
        "https://yallakhaleej.online/",
        "https://shoot-yalla.com/",
      ].map(async (scheduleUrl) => {
        if (signal?.aborted) return;
        try {
          const resp = await fetchWithTimeout(buildProxyUrl(scheduleUrl, this.origen), {}, 3200, signal);
          if (resp.status === 403) {
            const blocked = await inspectProxyForbidden(resp, scheduleUrl, "proxy");
            if (blocked?.rejectedHost) onRejectedHost?.(blocked);
            return;
          }
          if (!resp.ok) return;
          const html = await resp.text();
          const cardRegex =
            /<a\b[^>]*href\s*=\s*["'](https?:\/\/[^"']+)["'][^>]*aria-label\s*=\s*["']([^"']+)["'][^>]*>/gi;
          const matchedLinks = [];
          let m;
          while ((m = cardRegex.exec(html)) !== null) {
            const href = m[1];
            const label = m[2];
            if (scoreStrictEventMatch(`${label} ${href}`, evento) > 0) {
              matchedLinks.push({ href, label });
            }
          }

          const resolved = await Promise.allSettled(
            matchedLinks.slice(0, 3).map((item) =>
              unwrapUrlToHls(item.href, scheduleUrl, this, item.label, "720p", true, {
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
        } catch {
          // skip failing schedule
        }
      })
    );

    if (out.length === 0 && !signal?.aborted) {
      const q = [evento.local, evento.visitante].filter(Boolean).join(" ");
      const fallback = await resolverFuente(evento, this, [this.buildSearchHurl(q)], {
        signal,
        onRejectedHost,
      });
      for (const s of fallback) {
        if (!seen.has(s.rawUrl)) {
          seen.add(s.rawUrl);
          out.push({ ...s, idioma: "AR", exacto: true });
        }
      }
    }

    return out.slice(0, 8);
  },
};

export default provider;
