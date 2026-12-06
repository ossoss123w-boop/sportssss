import {
  buildProxyUrl,
  detectQuality,
  isCloudflareSafeUrl,
  scoreStrictEventMatch,
} from "./_extractor.js";

const PPV_API = "https://api.ppv.st/api/streams";

const CATEGORY_MAP = {
  football: "Futbol",
  soccer: "Futbol",
  basketball: "Baloncesto",
  "american football": "NFL",
  mma: "MMA",
  boxing: "MMA",
  "combat sports": "MMA",
  ufc: "MMA",
  motorsports: "Motor",
  tennis: "Tenis",
  cricket: "Cricket",
  rugby: "Rugby",
  "ice hockey": "Hockey",
  cycling: "Ciclismo",
  golf: "Golf",
};

function mapPpvCategory(categoryName = "") {
  const norm = String(categoryName || "").trim().toLowerCase();
  return CATEGORY_MAP[norm] || "";
}

function mapLocaleToLang(locale = "en") {
  const l = String(locale || "en").toLowerCase();
  if (l.startsWith("es")) return "ES";
  if (l.startsWith("ar")) return "AR";
  return "EN";
}

const provider = {
  id: "ppv-st",
  nombre: "PPV.st API (1080p)",
  deportes: [
    "Futbol",
    "MMA",
    "Baloncesto",
    "NFL",
    "Tenis",
    "Cricket",
    "Rugby",
    "Motor",
    "Ciclismo",
    "Golf",
  ],
  origen: "https://ppv.st",
  idiomaDefault: "EN",
  buildSearchHurl() {
    return "https://ppv.st/";
  },
  async buscar(evento) {
    try {
      let json = null;
      try {
        const directResp = await fetch(PPV_API, {
          signal: AbortSignal.timeout(4500),
        });
        if (directResp.ok) {
          json = await directResp.json();
        }
      } catch {
        // fallback to proxy below
      }

      if (!json) {
        const proxyResp = await fetch(buildProxyUrl(PPV_API, this.origen), {
          signal: AbortSignal.timeout(5500),
        });
        if (!proxyResp.ok) return [];
        json = await proxyResp.json();
      }

      const categories = Array.isArray(json?.streams) ? json.streams : [];
      if (categories.length === 0) return [];

      const candidates = [];
      for (const cat of categories) {
        if (cat.category === "24/7 Streams") continue;
        const catDeporte = mapPpvCategory(cat.category);
        if (
          evento.deporte &&
          catDeporte &&
          catDeporte !== evento.deporte &&
          !(evento.deporte === "MMA" && cat.category === "Miscellaneous")
        ) {
          continue;
        }

        const list = Array.isArray(cat.streams) ? cat.streams : [];
        for (const item of list) {
          if (item.always_live === 1 && /24\/7/i.test(item.tag || "")) continue;
          const text = `${item.name || ""} ${item.tag || ""} ${item.category_name || ""}`;
          const score = scoreStrictEventMatch(text, evento);
          if (score > 0) {
            candidates.push({ item, score });
          }
        }
      }

      candidates.sort((a, b) => b.score - a.score);
      if (candidates.length === 0) return [];

      const out = [];
      const seen = new Set();

      const pushEmbed = (srcObj, fallbackTag = "") => {
        const embedUrl = srcObj?.iframe;
        if (!embedUrl || !isCloudflareSafeUrl(embedUrl) || seen.has(embedUrl)) {
          return;
        }
        seen.add(embedUrl);
        const tag = srcObj.source_tag || fallbackTag || "PPV.st HD";
        const cleanCanal = tag.replace(/^(HD|SD|FHD)\s*\|\s*/i, "").trim() || tag;
        out.push({
          proveedorId: this.id,
          proveedor: this.nombre,
          canal: cleanCanal,
          tipo: "iframe",
          url: embedUrl,
          rawUrl: embedUrl,
          referer: "https://ppv.st/",
          calidad: detectQuality(`${tag} ${srcObj.uri_name || ""}`),
          idioma: mapLocaleToLang(srcObj.locale),
          exacto: true,
          verificado: true,
        });
      };

      for (const { item } of candidates.slice(0, 2)) {
        pushEmbed(item, item.tag);
        if (Array.isArray(item.substreams)) {
          for (const sub of item.substreams) {
            pushEmbed(sub, item.tag);
          }
        }
      }

      return out.slice(0, 8);
    } catch {
      return [];
    }
  },
};

export default provider;
