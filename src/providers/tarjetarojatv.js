import {
  buildProxyUrl,
  detectQuality,
  resolverFuente,
  scoreStrictEventMatch,
  unwrapUrlToHls,
} from "./_extractor.js";
import { fetchWithTimeout, inspectProxyForbidden } from "../utils/network.js";

const TARJETA_API = "https://tarjetarojatv.bid/agendarojatx.json";
const TARJETA_API_FALLBACK = "https://www.tarjetarojatv.center/agendarojatx.json";
const TARJETA_API_UK = "https://www.tarjetarojatv.uk/agendarojatx.json";

function decodeTarjetaEmbed(embedIframe = "") {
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
  id: "tarjetarojatv",
  nombre: "Tarjeta Roja HD (ES)",
  deportes: ["Futbol", "Baloncesto", "Tenis", "Motor", "MMA"],
  origen: "https://tarjetarojatv.bid",
  idiomaDefault: "ES",
  buildSearchHurl() {
    return "https://tarjetarojatv.bid/";
  },
  async buscar(evento, options = {}) {
    const { signal = null, onRejectedHost = null } = options;
    try {
      let resp = await fetchWithTimeout(buildProxyUrl(TARJETA_API, this.origen), {}, 3500, signal);
      let json = resp.ok ? await resp.json().catch(() => null) : null;
      if ((!json || !Array.isArray(json.data) || json.data.length === 0) && !signal?.aborted) {
        resp = await fetchWithTimeout(buildProxyUrl(TARJETA_API_FALLBACK, "https://www.tarjetarojatv.center"), {}, 3000, signal);
        if (resp.ok) json = await resp.json().catch(() => null);
      }
      if ((!json || !Array.isArray(json.data) || json.data.length === 0) && !signal?.aborted) {
        resp = await fetchWithTimeout(buildProxyUrl(TARJETA_API_UK, "https://www.tarjetarojatv.uk"), {}, 3000, signal);
        if (resp.ok) json = await resp.json().catch(() => null);
      }
      if (resp.status === 403) {
        const blocked = await inspectProxyForbidden(resp, TARJETA_API, "proxy");
        if (blocked?.rejectedHost) onRejectedHost?.(blocked);
      } else if (json && Array.isArray(json.data)) {
        const items = json.data;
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
                  canal: emb?.attributes?.embed_name || "Tarjeta Roja HD",
                  idioma: String(emb?.idioma || "es").toUpperCase() === "ES" ? "ES" : "EN",
                  url: decodeTarjetaEmbed(emb?.attributes?.embed_iframe || ""),
                }));
              })
              .filter((x) => x.url);

            const resolved = await Promise.allSettled(
              picks.slice(0, 6).map((p) =>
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
                  out.push({ ...s, exacto: true });
                }
              }
            }
            if (out.length > 0) return out.slice(0, 8);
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
      [
        "https://www.tarjetarojatv.center/",
        "https://rojadirectavivo.com/",
        "https://www.tarjetarojatv.uk/",
        "https://tarjetaroja.info/",
        "https://www.tarjetarojatv.gold/",
      ],
      options
    );
  },
};

export default provider;
