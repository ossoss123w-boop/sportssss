import { fetchWithTimeout, inspectProxyForbidden } from "../utils/network.js";

const PLAYER_URL_HINT =
  /(embed|player|playstream|stream|live|channel|watch|hls|m3u8|mp4|cast|tv|cdn|sport|play|video|iframe|daddy|dembed|wigistream|voodc|poscitechs|crack|meth|buff|vip|canal|albaplayer|blogssimo|tvf90|ftlly|shootinggames|footunder|nplayer|tilinhd|taifood|pinkshooters|yalla-max|publicvm\.com|splayer|trengdft\.st|streamer\.st|auraplay\.cfd|futbolenvivo\.cfd|afiyukent\.one|fastvid\.xyz|linkb\.st|sport-s\.st|reportswop\.net|rojadirectavivo\.com|olympicstreams\.io)/i;

const NOISE_URL_HINT =
  /(doubleclick|googlesyndication|google-analytics|googletagmanager|facebook\.com\/plugins|platform\.twitter|instagram\.com\/embed|recaptcha|hcaptcha|cloudflareinsights|adsystem|adserver|popads|propeller|exoclick|juicyads|chatango|disqus|llvpn\.com|tawk\.to|acscdn\.com|waust\.at|czernik\.org|capitalhospitals\.org|waterera\.net|profitableratecpmnetwork\.com|livenswhacked\.com|vbcojhroxkoaf\.online|marksdespitelinear\.com|top-vpn|wyylde|justestslacked|wpnxiswpuyrfn|cogwayskerb|histats\.com|disable-devtool|mksport\.ink|roamersitemise\.com|daffytrainel\.com|geryonlorimer\.click)/i;

const ARABIC_TEAM_ALIASES = {
  "real madrid": ["ريال مدريد", "الريال"],
  athletic: ["أتلتيك", "اتلتيك", "بيلباو", "بلباو"],
  barcelona: ["برشلونة", "البارسا"],
  atletico: ["أتلتيكو", "اتلتيكو"],
  betis: ["بيتيس", "ريال بيتيس"],
  sevilla: ["إشبيلية", "اشبيلية"],
  valencia: ["فالنسيا"],
  osasuna: ["أوساسونا", "اوساسونا"],
  elche: ["إلتشي", "التشي"],
  getafe: ["خيتافي"],
  villarreal: ["فياريال"],
  sociedad: ["سوسيداد", "ريال سوسيداد"],
  girona: ["جيرونا"],
  celta: ["سيلتا"],
  mallorca: ["مايوركا"],
  espanyol: ["إسبانيول", "اسبانيول"],
  malaga: ["مالقا", "ملقة"],
  liverpool: ["ليفربول"],
  arsenal: ["أرسنال", "ارسنال"],
  chelsea: ["تشيلسي"],
  "manchester city": ["مانشستر سيتي", "السيتي"],
  "manchester united": ["مانشستر يونايتد"],
  tottenham: ["توتنهام"],
  newcastle: ["نيوكاسل"],
  sunderland: ["سندرلاند"],
  everton: ["إيفرتون", "ايفرتون"],
  fulham: ["فولهام"],
  aston: ["أستون فيلا", "استون فيلا"],
  brighton: ["برايتون"],
  westham: ["وست هام"],
  bayern: ["بايرن"],
  dortmund: ["دورتموند"],
  leverkusen: ["ليفركوزن"],
  leipzig: ["لايبزيغ"],
  psg: ["باريس", "سان جيرمان"],
  lyon: ["ليون", "أولمبيك ليون"],
  troyes: ["تروا"],
  marseille: ["مارسيليا"],
  monaco: ["موناكو"],
  juventus: ["يوفنتوس"],
  milan: ["ميلان"],
  inter: ["إنتر", "انتر"],
  napoli: ["نابولي"],
  roma: ["روما"],
  lazio: ["لاتسيو"],
  atalanta: ["أتالانتا", "اتالانتا"],
  torino: ["تورينو"],
  genoa: ["جنوى"],
  wydad: ["الوداد"],
  raja: ["الرجاء"],
  far: ["الجيش الملكي"],
  berkane: ["نهضة بركان", "بركان"],
  hassania: ["حسنية أكادير", "أكادير"],
  maghreb: ["المغرب الفاسي"],
  fath: ["الفتح الرباطي"],
  safi: ["أولمبيك آسفي", "آسفي"],
  ahly: ["الأهلي"],
  zamalek: ["الزمالك"],
  hilal: ["الهلال"],
  nassr: ["النصر"],
  ittihad: ["الاتحاد"],
  kholood: ["الخلود"],
  khulood: ["الخلود"],
  hazem: ["الحزم"],
  hazm: ["الحزم"],
  taawon: ["التعاون"],
  taawoun: ["التعاون"],
  shabab: ["الشباب"],
  ahli: ["الأهلي", "الاهلي"],
  ettifaq: ["الاتفاق"],
  fateh: ["الفتح"],
  fayha: ["الفيحاء"],
  qadsiah: ["القادسية"],
  qadisiyah: ["القادسية"],
  khaleej: ["الخليج"],
  okhdood: ["الأخدود", "الاخدود"],
  akhdoud: ["الأخدود", "الاخدود"],
  raed: ["الرائد"],
  riyadh: ["الرياض"],
  orubah: ["العروبة"],
  damac: ["ضمك"],
  neom: ["نيوم"],
  leeds: ["ليدز"],
  wolves: ["وولفرهامبتون", "ولفرهامبتون"],
  wolverhampton: ["وولفرهامبتون", "ولفرهامبتون"],
  millwall: ["ميلوول"],
  abha: ["أبها", "ابها"],
  rayo: ["رايو", "فاليكانو"],
  vallecano: ["فاليكانو"],
  forest: ["نوتنغهام", "نوتنجهام"],
  brentford: ["برينتفورد"],
  bournemouth: ["بورنموث"],
  palace: ["كريستال بالاس"],
};

