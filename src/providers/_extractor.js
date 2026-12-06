const PLAYER_URL_HINT =
  /(embed|player|stream|live|channel|watch|hls|m3u8|mp4|cast|tv|cdn|sport|play|video|iframe|daddy|wigistream|voodc|poscitechs|crack|meth|buff|vip|canal|albaplayer|blogssimo|tvf90|ftlly|shootinggames)/i;

const NOISE_URL_HINT =
  /(doubleclick|googlesyndication|google-analytics|googletagmanager|facebook\.com\/plugins|platform\.twitter|instagram\.com\/embed|recaptcha|hcaptcha|cloudflareinsights|adsystem|adserver|popads|propeller|exoclick|juicyads|chatango|disqus|llvpn\.com|tawk\.to|acscdn\.com|waust\.at|czernik\.org|capitalhospitals\.org)/i;

const ARABIC_CLUB_ALIASES = {
  "real madrid": ["ريال مدريد", "الريال"],
  barcelona: ["برشلونة", "البارسا"],
  atletico: ["أتلتيكو", "اتلتيكو"],
  sevilla: ["إشبيلية", "اشبيلية"],
  valencia: ["فالنسيا"],
  liverpool: ["ليفربول"],
  arsenal: ["أرسنال", "ارسنال"],
  chelsea: ["تشيلسي"],
  "manchester city": ["مانشستر سيتي", "السيتي"],
  "manchester united": ["مانشستر يونايتد"],
  tottenham: ["توتنهام"],
  newcastle: ["نيوكاسل"],
  bayern: ["بايرن"],
  dortmund: ["دورتموند"],
  psg: ["باريس", "سان جيرمان"],
  juventus: ["يوفنتوس"],
  milan: ["ميلان"],
  inter: ["إنتر", "انتر"],
  napoli: ["نابولي"],
  roma: ["روما"],
  wydad: ["الوداد"],
  raja: ["الرجاء"],
  far: ["الجيش الملكي"],
  berkane: ["نهضة بركان"],
  hassania: ["حسنية أكادير"],
  maghreb: ["المغرب الفاسي"],
  fath: ["الفتح الرباطي"],
  ahly: ["الأهلي"],
  zamalek: ["الزمالك"],
  hilal: ["الهلال"],
  nassr: ["النصر"],
  ittihad: ["الاتحاد"],
};

export function buildProxyUrl(targetUrl, referer = "") {
  const refParam = referer ? `&ref=${encodeURIComponent(referer)}` : "";
  return `/api/proxy?url=${encodeURIComponent(targetUrl)}${refParam}`;
}

export function buildHlsUrl(m3u8Url, referer = "") {
  const refParam = referer ? `&ref=${encodeURIComponent(referer)}` : "";
  return `/api/hls?url=${encodeURIComponent(m3u8Url)}${refParam}`;
}

