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
        "https://yalmaa.asia/",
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
            /<a\b[^>]*href\s*=\s*["'](https?:\/\/[^"']+)["']([^>]*)>([\s\S]*?)<\/a>/gi;
          const matchedLinks = [];
          const scheduleNorm = scheduleUrl.replace(/\/+$/, "");
          let m;
          while ((m = cardRegex.exec(html)) !== null) {
            const href = m[1];
            const hrefNorm = href.replace(/\/+$/, "");
            if (hrefNorm === this.origen || hrefNorm === scheduleNorm || /\/matches-(?:today|yesterday|tomorrow)\/?$/i.test(hrefNorm)) {
              continue;
            }
            const attrs = m[2] || "";
            const aria = (attrs.match(/aria-label\s*=\s*["']([^"']+)["']/i) || [])[1] || "";
            if (/^(?:facebook|twitter|telegram|youtube|instagram|whatsapp)$/i.test(aria.trim())) {
              continue;
            }
            const innerText = m[3].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
            const label = `${aria} ${innerText}`.trim();
            if (scoreStrictEventMatch(`${label} ${href}`, evento) > 0) {
              if (!matchedLinks.some((x) => x.href === href)) {
                matchedLinks.push({ href, label });
              }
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