const STOP_TOKENS = new Set([
  "vs",
  "the",
  "fc",
  "cf",
  "sc",
  "ac",
  "cd",
  "ud",
  "sd",
  "rc",
  "club",
  "team",
  "de",
  "la",
  "el",
  "los",
  "las",
  "pro",
  "league",
  "cup",
  "united",
  "city",
  "real",
  "sport",
  "sports",
  "athletic",
]);

export function buildProxyUrl(targetUrl, referer = "") {
  const refParam = referer ? `&ref=${encodeURIComponent(referer)}` : "";
  return `/api/proxy?url=${encodeURIComponent(targetUrl)}${refParam}`;
}

export function buildHlsUrl(m3u8Url, referer = "") {
  const refParam = referer ? `&ref=${encodeURIComponent(referer)}` : "";
  return `/api/hls?url=${encodeURIComponent(m3u8Url)}${refParam}`;
}

export function isCloudflareSafeUrl(urlStr) {
  try {
    const u = new URL(urlStr);
    if (!["http:", "https:"].includes(u.protocol)) return false;
    const port = u.port;
    if (port && !["80", "443", "8080", "8443"].includes(port)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function createDirectHlsSource({
  providerMeta,
  m3u8Url,
  referer = "",
  canal = "",
  calidad = "1080p",
  idioma,
  exacto = true,
  verificado = false,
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
    exacto,
    verificado,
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
    if (!isCloudflareSafeUrl(u.toString())) return null;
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
  if (/\b(4k|2160p|uhd|3840x2160)\b/i.test(contextText)) return "4K";
  if (/\b(1080p|fhd|full\s*hd|1920x1080)\b/i.test(contextText)) return "1080p";
  if (/\b(720p|1280x720)\b/i.test(contextText)) return "720p";
  if (/\b(hd|ftlly|publicvm|albaplayer)\b/i.test(contextText)) return "720p";
  if (/\b(540p|480p|360p|sd)\b/i.test(contextText)) return "SD";
  return "720p";
}

function detectLanguage(contextText, defaultLang = "EN") {
  if (
    /\b(español|espanol|castellano|latino|esp|dsports|tyc|movistar|dazn|espndeportes|tudn|beinsportes|gol|futbollibre|pelotalibre|pirlotv|tarjetarojatv|rojadirecta|footunder)\b/i.test(
      contextText
    )
  ) {
    return "ES";
  }
  if (
    /\b(árabe|arabe|arabic|arabia|bein|ssc|koora|yalla|alba|arryadia|alkass|blogssimo|pinkshooters|shootinggames)\b|مباشر|العربية/i.test(
      contextText
    )
  ) {
    return "AR";
  }
  if (/\b(english|inglés|ingles|eng|sky\s*sports|nbc\s*sports|cbs\s*sports)\b/i.test(contextText)) {
    return "EN";
  }
  return defaultLang;
}

export function extractEmbedSourcesFromHtml(
  html,
  pageUrl,
  providerMeta,
  canalLabel = "",
  exacto = true
) {
  const results = [];
  const seen = new Set();

  const pushCandidate = (rawUrl, contextText = "", forcedType = null, trustEmbed = false) => {
    const abs = normalizeCandidateUrl(rawUrl, pageUrl);
    if (!abs || seen.has(abs) || NOISE_URL_HINT.test(abs)) return;
    const isM3u8 = /\.m3u8(\?|$)/i.test(abs);
    const isDirectVideo = /\.(mp4|webm)(\?|$)/i.test(abs);
    if (!isM3u8 && !isDirectVideo && !trustEmbed && !isLikelyPlayerUrl(abs)) return;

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
      exacto,
      verificado: false,
    });
  };

  // Decode escaped URLs (e.g. https:\/\/cdn.example.com\/live\/stream.m3u8)
  const normalizedHtml = html.replace(/\\\//g, "/");

  const m3u8Regex = /["'`](https?:\/\/[^"'`\s<>]+\.m3u8(?:\?[^"'`\s<>]*)?)["'`]/gi;
  let match;
  while ((match = m3u8Regex.exec(normalizedHtml)) !== null) {
    pushCandidate(match[1], "m3u8", "hls");
  }

  // Player config literals (file/source/hls/STREAM_URL/manifestUrl) including relative .m3u8 paths
  const configMediaRegex =
    /(?:file|source|src|hls(?:_?url)?|stream(?:_?url)?|manifest(?:_?url)?|playlist(?:_?url)?|url)\s*[:=]\s*["'`]((?:https?:\/\/|\/)[^"'`\s<>]+\.m3u8(?:\?[^"'`\s<>]*)?)["'`]/gi;
  while ((match = configMediaRegex.exec(normalizedHtml)) !== null) {
    pushCandidate(match[1], "player config m3u8", "hls");
  }

  const videoFileRegex = /["'`](https?:\/\/[^"'`\s<>]+\.(?:mp4|webm)(?:\?[^"'`\s<>]*)?)["'`]/gi;
  while ((match = videoFileRegex.exec(normalizedHtml)) !== null) {
    pushCandidate(match[1], "html5", "html5");
  }

  // Decode literal atob('...') / window.atob('...') and variable-assigned Base64 URLs
  const atobRegex = /(?:window\.)?atob\(\s*["']([A-Za-z0-9+/=]{8,})["']\s*\)/gi;
  while ((match = atobRegex.exec(html)) !== null) {
    try {
      const decoded = atob(match[1]).trim();
      if (/^(?:https?:\/\/|\/[a-z0-9_.-])/i.test(decoded)) {
        pushCandidate(decoded, "atob embed");
      }
    } catch {
      // ignore invalid base64
    }
  }

  if (/\batob\s*\(/i.test(html)) {
    const base64VarRegex =
      /(?:const|let|var)\s+[A-Za-z_$][\w$]*\s*=\s*["']([A-Za-z0-9+/=]{12,})["']/gi;
    while ((match = base64VarRegex.exec(html)) !== null) {
      try {
        const decoded = atob(match[1]).trim();
        if (/^(?:https?:\/\/|\/[a-z0-9_.-])/i.test(decoded)) {
          pushCandidate(decoded, "atob var embed");
        }
      } catch {
        // ignore invalid base64
      }
    }
  }

  // Player JSON objects & JS-assigned iframe URLs (e.g. f.src = "https://streamer.st/...", {"url":"...","type":"iframe"})
  const scriptIframeRegex =
    /(?:\.src\s*=\s*["'`](https?:\/\/[^"'`\s<>]+)["'`]|"url"\s*:\s*"(https?:\/\/[^"\\\s<>]+)"\s*,\s*"type"\s*:\s*"iframe")/gi;
  while ((match = scriptIframeRegex.exec(normalizedHtml)) !== null) {
    const cand = match[1] || match[2];
    if (cand && !/\.(?:js|css|png|jpg|jpeg|svg|webp|ico|woff2?)(?:\?|$)/i.test(cand)) {
      pushCandidate(cand, "script iframe", "iframe", true);
    }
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
      pushCandidate(attrVal, fullTag, null, isIframeTag);
    }
  }

  return results.slice(0, 10);
}

const LATIN_TRANSLIT_SYNONYMS = {
  kholood: ["khulood", "khulud"],
  khulood: ["kholood", "khulud"],
  hazem: ["hazm"],
  hazm: ["hazem"],
  taawon: ["taawoun"],
  taawoun: ["taawon"],
  qadsiah: ["qadisiyah", "qadisiya"],
  qadisiyah: ["qadsiah", "qadisiya"],
  okhdood: ["akhdoud", "okhdoud"],
  akhdoud: ["okhdood"],
  orubah: ["orooba", "oruba"],
  fayha: ["feiha", "faiha"],
  ettifaq: ["ittifaq", "etifaq"],
  athletic: ["bilbao"],
};

function normalizeLatin(str = "") {
  return String(str)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function normalizeTranslitToken(token = "") {
  if (token.length < 5) return token;
  return token.replace(/oo|ou/g, "u").replace(/ee/g, "i");
}

function buildSideMatchers(teamName = "") {
  const norm = normalizeLatin(teamName);
  const words = norm
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !STOP_TOKENS.has(w));
  const rawTokens = norm.split(/[^a-z0-9]+/).filter((w) => w.length >= 3);

  const baseLatin = words.length > 0 ? words : rawTokens;
  const latinSet = new Set(baseLatin);
  for (const w of baseLatin) {
    const syns = LATIN_TRANSLIT_SYNONYMS[w];
    if (syns) {
      for (const s of syns) latinSet.add(s);
    }
    const tr = normalizeTranslitToken(w);
    if (tr !== w) latinSet.add(tr);
  }
  const compact = norm.replace(/[^a-z0-9]/g, "");
  if (compact.length >= 6) {
    latinSet.add(compact);
  }

  const arabic = [];
  for (const [key, aliases] of Object.entries(ARABIC_TEAM_ALIASES)) {
    if (norm.includes(key)) {
      arabic.push(...aliases);
    }
  }
  return { latin: [...latinSet], arabic };
}

function sideMatchesText(normText, compactNormText, rawText, matcher) {
  const translitText = normalizeTranslitToken(normText);
  for (const tk of matcher.latin) {
    if (
      normText.includes(tk) ||
      translitText.includes(tk) ||
      (tk.length >= 6 && compactNormText.includes(tk))
    ) {
      return true;
    }
  }
  for (const ar of matcher.arabic) {
    if (rawText.includes(ar)) return true;
  }
  return false;
}

/**
 * Strict match scoring: prevents wrong sports (e.g. Real Madrid Basketball vs Real Madrid Football)
 * and prevents partial single-word overlaps on "vs" fixtures from matching unrelated games.
 */
export function scoreStrictEventMatch(text, evento) {
  if (!text || !evento) return 0;
  const norm = normalizeLatin(text);
  const compactNorm = norm.replace(/[^a-z0-9]/g, "");

  // Sport mismatch guard
  if (evento.deporte === "Futbol") {
    if (/(baloncesto|basketball|liga endesa|nba|euroliga|euroleague|tenis|tennis|wta|atp|ufc|mma|f1|formula 1|motogp|nfl)/i.test(norm)) {
      return 0;
    }
  } else if (evento.deporte === "Baloncesto") {
    if (/(futbol|football|soccer|laliga|premier league|champions league|botola|ufc|mma|formula 1)/i.test(norm)) {
      return 0;
    }
  } else if (evento.deporte === "MMA") {
    if (/(futbol|football|soccer|laliga|premier|nba|baloncesto|formula 1)/i.test(norm)) {
      return 0;
    }
  }

  const localMatcher = buildSideMatchers(evento.local || "");
  const visitanteMatcher = buildSideMatchers(evento.visitante || "");

  if (evento.visitante) {
    const hitLocal = sideMatchesText(norm, compactNorm, text, localMatcher);
    const hitVisitante = sideMatchesText(norm, compactNorm, text, visitanteMatcher);
    if (!hitLocal || !hitVisitante) {
      return 0;
    }
    return 10;
  }

  // Single-subject event (F1 GP, UFC card, Golf tournament, Cycling race)
  const soloTokens = [
    ...localMatcher.latin,
    ...buildSideMatchers(evento.liga || "").latin,
  ];
  let hits = 0;
  for (const tk of new Set(soloTokens)) {
    if (norm.includes(tk)) hits += 1;
  }
  if (hits >= 2) return hits * 3;
  if (hits === 1 && (soloTokens.length === 1 || norm.includes(normalizeLatin(evento.local || "")))) {
    return 4;
  }
  return 0;
}

function safeDecodeUri(str = "") {
  try {
    return decodeURIComponent(str);
  } catch {
    return str;
  }
}

export function findMatchingEventLinks(html, baseUrl, evento) {
  const anchorRegex = /<a\b[^>]*href\s*=\s*["']([^"']+)["']([^>]*)>([\s\S]*?)<\/a>/gi;
  const scored = [];
  const seen = new Set();
  let match;

  while ((match = anchorRegex.exec(html)) !== null) {
    const href = normalizeCandidateUrl(match[1], baseUrl);
    if (!href || seen.has(href) || NOISE_URL_HINT.test(href) || href === baseUrl) continue;
    const attrs = match[2] || "";
    const aria = (attrs.match(/aria-label\s*=\s*["']([^"']+)["']/i) || [])[1] || "";
    const innerText = match[3].replace(/<[^>]+>/g, " ").trim();
    const decodedHref = safeDecodeUri(href);
    const label = `${aria} ${innerText} ${decodedHref}`.trim();
    const score = scoreStrictEventMatch(label, evento);
    if (score > 0) {
      seen.add(href);
      scored.push({ href, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 4).map((s) => s.href);
}

export async function unwrapUrlToHls(
  targetUrl,
  referer,
  providerMeta,
  canalLabel = "",
  calidadHint = "720p",
  exacto = true,
  options = {}
) {
  const { signal = null, onRejectedHost = null, fallbackOnFail = false } = options;
  const results = [];
  const seen = new Set();
  let proxyRejectedAtRoot = false;

  const walk = async (url, ref, depth = 0) => {
    if (signal?.aborted) return;
    if (!url || seen.has(url) || depth > 4 || !isCloudflareSafeUrl(url)) return;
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
          exacto,
          verificado: false,
        })
      );
      return;
    }

    try {
      const resp = await fetchWithTimeout(
        buildProxyUrl(url, ref || providerMeta.origen),
        {},
        3200,
        signal
      );
      if (resp.status === 403) {
        const blocked = await inspectProxyForbidden(resp, url, "proxy");
        if (blocked?.rejectedHost) {
          if (depth === 0) proxyRejectedAtRoot = true;
          onRejectedHost?.(blocked);
        }
        return;
      }
      if (!resp.ok) return;
      const html = await resp.text();
      const found = extractEmbedSourcesFromHtml(html, url, providerMeta, canalLabel, exacto);
      const directMedia = found.filter((s) => s.tipo === "hls" || s.tipo === "html5");
      for (const s of directMedia) {
        results.push(s);
      }

      // En túneles reales tipo splayer/albaplayer, conservar el iframe limpio como respaldo si el .m3u8 no verifica
      if (directMedia.length > 0 && depth > 0 && /\/splayer\/|publicvm\.com/i.test(url)) {
        results.push({
          proveedorId: providerMeta.id,
          proveedor: providerMeta.nombre,
          canal: canalLabel || providerMeta.nombre,
          tipo: "iframe",
          url,
          rawUrl: url,
          referer: ref || providerMeta.origen,
          calidad: calidadHint,
          idioma: providerMeta.idiomaDefault || "EN",
          exacto,
          verificado: false,
        });
      }

      if (directMedia.length === 0) {
        const iframes = found.filter((s) => s.tipo === "iframe").slice(0, 2);
        if (depth < 4 && iframes.length > 0) {
          await Promise.allSettled(iframes.map((ifr) => walk(ifr.rawUrl, url, depth + 1)));
        }
        // Keep clean deepest embed iframe as exact-match fallback
        if (results.length === 0 && iframes.length > 0) {
          results.push(iframes[0]);
        } else if (results.length === 0 && depth > 0) {
          results.push({
            proveedorId: providerMeta.id,
            proveedor: providerMeta.nombre,
            canal: canalLabel || providerMeta.nombre,
            tipo: "iframe",
            url,
            rawUrl: url,
            referer: ref || providerMeta.origen,
            calidad: calidadHint,
            idioma: providerMeta.idiomaDefault || "EN",
            exacto,
            verificado: false,
          });
        }
      }
    } catch {
      // ignore unwrap failure
    }
  };

  await walk(targetUrl, referer, 0);

  const isBareCategoryUrl =
    /(?:\/live-stream\/[^/]+\/v\d+\/?$|\/[a-z-]+-streams?\d*\/?$|\/sports\/[^/]+\/?$|\/sportsurge-[^/]+\/?$|\/(?:mmastreams|boxingstream|soccerstreams|nflstreams|nbastreams|nhlstreams|mlbstreams|fighting-sports-stream|football-sports-stream|mma-sports-stream|boxing-sports-stream|basketball-sports-stream)\/?$)/i.test(
      targetUrl
    );

  // Nunca perder un embed ya emparejado exactamente (p. ej. si el paso intermedio da 403/timeout),
  // pero nunca devolver páginas de búsqueda o índice genérico sin reproductor.
  if (
    fallbackOnFail &&
    results.length === 0 &&
    !signal?.aborted &&
    isCloudflareSafeUrl(targetUrl) &&
    !NOISE_URL_HINT.test(targetUrl) &&
    !isBareCategoryUrl &&
    !/[?&]s=|\/matches-today\/?$/i.test(targetUrl)
  ) {
    results.push({
      proveedorId: providerMeta.id,
      proveedor: providerMeta.nombre,
      canal: canalLabel || providerMeta.nombre,
      tipo: "iframe",
      url: targetUrl,
      rawUrl: targetUrl,
      referer: referer || providerMeta.origen,
      calidad: calidadHint,
      idioma: providerMeta.idiomaDefault || "EN",
      exacto,
      verificado: false,
      ...(proxyRejectedAtRoot ? { proxyBlocked: true } : {}),
    });
  }

  return results;
}

function parseMasterManifestVariants(manifest) {
  const rawLines = manifest.split(/\r?\n/).map((l) => l.trim());
  const variants = [];
  for (let i = 0; i < rawLines.length; i += 1) {
    const line = rawLines[i];
    if (!/^#EXT-X-STREAM-INF:/i.test(line)) continue;
    const resMatch = line.match(/RESOLUTION=(\d+)x(\d+)/i);
    const bwMatch = line.match(/BANDWIDTH=(\d+)/i);
    const width = resMatch ? Number(resMatch[1]) : 0;
    const height = resMatch ? Number(resMatch[2]) : 0;
    const bandwidth = bwMatch ? Number(bwMatch[1]) : 0;
    let uri = "";
    for (let j = i + 1; j < rawLines.length; j += 1) {
      if (rawLines[j] && !rawLines[j].startsWith("#")) {
        uri = rawLines[j];
        break;
      }
    }
    if (uri) {
      variants.push({ width, height, bandwidth, uri });
    }
  }
  variants.sort((a, b) => (b.height - a.height) || (b.bandwidth - a.bandwidth));
  return variants;
}

function qualityFromResolution(maxWidth, maxHeight, fallback = "720p") {
  if (maxHeight >= 2160 || maxWidth >= 3840) return "4K";
  if (maxHeight >= 1080 || maxWidth >= 1920) return "1080p";
  if (maxHeight >= 720 || maxWidth >= 1280) return "720p";
  if (maxHeight >= 480) return "480p";
  if (maxHeight > 0) return "SD";
  return fallback;
}

/**
 * Fast pre-flight verification through the actual /api/hls + /api/proxy path.
 * Parses real #EXT-X-STREAM-INF RESOLUTION=WxH (e.g. 1920x1080 vs 1280x720)
 * and verifies the highest-resolution variant segment in <=3.5s.
 */
function extractSafeHost(rawUrl = "") {
  try {
    return new URL(rawUrl).hostname || "";
  } catch {
    return "";
  }
}

export async function probeHlsSource(source, options = {}) {
  const { signal = null, onRejectedHost = null } = options;
  if (!source || source.tipo !== "hls") return source;
  const targetHost = extractSafeHost(source.rawUrl || source.url);
  try {
    const resp = await fetchWithTimeout(source.url, {}, 3500, signal);
    if (resp.status === 403) {
      const blocked = await inspectProxyForbidden(resp, source.rawUrl || source.url, "hls");
      if (blocked?.rejectedHost) onRejectedHost?.(blocked);
      const errHost = blocked?.rejectedHost || targetHost;
      return {
        ...source,
        verificado: false,
        rejectedHost: blocked?.rejectedHost || "",
        probeError: { code: 403, host: errHost, reason: `HTTP 403 en ${errHost || "origen"}` },
      };
    }
    if (!resp.ok) {
      return {
        ...source,
        verificado: false,
        probeError: {
          code: resp.status,
          host: targetHost,
          reason: `HTTP ${resp.status} en ${targetHost || "origen"}`,
        },
      };
    }
    const manifest = await resp.text();
    if (!manifest.includes("#EXTM3U")) {
      return {
        ...source,
        verificado: false,
        probeError: {
          code: 502,
          host: targetHost,
          reason: `Respuesta sin #EXTM3U en ${targetHost || "origen"}`,
        },
      };
    }

    const streamClass = resp.headers.get("X-BM-Stream-Class") || "";
    const variants = parseMasterManifestVariants(manifest);
    const bestVariant = variants[0] || null;
    const maxWidth = bestVariant?.width || 0;
    const maxHeight = bestVariant?.height || 0;
    const resolucionExacta =
      maxWidth > 0 && maxHeight > 0 ? `${maxWidth}x${maxHeight}` : "";
    const realQuality = qualityFromResolution(
      maxWidth,
      maxHeight,
      source.calidad || "720p"
    );

    const lines = manifest
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith("#"));

    if (lines.length === 0) {
      return {
        ...source,
        verificado: false,
        streamClass,
        probeError: {
          code: 404,
          host: targetHost,
          reason: `Manifiesto vacío en ${targetHost || "origen"}`,
        },
      };
    }

    const isApiHls = (u) => u.startsWith("/api/hls") || /^https?:\/\/[^/]+\/api\/hls\b/i.test(u);
    const isApiProxy = (u) =>
      u.startsWith("/api/proxy") || /^https?:\/\/[^/]+\/api\/proxy\b/i.test(u);

    const firstUri = bestVariant?.uri || lines[0];
    if (isApiHls(firstUri)) {
      const varResp = await fetchWithTimeout(firstUri, {}, 3500, signal);
      if (varResp.status === 403) {
        const blocked = await inspectProxyForbidden(varResp, firstUri, "hls");
        if (blocked?.rejectedHost) onRejectedHost?.(blocked);
        const errHost = blocked?.rejectedHost || targetHost;
        return {
          ...source,
          calidad: realQuality,
          maxHeight,
          resolucionExacta,
          streamClass,
          rejectedHost: blocked?.rejectedHost || "",
          verificado: false,
          probeError: { code: 403, host: errHost, reason: `HTTP 403 en ${errHost || "variante"}` },
        };
      }
      if (!varResp.ok) {
        return {
          ...source,
          calidad: realQuality,
          maxHeight,
          resolucionExacta,
          streamClass,
          verificado: false,
          probeError: {
            code: varResp.status,
            host: targetHost,
            reason: `HTTP ${varResp.status} en ${targetHost || "variante"}`,
          },
        };
      }
      const varText = await varResp.text();
      if (!varText.includes("#EXTM3U")) {
        return {
          ...source,
          calidad: realQuality,
          maxHeight,
          resolucionExacta,
          verificado: false,
          probeError: {
            code: 502,
            host: targetHost,
            reason: `Variante inválida (sin #EXTM3U) en ${targetHost || "origen"}`,
          },
        };
      }
      const segLine = varText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .find((l) => l && !l.startsWith("#"));
      if (segLine && isApiProxy(segLine)) {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 3500);
        try {
          const segResp = await fetch(segLine, { signal: ctrl.signal });
          clearTimeout(timer);
          ctrl.abort();
          return {
            ...source,
            calidad: realQuality,
            maxHeight,
            resolucionExacta,
            verificado: segResp.ok,
            ...(segResp.ok
              ? {}
              : {
                  probeError: {
                    code: segResp.status,
                    host: targetHost,
                    reason: `HTTP ${segResp.status} en segmento (${targetHost || "CDN"})`,
                  },
                }),
          };
        } catch (segErr) {
          clearTimeout(timer);
          const isTimeout = segErr?.name === "AbortError";
          return {
            ...source,
            calidad: realQuality,
            maxHeight,
            resolucionExacta,
            verificado: false,
            probeError: {
              code: isTimeout ? "TIMEOUT" : "CORS/RED",
              host: targetHost,
              reason: isTimeout
                ? `Timeout en segmento (${targetHost || "CDN"})`
                : `CORS o error de red en segmento (${targetHost || "CDN"})`,
            },
          };
        }
      }
      return {
        ...source,
        calidad: realQuality,
        maxHeight,
        resolucionExacta,
        verificado: true,
      };
    }

    if (isApiProxy(firstUri)) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 3500);
      try {
        const segResp = await fetch(firstUri, { signal: ctrl.signal });
        clearTimeout(timer);
        ctrl.abort();
        return {
          ...source,
          calidad: realQuality,
          maxHeight,
          resolucionExacta,
          verificado: segResp.ok,
          ...(segResp.ok
            ? {}
            : {
                probeError: {
                  code: segResp.status,
                  host: targetHost,
                  reason: `HTTP ${segResp.status} en segmento (${targetHost || "CDN"})`,
                },
              }),
        };
      } catch (segErr) {
        clearTimeout(timer);
        const isTimeout = segErr?.name === "AbortError";
        return {
          ...source,
          calidad: realQuality,
          maxHeight,
          resolucionExacta,
          verificado: false,
          probeError: {
            code: isTimeout ? "TIMEOUT" : "CORS/RED",
            host: targetHost,
            reason: isTimeout
              ? `Timeout en segmento (${targetHost || "CDN"})`
              : `CORS o error de red en segmento (${targetHost || "CDN"})`,
          },
        };
      }
    }

    return {
      ...source,
      calidad: realQuality,
      maxHeight,
      resolucionExacta,
      streamClass,
      verificado: true,
    };
  } catch (err) {
    const isTimeout = err?.name === "AbortError";
    return {
      ...source,
      verificado: false,
      probeError: {
        code: isTimeout ? "TIMEOUT" : "CORS/RED",
        host: targetHost,
        reason: isTimeout
          ? `Timeout al conectar con ${targetHost || "origen"}`
          : `Error CORS o de red hacia ${targetHost || "origen"}`,
      },
    };
  }
}

export async function resolverFuente(evento, providerMeta, searchUrls, options = {}) {
  const { signal = null, onRejectedHost = null } = options;
  const queryText = [evento.local, evento.visitante].filter(Boolean).join(" ") || evento.liga || "";
  const candidates = (
    Array.isArray(searchUrls)
      ? searchUrls
      : [providerMeta.buildSearchHurl(queryText, evento)]
  ).slice(0, 3);

  const aggregated = [];
  const seenUrls = new Set();
  const MAX_SOURCES = 8;

  const pushUnique = (src) => {
    if (!seenUrls.has(src.rawUrl) && aggregated.length < MAX_SOURCES) {
      seenUrls.add(src.rawUrl);
      aggregated.push(src);
    }
  };

  await Promise.allSettled(
    candidates.map(async (pageUrl) => {
      if (signal?.aborted) return;
      try {
        const resp = await fetchWithTimeout(
          buildProxyUrl(pageUrl, providerMeta.origen),
          {},
          3200,
          signal
        );
        if (resp.status === 403) {
          const blocked = await inspectProxyForbidden(resp, pageUrl, "proxy");
          if (blocked?.rejectedHost) onRejectedHost?.(blocked);
          return;
        }
        if (!resp.ok) return;
        const html = await resp.text();

        // Strict matching: only follow anchor links on the schedule page that match BOTH teams/event!
        const eventLinks = findMatchingEventLinks(html, pageUrl, evento).slice(0, 3);
        if (eventLinks.length > 0 && !signal?.aborted) {
          const unwrappedList = await Promise.allSettled(
            eventLinks.map((evLink) =>
              unwrapUrlToHls(
                evLink,
                pageUrl,
                providerMeta,
                providerMeta.nombre,
                "720p",
                true,
                { signal, onRejectedHost, fallbackOnFail: true }
              )
            )
          );
          for (const res of unwrappedList) {
            if (res.status !== "fulfilled") continue;
            for (const s of res.value) {
              pushUnique(s);
            }
          }
        }

        // Only extract direct iframes/m3u8 on the page itself if the page URL or title itself matches the event
        const pageTitleMatch = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || "";
        if (
          aggregated.length === 0 &&
          scoreStrictEventMatch(`${pageTitleMatch} ${pageUrl}`, evento) > 0
        ) {
          const direct = extractEmbedSourcesFromHtml(
            html,
            pageUrl,
            providerMeta,
            providerMeta.nombre,
            true
          );
          for (const src of direct) {
            pushUnique(src);
          }
        }
      } catch {
        // skip failing URL
      }
    })
  );

  return aggregated.slice(0, MAX_SOURCES);
}