export function createDirectHlsSource({
  providerMeta,
  m3u8Url,
  referer = "",
  canal = "",
  calidad = "1080p",
  idioma,
}) {
  return {
    proveedorId: providerMeta.id,
    proveedor: providerMeta.nombre,
    canal: canal || providerMeta.nombre,
    tipo: "hls",
    url: buildHlsUrl(m3u8Url, referer || providerMeta.origen),
    rawUrl: m3u8Url,
    referer: referer || providerMeta.origen,
    calidad,
    idioma: idioma || providerMeta.idiomaDefault || "EN",
  };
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

export function detectQuality(contextText) {
  if (/\b(4k|2160p|uhd)\b/i.test(contextText)) return "4K";
  if (/\b(1080p|fhd|full\s*hd)\b/i.test(contextText)) return "1080p";
  if (/\b(720p)\b/i.test(contextText)) return "720p";
  if (/\b(hd|ftlly|publicvm|albaplayer)\b/i.test(contextText)) return "1080p";
  if (/\b(480p|sd)\b/i.test(contextText)) return "SD";
  return "HD";
}

function detectLanguage(contextText, defaultLang = "EN") {
  if (
    /\b(español|espanol|castellano|latino|esp|dsports|tyc|movistar|dazn|espndeportes|tudn|beinsportes|gol|futbollibre|pelotalibre|pirlotv|tarjetarojatv|rojadirecta)\b/i.test(
      contextText
    )
  )
    return "ES";
  if (
    /\b(árabe|arabe|arabic|arabia|bein|ssc|koora|yalla|alba|arryadia|alkass|blogssimo)\b|مباشر|العربية/i.test(
      contextText
    )
  )
    return "AR";
  if (/\b(english|inglés|ingles|eng|sky\s*sports|nbc\s*sports|cbs\s*sports)\b/i.test(contextText))
    return "EN";
  if (/\b(português|portugues|sportv|premiere)\b/i.test(contextText)) return "PT";
  if (/\b(français|francais|canal\+)\b/i.test(contextText)) return "FR";
  return defaultLang;
}

export function extractEmbedSourcesFromHtml(html, pageUrl, providerMeta, canalLabel = "") {
  const results = [];
  const seen = new Set();

  const pushCandidate = (rawUrl, contextText = "", forcedType = null) => {
    const abs = normalizeCandidateUrl(rawUrl, pageUrl);
    if (!abs || seen.has(abs) || NOISE_URL_HINT.test(abs)) return;
    const isM3u8 = /\.m3u8(\?|$)/i.test(abs);
    const isDirectVideo = /\.(mp4|webm)(\?|$)/i.test(abs);
    if (!isM3u8 && !isDirectVideo && !isLikelyPlayerUrl(abs)) return;

    seen.add(abs);
    const tipo = forcedType || (isM3u8 ? "hls" : isDirectVideo ? "html5" : "iframe");
    results.push({
      proveedorId: providerMeta.id,
      proveedor: providerMeta.nombre,
      canal: canalLabel || providerMeta.nombre,
      tipo,
      url:
        tipo === "hls"
          ? buildHlsUrl(abs, pageUrl)
          : tipo === "html5"
          ? buildProxyUrl(abs, pageUrl)
          : abs,
      rawUrl: abs,
      referer: pageUrl,
      calidad: detectQuality(`${contextText} ${canalLabel} ${abs}`),
      idioma: detectLanguage(
        `${contextText} ${canalLabel} ${abs}`,
        providerMeta.idiomaDefault || "EN"
      ),
    });
  };

  const m3u8Regex = /["'](https?:\/\/[^"'\s<>]+\.m3u8(?:\?[^"'\s<>]*)?)["']/gi;
  let match;
  while ((match = m3u8Regex.exec(html)) !== null) {
    pushCandidate(match[1], "m3u8 1080p", "hls");
  }

  const videoFileRegex = /["'](https?:\/\/[^"'\s<>]+\.(?:mp4|webm)(?:\?[^"'\s<>]*)?)["']/gi;
  while ((match = videoFileRegex.exec(html)) !== null) {
    pushCandidate(match[1], "html5 1080p", "html5");
  }

  const tagRegex =
    /<(?:iframe|div|section|a|button|source|video)\b[^>]*(?:src|data-src|data-lazy-src|data-url)\s*=\s*["']([^"']+)["'][^>]*>/gi;
  while ((match = tagRegex.exec(html)) !== null) {
    const fullTag = match[0];
    const attrVal = match[1];
    const isIframeTag = /^<iframe\b/i.test(fullTag);
    if (
      isIframeTag ||
      PLAYER_URL_HINT.test(attrVal) ||
      /\.m3u8(\?|$)/i.test(attrVal) ||
      /\.(mp4|webm)(\?|$)/i.test(attrVal)
    ) {
      pushCandidate(attrVal, fullTag);
    }
  }

  return results.slice(0, 10);
}

export function tokenizeEvent(evento) {
  const raw = [evento.local, evento.visitante, evento.liga]
    .filter(Boolean)
    .join(" ")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  const latin = raw
    .split(/[^a-z0-9]+/)
    .filter(
      (w) =>
        w.length >= 3 &&
        !["vs", "the", "fc", "cf", "club", "de", "la", "pro", "league", "united", "city"].includes(
          w
        )
    );

  const arabicExtras = [];
  for (const [key, aliases] of Object.entries(ARABIC_CLUB_ALIASES)) {
    if (raw.includes(key)) {
      arabicExtras.push(...aliases);
    }
  }
  return { latin, arabic: arabicExtras };
}

export function scoreTextAgainstEvent(text, evento) {
  if (!text) return 0;
  const hay = text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  const { latin, arabic } = tokenizeEvent(evento);
  let score = 0;
  for (const tk of latin) {
    if (hay.includes(tk)) score += 2;
  }
  for (const ar of arabic) {
    if (text.includes(ar)) score += 3;
  }
  return score;
}

function findMatchingEventLinks(html, baseUrl, evento) {
  const { latin, arabic } = tokenizeEvent(evento);
  if (latin.length === 0 && arabic.length === 0) return [];

  const anchorRegex = /<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  const scored = [];
  const seen = new Set();
  let match;

  while ((match = anchorRegex.exec(html)) !== null) {
    const href = normalizeCandidateUrl(match[1], baseUrl);
    if (!href || seen.has(href) || NOISE_URL_HINT.test(href) || href === baseUrl) continue;
    const text = match[2].replace(/<[^>]+>/g, " ").trim();
    const hits = scoreTextAgainstEvent(`${text} ${href}`, evento);
    if (hits > 0) {
      seen.add(href);
      scored.push({ href, hits });
    }
  }

  scored.sort((a, b) => b.hits - a.hits);
  return scored.slice(0, 4).map((s) => s.href);
}

