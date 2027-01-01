import {
  buildProxyUrl,
  isCloudflareSafeUrl,
  resolverFuente,
  scoreStrictEventMatch,
} from "./_extractor.js";
import { fetchWithTimeout, inspectProxyForbidden } from "../utils/network.js";

const DADDY_ORIGINS = ["https://dlstreams.pk", "https://thedaddy.li", "https://thedaddy.pk"];

const provider = {
  id: "daddylive",
  nombre: "DaddyLive HD",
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
  origen: "https://thedaddy.pk",
  idiomaDefault: "EN",
  buildSearchHurl() {
    return "https://thedaddy.pk/";
  },
  async buscar(evento, options = {}) {
    const { signal = null, onRejectedHost = null } = options;
    const out = [];
    const seen = new Set();

    for (const origin of DADDY_ORIGINS) {
      if (signal?.aborted || out.length > 0) break;
      try {
        const resp = await fetchWithTimeout(
          buildProxyUrl(`${origin}/`, origin),
          {},
          5500,
          signal
        );
        if (resp.status === 403) {
          const blocked = await inspectProxyForbidden(resp, `${origin}/`, "proxy");
          if (blocked?.rejectedHost) onRejectedHost?.(blocked);
          continue;
        }
        if (!resp.ok) continue;
        const html = await resp.text();

        // Parse <div class="schedule__event"> ... <span class="schedule__eventTitle">...</span> ... <a href="/watch.php?id=...">Channel</a>
        const eventBlockRegex =
          /<div\s+class="schedule__event"[\s\S]*?<span\s+class="schedule__eventTitle">([\s\S]*?)<\/span>[\s\S]*?<div\s+class="schedule__channels">([\s\S]*?)<\/div>\s*<\/div>/gi;

        const matches = [];
        let m;
        while ((m = eventBlockRegex.exec(html)) !== null) {
          const title = m[1].replace(/<[^>]+>/g, " ").trim();
          const score = scoreStrictEventMatch(title, evento);
          if (score > 0) {
            matches.push({ title, channelsHtml: m[2], score });
          }
        }

        matches.sort((a, b) => b.score - a.score);
        if (matches.length === 0) continue;

        const channels = [];
        const linkRegex =
          /<a[^>]+href\s*=\s*["']([^"']*watch\.php\?id=\d+[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;
        for (const block of matches.slice(0, 2)) {
          let lm;
          while ((lm = linkRegex.exec(block.channelsHtml)) !== null) {
            const href = new URL(lm[1], origin).toString();
            const label = lm[2].replace(/<[^>]+>/g, " ").trim() || "DaddyLive HD";
            const idMatch = href.match(/[?&]id=(\d+)/);
            if (idMatch) {
              channels.push({ id: idMatch[1], watchUrl: href, label });
            }
          }
        }

        const resolved = await Promise.allSettled(
          channels.slice(0, 6).map(async (ch) => {
            try {
              const wResp = await fetchWithTimeout(
                buildProxyUrl(ch.watchUrl, `${origin}/`),
                {},
                4500,
                signal
              );
              if (wResp.status === 403) {
                const blocked = await inspectProxyForbidden(wResp, ch.watchUrl, "proxy");
                if (blocked?.rejectedHost) onRejectedHost?.(blocked);
              }
              if (wResp.ok) {
                const wHtml = await wResp.text();
                const ifrMatch = wHtml.match(
                  /<iframe[^>]+src\s*=\s*["'](https?:\/\/[^"']+)["']/i
                );
                if (
                  ifrMatch &&
                  isCloudflareSafeUrl(ifrMatch[1]) &&
                  !/dembed\.st/i.test(ifrMatch[1])
                ) {
                  let finalEmbed = ifrMatch[1];
                  let finalRef = ch.watchUrl;
                  if (/dlstreams\.pk|thedaddy\./i.test(finalEmbed)) {
                    try {
                      const innerResp = await fetchWithTimeout(
                        buildProxyUrl(finalEmbed, ch.watchUrl),
                        {},
                        3500,
                        signal
                      );
                      if (innerResp.ok) {
                        const innerHtml = await innerResp.text();
                        const deepIfr = innerHtml.match(
                          /<iframe[^>]+src\s*=\s*["'](https?:\/\/[^"']+)["']/i
                        );
                        if (
                          deepIfr &&
                          isCloudflareSafeUrl(deepIfr[1]) &&
                          !/dembed\.st/i.test(deepIfr[1])
                        ) {
                          finalRef = finalEmbed;
                          finalEmbed = deepIfr[1];
                        }
                      }
                    } catch {
                      // conservar finalEmbed de watch.php
                    }
                  }
                  return {
                    canal: ch.label,
                    url: finalEmbed,
                    referer: finalRef,
                  };
                }
              }
            } catch {
              // fallback to stream-XX.php below
            }
            return {
              canal: ch.label,
              url: `${origin}/stream/stream-${ch.id}.php`,
              referer: ch.watchUrl || `${origin}/`,
            };
          })
        );

        for (const r of resolved) {
          if (r.status !== "fulfilled" || !r.value?.url) continue;
          const item = r.value;
          if (!seen.has(item.url)) {
            seen.add(item.url);
            out.push({
              proveedorId: this.id,
              proveedor: this.nombre,
              canal: item.canal,
              tipo: "iframe",
              url: item.url,
              rawUrl: item.url,
              referer: item.referer,
              calidad: "1080p",
              idioma: "EN",
              exacto: true,
              verificado: true,
            });
          }
        }
      } catch {
        // try next mirror
      }
    }

    if (out.length > 0) return out.slice(0, 8);

    return resolverFuente(evento, this, ["https://thedaddy.pk/"], {
      signal,
      onRejectedHost,
    });
  },
};

export default provider;
