const PLAYER_URL_HINT =
  /(embed|player|stream|live|channel|watch|hls|m3u8|cast|tv|cdn|sport|play|video|iframe|daddy|wigistream|voodc|poscitechs|crack|meth|buff|vip)/i;

const NOISE_URL_HINT =
  /(doubleclick|googlesyndication|google-analytics|googletagmanager|facebook\.com\/plugins|platform\.twitter|instagram\.com\/embed|recaptcha|hcaptcha|cloudflareinsights|adsystem|adserver|popads|propeller|exoclick|juicyads|chatango|disqus)/i;

export function buildProxyUrl(targetUrl, referer = "") {
  const refParam = referer ? `&ref=${encodeURIComponent(referer)}` : "";
  return `/api/proxy?url=${encodeURIComponent(targetUrl)}${refParam}`;
}

export function buildHlsUrl(m3u8Url, referer = "") {
  const refParam = referer ? `&ref=${encodeURIComponent(referer)}` : "";
  return `/api/hls?url=${encodeURIComponent(m3u8Url)}${refParam}`;
}

function normalizeCandidateUrl(raw, baseUrl) {
  if (!raw || typeof raw !== "string") return null;
  const cleaned = raw.trim().replace(/&amp;/g, "&");
  if (
    !cleaned ||
    cleaned.startsWith("javascript:") ||
    cleaned.startsWith("data:") ||
    cleaned.startsWith("about:") ||
    cleaned === "#"
  ) {
    return null;
  }
  try {
    const u = new URL(cleaned, baseUrl);
    if (!["http:", "https:"].includes(u.protocol)) return null;
    return u.toString();
  } catch {
    return null;
  }
}

function isLikelyPlayerUrl(urlStr) {
  if (!urlStr) return false;
  if (NOISE_URL_HINT.test(urlStr)) return false;
  return PLAYER_URL_HINT.test(urlStr);
}

function detectQuality(contextText) {
  if (/\b(4k|2160p|uhd)\b/i.test(contextText)) return "4K";
  if (/\b(1080p|fhd|full\s*hd)\b/i.test(contextText)) return "1080p";
  if (/\b(720p|hd)\b/i.test(contextText)) return "720p";
  if (/\b(480p|sd)\b/i.test(contextText)) return "SD";
  return "HD";
}

function detectLanguage(contextText, defaultLang = "EN") {
  if (/\b(español|espanol|castellano|latino|es|esp)\b/i.test(contextText)) return "ES";
  if (/\b(árabe|arabe|arabic|ar|bein|ssc|koora|yalla)\b|مباشر|العربية/i.test(contextText)) return "AR";
  if (/\b(english|inglés|ingles|en|uk|usa)\b/i.test(contextText)) return "EN";
  if (/\b(português|portugues|pt|br)\b/i.test(contextText)) return "PT";
  if (/\b(français|francais|fr)\b/i.test(contextText)) return "FR";
  return defaultLang;
}

export function extractEmbedSourcesFromHtml(html, pageUrl, providerMeta) {
  const results = [];
  const seen = new Set();

  const pushCandidate = (rawUrl, contextText = "", forcedType = null) => {
    const abs = normalizeCandidateUrl(rawUrl, pageUrl);
    if (!abs || seen.has(abs)) return;
    const isM3u8 = /\.m3u8(\?|$)/i.test(abs);
    if (!isM3u8 && !isLikelyPlayerUrl(abs)) return;

    seen.add(abs);
    const tipo = forcedType || (isM3u8 ? "hls" : "iframe");
    results.push({
      proveedorId: providerMeta.id,
      proveedor: providerMeta.nombre,
      tipo,
      url: tipo === "hls" ? buildHlsUrl(abs, pageUrl) : abs,
      rawUrl: abs,
      referer: pageUrl,
      calidad: detectQuality(`${contextText} ${abs}`),
      idioma: detectLanguage(`${contextText} ${abs}`, providerMeta.idiomaDefault || "EN"),
    });
  };

  const m3u8Regex = /["'](https?:\/\/[^"'\s<>]+\.m3u8(?:\?[^"'\s<>]*)?)["']/gi;
  let match;
  while ((match = m3u8Regex.exec(html)) !== null) {
    pushCandidate(match[1], "m3u8", "hls");
  }

  const tagRegex =
    /<(?:iframe|div|section|a|button|source|video)\b[^>]*(?:src|data-src|data-lazy-src|data-url)\s*=\s*["']([^"']+)["'][^>]*>/gi;
  while ((match = tagRegex.exec(html)) !== null) {
    const fullTag = match[0];
    const attrVal = match[1];
    const isIframeTag = /^<iframe\b/i.test(fullTag);
    if (isIframeTag || PLAYER_URL_HINT.test(attrVal) || /\.m3u8(\?|$)/i.test(attrVal)) {
      pushCandidate(attrVal, fullTag);
    }
  }

  return results.slice(0, 5);
}