export async function unwrapUrlToHls(
  targetUrl,
  referer,
  providerMeta,
  canalLabel = "",
  calidadHint = "1080p"
) {
  const results = [];
  const seen = new Set();

  const walk = async (url, ref, depth = 0) => {
    if (!url || seen.has(url) || depth > 2) return;
    seen.add(url);

    if (/\.m3u8(\?|$)/i.test(url)) {
      results.push(
        createDirectHlsSource({
          providerMeta,
          m3u8Url: url,
          referer: ref,
          canal: canalLabel || providerMeta.nombre,
          calidad: calidadHint,
          idioma: providerMeta.idiomaDefault,
        })
      );
      return;
    }

    try {
      const resp = await fetch(buildProxyUrl(url, ref || providerMeta.origen));
      if (!resp.ok) return;
      const html = await resp.text();
      const found = extractEmbedSourcesFromHtml(html, url, providerMeta, canalLabel);
      for (const s of found) {
        if (s.tipo === "hls" || s.tipo === "html5") {
          results.push(s);
        } else if (depth < 2) {
          await walk(s.rawUrl, url, depth + 1);
        }
      }
      if (results.length === 0) {
        for (const s of found.filter((x) => x.tipo === "iframe").slice(0, 2)) {
          results.push(s);
        }
      }
    } catch {
      // ignore failed unwrap
    }
  };

  await walk(targetUrl, referer, 0);
  return results;
}

export async function resolverFuente(evento, providerMeta, searchUrls) {
  const queryText = [evento.local, evento.visitante].filter(Boolean).join(" ") || evento.liga || "";
  const candidates = Array.isArray(searchUrls)
    ? searchUrls
    : [providerMeta.buildSearchHurl(queryText, evento)];

  const aggregated = [];
  const seenUrls = new Set();
  const MAX_SOURCES = 10;

  const pushUnique = (src) => {
    if (!seenUrls.has(src.rawUrl) && aggregated.length < MAX_SOURCES) {
      seenUrls.add(src.rawUrl);
      aggregated.push(src);
    }
  };

  const unwrapEmbedForHls = async (iframeSrc, depth = 0) => {
    if (iframeSrc.tipo !== "iframe" || depth >= 2 || aggregated.length >= MAX_SOURCES) return;
    try {
      const embResp = await fetch(buildProxyUrl(iframeSrc.rawUrl, iframeSrc.referer));
      if (!embResp.ok) return;
      const embHtml = await embResp.text();
      const innerList = extractEmbedSourcesFromHtml(
        embHtml,
        iframeSrc.rawUrl,
        providerMeta,
        iframeSrc.canal
      );
      for (const inner of innerList) {
        if (inner.tipo === "hls" || inner.tipo === "html5") {
          pushUnique(inner);
        } else if (depth === 0) {
          await unwrapEmbedForHls(inner, depth + 1);
        }
      }
    } catch {
      // ignore embed unwrap failure
    }
  };

  for (const pageUrl of candidates) {
    if (aggregated.length >= MAX_SOURCES) break;
    try {
      const resp = await fetch(buildProxyUrl(pageUrl, providerMeta.origen));
      if (!resp.ok) continue;
      const html = await resp.text();

      const direct = extractEmbedSourcesFromHtml(html, pageUrl, providerMeta);
      for (const src of direct) {
        pushUnique(src);
      }
      for (const src of direct.filter((s) => s.tipo === "iframe").slice(0, 3)) {
        if (aggregated.length >= MAX_SOURCES) break;
        await unwrapEmbedForHls(src, 0);
      }

      if (aggregated.length < 4) {
        const eventLinks = findMatchingEventLinks(html, pageUrl, evento);
        for (const evLink of eventLinks) {
          if (aggregated.length >= MAX_SOURCES) break;
          const evResp = await fetch(buildProxyUrl(evLink, pageUrl));
          if (!evResp.ok) continue;
          const evHtml = await evResp.text();
          const evSources = extractEmbedSourcesFromHtml(evHtml, evLink, providerMeta);
          for (const src of evSources) {
            pushUnique(src);
          }
          for (const src of evSources.filter((s) => s.tipo === "iframe").slice(0, 3)) {
            if (aggregated.length >= MAX_SOURCES) break;
            await unwrapEmbedForHls(src, 0);
          }
        }
      }
    } catch {
      // skip failing URL
    }
  }

  return aggregated.slice(0, MAX_SOURCES);
}