function tokenizeQuery(evento) {
  const raw = [evento.local, evento.visitante, evento.liga]
    .filter(Boolean)
    .join(" ")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  return raw
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !["vs", "the", "fc", "cf", "club", "de", "la"].includes(w));
}

function findMatchingEventLinks(html, baseUrl, evento) {
  const tokens = tokenizeQuery(evento);
  if (tokens.length === 0) return [];

  const anchorRegex = /<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  const scored = [];
  const seen = new Set();
  let match;

  while ((match = anchorRegex.exec(html)) !== null) {
    const href = normalizeCandidateUrl(match[1], baseUrl);
    if (!href || seen.has(href) || NOISE_URL_HINT.test(href) || href === baseUrl) continue;
    const text = match[2].replace(/<[^>]+>/g, " ").toLowerCase();
    const hay = `${text} ${href.toLowerCase()}`;
    let hits = 0;
    for (const tk of tokens) {
      if (hay.includes(tk)) hits += 1;
    }
    if (hits > 0) {
      seen.add(href);
      scored.push({ href, hits });
    }
  }

  scored.sort((a, b) => b.hits - a.hits);
  return scored.slice(0, 2).map((s) => s.href);
}

export async function resolverFuente(evento, providerMeta, searchUrls) {
  const queryText = [evento.local, evento.visitante].filter(Boolean).join(" ") || evento.liga || "";
  const candidates = Array.isArray(searchUrls)
    ? searchUrls
    : [providerMeta.buildSearchHurl(queryText, evento)];

  const aggregated = [];
  const seenUrls = new Set();

  for (const pageUrl of candidates) {
    if (aggregated.length >= 5) break;
    try {
      const resp = await fetch(buildProxyUrl(pageUrl, providerMeta.origen));
      if (!resp.ok) continue;
      const html = await resp.text();

      const pushUnique = (src) => {
        if (!seenUrls.has(src.rawUrl) && aggregated.length < 5) {
          seenUrls.add(src.rawUrl);
          aggregated.push(src);
        }
      };

      const unwrapEmbedForHls = async (iframeSrc) => {
        if (iframeSrc.tipo !== "iframe") return;
        try {
          const embResp = await fetch(buildProxyUrl(iframeSrc.rawUrl, iframeSrc.referer));
          if (!embResp.ok) return;
          const embHtml = await embResp.text();
          for (const inner of extractEmbedSourcesFromHtml(embHtml, iframeSrc.rawUrl, providerMeta)) {
            if (inner.tipo === "hls") {
              pushUnique(inner);
            }
          }
        } catch {
          // ignore embed unwrap failure
        }
      };

      const direct = extractEmbedSourcesFromHtml(html, pageUrl, providerMeta);
      for (const src of direct) {
        pushUnique(src);
      }
      for (const src of direct.filter((s) => s.tipo === "iframe").slice(0, 2)) {
        if (aggregated.length >= 5) break;
        await unwrapEmbedForHls(src);
      }

      if (aggregated.length < 2) {
        const eventLinks = findMatchingEventLinks(html, pageUrl, evento);
        for (const evLink of eventLinks) {
          if (aggregated.length >= 5) break;
          const evResp = await fetch(buildProxyUrl(evLink, pageUrl));
          if (!evResp.ok) continue;
          const evHtml = await evResp.text();
          const evSources = extractEmbedSourcesFromHtml(evHtml, evLink, providerMeta);
          for (const src of evSources) {
            pushUnique(src);
          }
          for (const src of evSources.filter((s) => s.tipo === "iframe").slice(0, 2)) {
            if (aggregated.length >= 5) break;
            await unwrapEmbedForHls(src);
          }
        }
      }
    } catch {
      // skip failing URL
    }
  }

  return aggregated.slice(0, 5);
}
