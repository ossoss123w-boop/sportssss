/**
 * BYMONTANA Sports — Cloudflare Worker autónomo (ES Modules) — Fase 1B
 *
 * Despliegue automático: conectado desde GitHub a Cloudflare Workers Builds
 * mediante `wrangler.toml` (main = "worker/index.js"). No tiene imports
 * relativos ni dependencias externas.
 *
 * Recursos configurados en wrangler.toml:
 *   - Binding KV: RANKING_KV (ID: f4e218474f254e369e790f284d4ad576)
 *   - Cron Trigger: *\/10 * * * * (144 escrituras KV/día, bajo el tope de 1.000/día)
 *
 * Capacidades Fase 1B:
 *   - /api/health y /api/ranking con caché de 90 s (Map en *.workers.dev, caches.default en dominio propio).
 *   - /api/proxy con validación SSRF fail-closed (ALLOWED_HOSTS + subdominios + bloqueo de IPs privadas),
 *     redirect: "manual" revalidando cada salto, HTMLRewriter en streaming de una sola pasada,
 *     sanitizador anti-popups y shim ligero que excluye segmentos en modo económico.
 *   - /api/hls en modo económico por defecto (solo manifiestos, #EXT-X-KEY y #EXT-X-MAP; segmentos directos
 *     salvo ?full=1), con clasificación honesta A/B/C (abierto / token-en-URL / DRM).
 */

// -----------------------------------------------------------------------------
// 1. Configuración editable (CORS, lista blanca SSRF fail-closed y targets)
// -----------------------------------------------------------------------------

const RANKING_KV_KEY = "ranking:v1";
const RANKING_CACHE_TTL_MS = 90 * 1000;
const RANKING_CACHE_TTL_SECONDS = 90;
const MAX_MEMORY_CACHE_ENTRIES = 100;
const MAX_HEALTH_TARGETS = 35;
const HEALTH_FETCH_TIMEOUT_MS = 4500;
const MAX_HEALTH_SUBREQUESTS = 40;
const MAX_ROLLING_SAMPLES = 24;

const PROXY_FETCH_TIMEOUT_MS = 7000;
const MAX_REDIRECT_HOPS = 5;
const MAX_MANIFEST_BYTES = 2 * 1024 * 1024;
const MAX_HTML_BYTES = 5 * 1024 * 1024;
const MAX_PROXY_POST_BYTES = 1 * 1024 * 1024;
const MANIFEST_CACHE_TTL_SECONDS = 4;
const MANIFEST_CACHE_TTL_MS = MANIFEST_CACHE_TTL_SECONDS * 1000;

/**
 * Orígenes permitidos para CORS.
 * Los subdominios ais-dev / ais-pre de AI Studio se validan por regex HTTPS estricta,
 * nunca mediante subcadenas truncadas ni .includes().
 * El propio origen del Worker (p. ej. https://sportssss.ossoss123w.workers.dev) siempre
 * se permite automáticamente mediante `origin === workerOrigin`.
 * NOTA: Origin y Referer pueden falsificarse fuera del navegador; es disuasión, no autenticación.
 */
const ALLOWED_ORIGINS = [
  // Origen de GitHub Pages asociado al repo https://github.com/ossoss123w-boop/sportsss
  "https://ossoss123w-boop.github.io",

  // Previews y desarrollo de Google AI Studio (regex estricta HTTPS)
  /^https:\/\/ais-dev-[a-z0-9-]+(?:\.[a-z0-9-]+)*\.run\.app$/i,
  /^https:\/\/ais-pre-[a-z0-9-]+(?:\.[a-z0-9-]+)*\.run\.app$/i,
];

/**
 * Lista blanca SSRF (fail-closed): si queda vacía, /api/proxy y /api/hls devuelven 403.
 * Se permiten coincidencia exacta y subdominios (hostname === h || hostname.endsWith("." + h)).
 * Si un CDN secundario devuelve 403, revisa `rejectedHost` en el JSON de respuesta.
 */
const ALLOWED_HOSTS = [
  "ppv.st",
  "api.ppv.st",
  "api.wqxag.com",
  "tarjetarojatv.uk",
  "rojadirectatv.icu",
  "futbollibrehoy.org",
  "futbollibretv.world",
  "pelotalibretotal.org",
  "pirlo.store",
  "pelotalibretv.nl",
  "yalla-shoot.trade",
  "yallashoot.store",
  "yallalive.st",
  "nkorat.net",
  "yalla3.club",
  "kora4live.com",
  "kora-tv.tv",
  "koora365.com",
  "hdbeinmatch.com",
  "beiinmatch.club",
  "thedaddy.pk",
  "thedaddy.li",
  "thedaddy.to",
  "dlstreams.pk",
  "dembed.st",
  "streameast24.st",
  "gostreameast.one",
  "vipbox.ga",
  "vipbox.live",
  "liveleagues.st",
  "vipleague.li",
  "fawanews.sc",
  "sportsurge.uno",
  "methstreamstv.cc",
  "crackstreams.io",
  "ms.buffstream.io",
  "totalsportekplus.me",
  "sportlemon.net",
  "tiz-cycling.tv",
  // Embeds/mirrors devueltos por las agendas de tus propios adaptadores (según tus capturas)
  "imatchtv.site",
  "tvrojadirecta.me",
  "futbollibreaqui.org",
  "tarjetaroja.info",
  "koorativ.info",
  "futbolperu.online",
  "enpelotas.online",
  "as-kooora.com",
  "depelotas.site",
  "methstreamstv.site",
  "total-sportek.cfd",
  "shoot.land",
  "yalla4.website",
  "korahd.net",
  "tarjetarojatv.gold",
  "tarjetarojatv.center",
  "footunder.online",
  "tvf90.com",
  "tv-90.com",
  "ftlly.com",
  "streamtp10.com",
  "streamer.st",
  "live-cycling-tiz.stream",
  "streameastcoast.com",
  "sportsframe.me",
  // Nuevos proveedores, embeds y mirrors verificados (ES / AR / EN)
  "adstrim.quest",
  "soccer-player-3463.pages.dev",
  "futbolenvivo.cfd",
  "futbollibrehd.org",
  "koora-live.tv",
  "shoot-yalla.com",
  "koora.city",
  "yallakhaleej.online",
  "pinkshooters.com",
  "buffstream.io",
  "kingdome.top",
  "1fora.com",
  "xstream.st",
  "embdlol.st",
  "streamec.st",
  "rigiy.st",
  "footybite.info.pl",
  "mlbbox.me",
  "ppvfree.website",
  "ronaldo7.io",
  "cricstreamstv.tv",
  "ecrackstreams.me",
  "crackstreams.so",
  "olympicstreams.io",
  "strm-api.org",
  "streameast24.app",
  "streameast-24.com",
  "streameasthd.app",
  "albaadani.com",
  // CDNs y hosts oficiales (y sus saltos de redirección) de los canales TV 24/7 (src/services/tvChannels.js)
  "amagi.tv",
  "dc1644a9jazgj.cloudfront.net",
  "d3b6q2ou5kp8ke.cloudfront.net",
  "d11k1mnrgfposz.cloudfront.net",
  "d36r8jifhgsk5j.cloudfront.net",
  "production-public.tubi.io",
  "aegis-cloudfront.tubi.video",
  "d63fabad.wurl.com",
  "6c849fb3.wurl.com",
  "af7a8b4e.wurl.com",
  "886bd3fbc782459f8de7555d32d7e9ce.mediatailor.us-west-2.amazonaws.com",
  "directes-tv-int.3catdirectes.cat",
  "rtvelivestream.rtve.es",
  "rmtv.akamaized.net",
  "jmp2.uk",
  "pluto.tv",
  "kwtspta.cdn.mangomolo.com",
  "kwtsplta.cdn.mangomolo.com",
  "partneta.cdn.mgmlcdn.com",
  "partwota.cdn.mgmlcdn.com",
  "jrtv-live.ercdn.net",
  "andam.uk",
  "imn-live.esite-lab.com",
  "5c7b683162943.streamlock.net",
  "shootinggames1.com",
  "san.publicvm.com",
  "papsess.publicvm.com",
  "xiteme3311.publicvm.com",
  "suuiiiii.publicvm.com",
  "edge02.cdn.omxx.net",
  "plutotv.net",
  "streams2.sofast.tv",
  "nosignal1.antenaplay.ro",
  "fighthls.persiana.live",
  "linear-253.frequency.stream",
  "6f972d29.wurl.com",
  "rpn.bozztv.com",
  "especial7tv.gestec-video.com",
  "cdn-redge.media",
  "d2qh3gh0k5vp3v.cloudfront.net",
  "shd-gcp-live.edgenextcdn.net",
  "cdn.live.easybroadcast.io",
  "token.easybroadcast.io",
  "snrt.player.easybroadcast.io",
  "edge13.vedge.infomaniak.com",
  "blogssimo.blogspot.com",
  "dai.google.com",
  "yallapro.xyz",
  "cdn.ylpkooralive.online",
  "siiir.online",
  "cuttingfame.net",
  "la18hd.su",
  "tutvlive.xyz",
  "korax90.co",
  // Rotating Cloudflare Pages players & active embed hosts (AdStrim / FutbolLibre / RojaDirecta)
  "pages.dev",
  "darcon.pt",
  "publicvm.com",
  "la14hd.com",
  "la12hd.com",
  "la10hd.com",
  "streamtp1.com",
  "streamtp2.com",
  "streamtp3.com",
  "voodc.com",
  "wigistream.to",
  "poscitechs.shop",
  "futbollibre.nu",
  "pelotalibre.org",
  "librefutboltv.su",
  "rojadirectaenvivo.pl",
  "tarjetarojatv.online",
  "pelotalibretv.online",
  "ppvservices.st",
  "jwplatform.com",
  "jwpcdn.com",
  "jwpsrv.com",
  "cdnpeer.net",
  "ftlly.com",
  "cloudfront.net",
  "akamaized.net",
  "akamaihd.net",
  "fastly.net",
  "b-cdn.net",
  "bunnycdn.com",
  "newkso.ru",
  "wikihz.ru",
  "cookiewebplay.xyz",
  "streamtp.live",
  "streamtp.com",
  "streamtp11.com",
  "streamtp12.com",
  // Expansión global: ES / LATAM / Mundo Árabe (beIN / SSC / Alkass / AD / OnTime) / Europa / EE.UU.
  "shahid.mbc.net",
  "snrtlive.ma",
  "snrt.ma",
  "adsports.ae",
  "adtv.ae",
  "ontime.com",
  "yalla-live.us",
  "kora-online.tv",
  "kora-star.com",
  "koraplus.com",
  "koora2live.com",
  "yallakora.com",
  "yallashoot-new.com",
  "yalla-shoot.io",
  "yalla-shoot.cc",
  "koora-live.online",
  "streamed.su",
  "streamed.pk",
  "embedme.top",
  "vipstreams.in",
  "rr.vipstreams.in",
  "rbtv77.com",
  "rbtvplus.com",
  "footybite.to",
  "footybite.com",
  "totalsportek.to",
  "totalsportek.pro",
  "totalsportek.army",
  "streameast.app",
  "streameast.gd",
  "streameast.sk",
  "crackstreams.dev",
  "methstreams.com",
  "buffstreams.sx",
  "sportsurge.club",
  "vipleague.im",
  "vipbox.lc",
  "streamfree.to",
  "sporttuna.pro",
  "tvsportslive.fr",
  "streamonsport.ru",
  "livetv.sx",
  "cdnlive.tv",
  "cdn-live.tv",
  "wikisport.best",
  "topembed.pw",
  "plytv.me",
  "embedhd.org",
  "sportsbox.click",
  "antenasport.ru",
  "f1livegp.me",
  "latifistreams.com",
  "goluch.com",
  "rojadirectaenvivo.club",
  "librefutboltv.net",
  "pelotalibretv.su",
  "tarjetarojatvenvivo.fr",
  "futbollibre.su",
  "megadeportes.online",
  "televisionlibre.net",
  "tvlibre.online",
  "tele-libre.org",
  "streamgoto.lc",
  "streamtp4.com",
  "streamtp5.com",
  "la12hd.su",
  "la14hd.su",
  "edgenextcdn.net",
  "mangomolo.com",
  "mgmlcdn.com",
  "ercdn.net",
  "akamaized.net",
  "edgecastcdn.net",
  "llnwd.net",
  "hlsjs.video-dev.org",
  "video-dev.org",
  "mux.com",
  "stream.mux.com",
  "livepush.io",
  "cloudflarestream.com",
  "videodelivery.net",
  "cdn24.me",
  "cdn77.org",
  "cdn123.pro",
  "playhls.xyz",
  "hls-live.xyz",
  "livetv.sx",
  "livetv952.me",
  "tvp69.xyz",
  "azplay59.me",
  "aliez.tv",
  "totalsporteki.boats",
  "totalsporteki.surf",
  "matchlivenow.live",
  "b-shoot.com",
  "ksohls.ru",
  "optimserve.shop",
  "chaosdie.net",
];

/**
 * Los 26 adaptadores actuales del proyecto (máximo 35 URLs por ejecución de Cron).
 * scheduled() salta automáticamente cualquier entrada con "TODO" o sin URL http(s) válida.
 */
const HEALTH_TARGETS = [
  // APIs JSON / Endpoints directos
  { id: "ppv-st", healthUrl: "https://api.ppv.st/api/streams" },
  { id: "adstrim", healthUrl: "https://adstrim.quest/api/matches" },
  { id: "pelota-libre", healthUrl: "https://api.wqxag.com/diaries.json" },
  { id: "tarjetarojatv", healthUrl: "https://www.tarjetarojatv.center/agendarojatx.json" },

  // Adaptadores en Español
  { id: "futbol-libre", healthUrl: "https://futbollibrehoy.org/" },
  { id: "futbolenvivo", healthUrl: "https://futbollibreaqui.org/" },
  { id: "rojadirecta", healthUrl: "https://rojadirectatv.icu/" },
  { id: "pirlotv", healthUrl: "https://pirlo.store/" },

  // Adaptadores en Árabe
  { id: "yalla-shoot", healthUrl: "https://yalla-shoot.trade/matches-today/" },
  { id: "kooralive", healthUrl: "https://yallalive.st/today-matches/" },
  { id: "kora4live", healthUrl: "https://kora4live.com/today-matches/" },
  { id: "bein-match", healthUrl: "https://hdbeinmatch.com/" },
  { id: "koora-live-tv", healthUrl: "https://koora-live.tv/" },
  { id: "yalla-koora-arabia", healthUrl: "https://yallakhaleej.online/" },

  // Adaptadores en Inglés / Global
  { id: "daddylive", healthUrl: "https://thedaddy.pk/" },
  { id: "livetv-sx", healthUrl: "https://livetv.sx/enx/" },
  { id: "streameast", healthUrl: "https://www.streameast24.st/home2" },
  { id: "vipbox", healthUrl: "https://vipbox.lc/schedule/livenow" },
  { id: "vipleague", healthUrl: "https://liveleagues.st/" },
  { id: "fawanews", healthUrl: "https://www.fawanews.sc/" },
  { id: "sportsurge", healthUrl: "https://www.sportsurge.uno/" },
  { id: "methstreams", healthUrl: "https://methstreamstv.cc/" },
  { id: "crackstreams", healthUrl: "https://crackstreams.io/" },
  { id: "buffstreams", healthUrl: "https://ms.buffstream.io/" },
  { id: "totalsportek", healthUrl: "https://totalsportekplus.me/" },
  { id: "sportlemon", healthUrl: "https://sportlemon.net/" },
  { id: "tiz-cycling", healthUrl: "https://tiz-cycling.tv/" },
];

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const TV_UA_RE = /(VIDAA|Tizen|web0S|WebOS|Android TV|SmartTV|SMART-TV|Hisense|BRAVIA|AFT|Roku|NetCast|Viera)/i;
const TV_BROWSER_UA =
  "Mozilla/5.0 (Linux; Android 11; SMART-TV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

// Extensiones de segmentos de vídeo/audio excluidas del proxy en modo económico.
// Coste: proxificar segmentos consume entre 600 y 1.800 req/h por espectador y agota la cuota.
const SEGMENT_EXT_RE = /\.(?:ts|m4s|aac|mp4|cmfv|cmfa)(?:$|\?|#)/i;
const PLAYLIST_EXT_RE = /\.m3u8(?:$|\?|#)/i;

// CDNs seguros que deben cargarse directos (sin gastar subrequests ni cuota del Worker)
const BYPASS_CDN_HOSTS = new Set([
  "challenges.cloudflare.com",
  "fonts.googleapis.com",
  "fonts.gstatic.com",
  "cdn.jsdelivr.net",
  "unpkg.com",
  "cdnjs.cloudflare.com",
  "content.jwplatform.com",
  "ssl.p.jwpcdn.com",
  "cdn.clappr.io",
]);

// Dominios de publicidad/popunder/rastreo para filtrar por URL corta (sin regex globales)
const AD_SCRIPT_URL_RE =
  /(?:aclib|acscdn\.com|czernik\.org|marksdespitelinear\.com|profitableratecpmnetwork\.com|livenswhacked\.com|vbcojhroxkoaf\.online|waterera\.net|embed\.tawk\.to|runpop|popads|popcash|exoclick|juicyads|propellerads|adsterra|hilltopads|clickadu|monetag|realsrv\.com|magsrv\.com|onclickalgo\.com|popunder\.net|tsyndicate\.com|trafficjunky\.net|trafficstars\.com|ero-advertising|popmyads|bidgear|adnxs\.com|wyylde|top-vpn|capitalhospitals\.org|imasdk\.googleapis\.com|pubads\.g\.doubleclick|betteradsystem|a-ads\.com|coinzilla|bitmedia|admaven|adcash|clickaine|galaksion|richads|adspyglass|vdo\.ai|llvpn\.com|justestslacked|wpnxiswpuyrfn|cogwayskerb|histats\.com|waust\.at|disable-devtool|doubleclick\.net|googlesyndication\.com|googleadservices\.com|taboola\.com|outbrain\.com|roamersitemise\.com|daffytrainel\.com|ppof\.net|visariomedia\.com|zduqzqlvp\.com|tawxetolpu\.com|d13k7prax1yi04\.cloudfront\.net|cloud3-easiness925\.workers\.dev)/i;

// Tokens breves para neutralizar scripts inline de popunders y trampas anti-sandbox en HTMLRewriter
const AD_INLINE_TOKEN_RE =
  /(?:ZpQw9XkLmN8c3vR3|x4G9Tq2Kw6R7v1Dy3P0B5N8Lc9M2zF|runPop|runAutoTag|aclib|popads|exoclick|juicyads|puJsDomain|openWindowIFrame|openWindowA|disable-devtool|embed\.tawk\.to|waterera\.net|llvpn\.com|justestslacked|wpnxiswpuyrfn|cogwayskerb|histats\.com|ADCASH_ZONE_ID|first-click-ad|COUNTRY_LINKS|hasAttribute\(["']sandbox["']\)|\/block\.html)/i;

// Tokens exactos de clase CSS (comparación mediante Set, nunca subcadenas)
// Esto evita falsos positivos como header, load, loading, shadow, fade o read.
const AD_CLASS_TOKENS = new Set([
  "ad",
  "ads",
  "advert",
  "advertisement",
  "sponsor",
  "popup",
  "adsbygoogle",
  "ad-banner",
  "ad-container",
  "ad-overlay",
  "ad-slot",
  "ad-unit",
  "ad-wrapper",
  "adsbox",
  "adbox",
  "banner-ad",
  "clickjack",
  "floating-ad",
  "overlay-ad",
  "pop-overlay",
  "popunder",
  "popup-ad",
  "popup-overlay",
  "preroll-ad",
  "sponsor-banner",
  "sticky-ad",
]);

// Parámetros de rastreo a eliminar de URLs
const TRACKING_PARAMS = new Set([
  "fbclid",
  "gclid",
  "dclid",
  "msclkid",
  "yclid",
  "mc_eid",
  "mc_cid",
  "ref_src",
  "igshid",
  "_ga",
  "_gl",
]);

const INLINE_OPACITY_ZERO_RE = /(?:^|;)\s*opacity\s*:\s*0(?:\.0+)?\s*(?:;|!|$)/i;
const SAFE_CLICKJACK_TAGS = new Set(["a", "div", "span", "section", "aside", "ins"]);
const ROOT_INLINE_EVENTS = [
  "onclick",
  "onmousedown",
  "onmouseup",
  "onpointerdown",
  "onpointerup",
  "ontouchstart",
  "onauxclick",
];

const TOKEN_QUERY_PARAMS_RE =
  /(?:^|[?&])(?:token|sig|signature|exp|expires|hdnts|wmsAuthSign|Policy|Key-Pair-Id|hash|auth|md5)=/i;
const DRM_KEYFORMAT_RE =
  /(?:edef8ba9-79d6-4ace-a3c8-27dcd51d21ed|com\.apple\.streamingkeydelivery|9a04f079-9840-4286-ab92-e65be0885f95)/i;

// -----------------------------------------------------------------------------
// 2. Caché en memoria (fallback para *.workers.dev)
// -----------------------------------------------------------------------------

/**
 * En *.workers.dev, caches.default NO lanza excepción: put() no guarda y match()
 * devuelve siempre undefined. Por eso NO se usa try/catch para detectarlo; se
 * calcula isWorkersDev dentro de fetch() a partir de new URL(request.url).hostname.
 *
 * IMPORTANTE: este Map en memoria muere automáticamente cuando Cloudflare recicla
 * la instancia del Worker (solo persiste mientras la instancia esté caliente).
 * Tiene un tope estricto de 100 entradas y expiración por TTL.
 */
const memoryCache = new Map();

function getMemoryCache(key) {
  const entry = memoryCache.get(key);
  if (!entry) return null;
  if (Date.now() >= entry.expiresAt) {
    memoryCache.delete(key);
    return null;
  }
  memoryCache.delete(key);
  memoryCache.set(key, entry);
  return entry;
}

function setMemoryCache(key, body, contentType, ttlMs = RANKING_CACHE_TTL_MS) {
  const now = Date.now();
  for (const [k, v] of memoryCache.entries()) {
    if (now >= v.expiresAt) memoryCache.delete(k);
  }
  while (memoryCache.size >= MAX_MEMORY_CACHE_ENTRIES) {
    const oldestKey = memoryCache.keys().next().value;
    if (oldestKey === undefined) break;
    memoryCache.delete(oldestKey);
  }
  memoryCache.set(key, {
    body,
    contentType,
    expiresAt: now + ttlMs,
    storedAt: now,
  });
}

// -----------------------------------------------------------------------------
// 3. Utilidades CORS y respuestas JSON
// -----------------------------------------------------------------------------

function isAllowedOrigin(origin, workerOrigin) {
  if (!origin || typeof origin !== "string") return false;
  if (origin === workerOrigin) return true;

  let parsed;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  const normalized = parsed.origin;

  for (const rule of ALLOWED_ORIGINS) {
    if (typeof rule === "string") {
      if (rule.includes("PLACEHOLDER-")) continue;
      if (normalized === rule) return true;
    } else if (rule instanceof RegExp) {
      if (rule.test(normalized)) return true;
    }
  }
  return false;
}

function buildCorsHeaders(origin, workerOrigin) {
  const base = {
    "Access-Control-Allow-Methods": "GET, HEAD, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Accept, Range",
    "Access-Control-Expose-Headers":
      "Content-Length, Content-Type, X-Cache, X-BM-HLS-Mode, X-BM-Stream-Class, X-BM-Sanitizer",
    Vary: "Origin",
  };
  if (origin && isAllowedOrigin(origin, workerOrigin)) {
    return {
      ...base,
      "Access-Control-Allow-Origin": origin,
    };
  }
  return base;
}

function jsonResponse(payload, status, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      ...extraHeaders,
    },
  });
}

// -----------------------------------------------------------------------------
// 4. Validación SSRF fail-closed y manejo manual de redirecciones
// -----------------------------------------------------------------------------

function normalizeHostname(raw) {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.+$/, "");
}

function isPrivateOrReservedIpv4(ip) {
  const parts = ip.split(".").map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return false;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local / metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && parts[2] === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15
  if (a >= 224) return true; // multicast y reservado
  return false;
}

function isPrivateOrReservedHost(hostname) {
  if (!hostname) return true;
  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname.endsWith(".home.arpa")
  ) {
    return true;
  }

  // IPv4 estándar
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname)) {
    return isPrivateOrReservedIpv4(hostname);
  }

  // Formas numéricas / hex / octales ambiguas
  if (/^(?:0x[0-9a-f]+|\d+)$/i.test(hostname)) {
    return true;
  }

  // IPv6
  if (hostname.includes(":")) {
    if (hostname === "::" || hostname === "::1") return true;
    const lower = hostname.toLowerCase();
    // IPv4 mapeado en IPv6 (decimal o hex)
    if (lower.startsWith("::ffff:")) {
      const tail = lower.slice(7);
      if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(tail)) {
        return isPrivateOrReservedIpv4(tail);
      }
      const hexPair = tail.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
      if (hexPair) {
        const hi = parseInt(hexPair[1], 16);
        const lo = parseInt(hexPair[2], 16);
        const ipv4 = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
        return isPrivateOrReservedIpv4(ipv4);
      }
    }
    const firstGroup = lower.split(":")[0] || "0";
    const firstVal = parseInt(firstGroup, 16);
    if (!Number.isNaN(firstVal)) {
      if ((firstVal & 0xfe00) === 0xfc00) return true; // fc00::/7 (ULA)
      if ((firstVal & 0xffc0) === 0xfe80) return true; // fe80::/10 (link-local)
      if ((firstVal & 0xff00) === 0xff00) return true; // ff00::/8 (multicast)
    }
    return false;
  }

  // Hosts de una sola etiqueta sin punto (p. ej. "metadata")
  if (!hostname.includes(".")) return true;
  return false;
}

function isHostInAllowlist(hostname) {
  if (!Array.isArray(ALLOWED_HOSTS) || ALLOWED_HOSTS.length === 0) {
    return false;
  }
  const cleanHost = normalizeHostname(hostname);
  for (const rawAllowed of ALLOWED_HOSTS) {
    const allowed = normalizeHostname(rawAllowed);
    if (!allowed) continue;
    if (allowed.includes("*")) {
      const regexPattern =
        "^" +
        allowed
          .split("*")
          .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
          .join("[a-z0-9-]+") +
        "$";
      if (new RegExp(regexPattern, "i").test(cleanHost)) {
        return true;
      }
      continue;
    }
    if (cleanHost === allowed || cleanHost.endsWith(`.${allowed}`)) {
      return true;
    }
  }
  return false;
}

function validateProxyTarget(rawUrl, workerOrigin) {
  if (!Array.isArray(ALLOWED_HOSTS) || ALLOWED_HOSTS.length === 0) {
    return {
      ok: false,
      status: 403,
      error: "Lista blanca ALLOWED_HOSTS vacía (fail-closed)",
      rejectedHost: "",
    };
  }

  let parsed;
  try {
    parsed = new URL(String(rawUrl || "").trim());
  } catch {
    return { ok: false, status: 400, error: "URL inválida", rejectedHost: "" };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return {
      ok: false,
      status: 403,
      error: "Protocolo no permitido (solo http/https)",
      rejectedHost: normalizeHostname(parsed.hostname),
    };
  }

  if (parsed.username || parsed.password) {
    return {
      ok: false,
      status: 403,
      error: "No se permiten credenciales incrustadas en la URL",
      rejectedHost: normalizeHostname(parsed.hostname),
    };
  }

  const hostname = normalizeHostname(parsed.hostname);
  let workerHostname = "";
  try {
    workerHostname = normalizeHostname(new URL(workerOrigin).hostname);
  } catch {
    workerHostname = "";
  }

  if (hostname === workerHostname || parsed.origin === workerOrigin) {
    return {
      ok: false,
      status: 400,
      error: "No se permite auto-proxy",
      rejectedHost: hostname,
    };
  }

  if (isPrivateOrReservedHost(hostname)) {
    return {
      ok: false,
      status: 403,
      error: "Destino privado, loopback o reservado bloqueado",
      rejectedHost: hostname,
    };
  }

  if (!isHostInAllowlist(hostname)) {
    return {
      ok: false,
      status: 403,
      error: "Host no permitido en ALLOWED_HOSTS",
      rejectedHost: hostname,
    };
  }

  return { ok: true, url: parsed.toString(), parsed, hostname };
}

function sanitizeReferer(rawRef, fallbackOrigin) {
  if (!rawRef || typeof rawRef !== "string") return `${fallbackOrigin}/`;
  try {
    const parsed = new URL(rawRef.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return `${fallbackOrigin}/`;
    }
    const host = normalizeHostname(parsed.hostname);
    if (isPrivateOrReservedHost(host)) {
      return `${fallbackOrigin}/`;
    }
    return parsed.toString();
  } catch {
    return `${fallbackOrigin}/`;
  }
}

function buildUpstreamHeaders(targetUrl, referer, extraContentType = "", rangeHeader = "", clientUa = "", clientLang = "", method = "GET", clientAccept = "") {
  const u = new URL(targetUrl);
  const effectiveRef = sanitizeReferer(referer, u.origin);
  let effectiveOrigin = u.origin;
  try {
    effectiveOrigin = new URL(effectiveRef).origin;
  } catch {
    effectiveOrigin = u.origin;
  }
  const userAgent = TV_UA_RE.test(String(clientUa || "")) ? TV_BROWSER_UA : BROWSER_UA;
  const safeLang =
    typeof clientLang === "string" && /^[a-zA-Z0-9,;=.\s-]{2,64}$/.test(clientLang.trim())
      ? clientLang.trim()
      : "es-ES,es;q=0.9,en;q=0.8,ar;q=0.7";
  const safeAccept =
    typeof clientAccept === "string" &&
    clientAccept.trim().length > 0 &&
    clientAccept.trim().length <= 256 &&
    !/[\r\n]/.test(clientAccept)
      ? clientAccept.trim()
      : "text/html,application/xhtml+xml,application/xml;q=0.9,application/vnd.apple.mpegurl,application/x-mpegURL,*/*;q=0.8";
  const headers = {
    "User-Agent": userAgent,
    Accept: safeAccept,
    "Accept-Language": safeLang,
    Referer: effectiveRef,
  };
  // Enviar Origin solo en métodos no-seguros (POST, etc.) para no disparar 403 WAF en GET/HEAD
  if (method !== "GET" && method !== "HEAD") {
    headers.Origin = effectiveOrigin;
  }
  if (extraContentType) {
    headers["Content-Type"] = extraContentType;
  }
  if (rangeHeader) {
    headers.Range = rangeHeader;
  }
  return headers;
}

async function fetchWithSafeRedirects(initialUrl, workerOrigin, referer, options = {}) {
  let currentCheck = validateProxyTarget(initialUrl, workerOrigin);
  if (!currentCheck.ok) {
    return { ok: false, check: currentCheck };
  }

  let currentUrl = currentCheck.url;
  let method = String(options.method || "GET").toUpperCase();
  if (!["GET", "HEAD", "POST"].includes(method)) {
    method = "GET";
  }
  let body = method === "POST" ? options.body : null;
  let contentType = method === "POST" ? options.contentType || "" : "";
  const rangeHeader = options.range || "";
  const clientUa = options.clientUa || "";
  const clientLang = options.clientLang || "";
  const clientAccept = options.clientAccept || "";
  const fetchTimeoutMs =
    Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : PROXY_FETCH_TIMEOUT_MS;

  for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), fetchTimeoutMs);
    let response;
    try {
      response = await fetch(currentUrl, {
        method,
        headers: buildUpstreamHeaders(currentUrl, referer, contentType, rangeHeader, clientUa, clientLang, method, clientAccept),
        body,
        redirect: "manual",
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }

    const isRedirect =
      response.status === 301 ||
      response.status === 302 ||
      response.status === 303 ||
      response.status === 307 ||
      response.status === 308;

    if (!isRedirect) {
      return {
        ok: true,
        response,
        effectiveUrl: currentUrl,
        redirects: hop,
      };
    }

    const location = response.headers.get("Location") || "";
    if (response.body && typeof response.body.cancel === "function") {
      await response.body.cancel().catch(() => {});
    }

    if (!location) {
      return {
        ok: false,
        check: {
          ok: false,
          status: 502,
          error: "Redirección sin cabecera Location",
          rejectedHost: "",
        },
      };
    }

    if (hop === MAX_REDIRECT_HOPS) {
      return {
        ok: false,
        check: {
          ok: false,
          status: 502,
          error: "Demasiadas redirecciones",
          rejectedHost: "",
        },
      };
    }

    let nextUrl;
    try {
      nextUrl = new URL(location, currentUrl).toString();
    } catch {
      return {
        ok: false,
        check: {
          ok: false,
          status: 400,
          error: "Cabecera Location inválida en redirección",
          rejectedHost: "",
        },
      };
    }

    currentCheck = validateProxyTarget(nextUrl, workerOrigin);
    if (!currentCheck.ok) {
      return {
        ok: false,
        check: {
          ...currentCheck,
          error: `Redirección bloqueada: ${currentCheck.error}`,
          hop: hop + 1,
        },
      };
    }

    currentUrl = currentCheck.url;
    if (response.status === 301 || response.status === 302 || response.status === 303) {
      method = "GET";
      body = null;
      contentType = "";
    }
  }

  return {
    ok: false,
    check: { ok: false, status: 502, error: "Límite de redirecciones alcanzado", rejectedHost: "" },
  };
}

// -----------------------------------------------------------------------------
// 5. Utilidades de URL, tracking y clasificación HLS A/B/C
// -----------------------------------------------------------------------------

function stripTrackingParams(urlObj) {
  let changed = false;
  for (const key of Array.from(urlObj.searchParams.keys())) {
    const lower = key.toLowerCase();
    if (lower.startsWith("utm_") || TRACKING_PARAMS.has(lower)) {
      urlObj.searchParams.delete(key);
      changed = true;
    }
  }
  return changed;
}

function classifyHlsStream(manifestText, manifestUrl) {
  if (DRM_KEYFORMAT_RE.test(manifestText)) {
    return "C-drm";
  }
  if (/^#EXT-X-KEY:[^\r\n]*METHOD=SAMPLE-AES/im.test(manifestText) && /KEYFORMAT=/i.test(manifestText)) {
    return "C-drm";
  }
  if (TOKEN_QUERY_PARAMS_RE.test(manifestUrl)) {
    return "B-token";
  }
  // Revisar solo una muestra breve de líneas no vacías para no disparar el presupuesto de CPU
  const lines = manifestText.split(/\r?\n/);
  let inspected = 0;
  for (let i = 0; i < lines.length && inspected < 25; i += 1) {
    const line = lines[i].trim();
    if (!line || line.startsWith("#")) continue;
    inspected += 1;
    if (TOKEN_QUERY_PARAMS_RE.test(line)) {
      return "B-token";
    }
  }
  return "A-direct";
}

function rewriteM3u8Manifest(
  manifestText,
  baseUrl,
  referer,
  requestOrigin,
  { proxySegments = false } = {}
) {
  const base = new URL(baseUrl);
  const refValue = sanitizeReferer(referer || baseUrl, base.origin);
  const refParam = `&ref=${encodeURIComponent(refValue)}`;
  const fullParam = proxySegments ? "&full=1" : "";

  const resolveSafe = (rawUri) => {
    const trimmed = String(rawUri || "").trim();
    if (!trimmed) return "";
    try {
      const u = new URL(trimmed, base);
      if (u.protocol !== "http:" && u.protocol !== "https:") return "";
      stripTrackingParams(u);
      if (
        base.searchParams.has("token") &&
        base.searchParams.has("token_path") &&
        u.hostname === base.hostname
      ) {
        for (const key of ["token", "token_path", "expires"]) {
          const val = base.searchParams.get(key);
          if (val && !u.searchParams.has(key)) {
            u.searchParams.set(key, val);
          }
        }
      }
      return u.toString();
    } catch {
      return "";
    }
  };

  const formatTargetUri = (resolved, kind) => {
    if (!resolved) return "";
    if (kind === "playlist") {
      return `${requestOrigin}/api/hls?url=${encodeURIComponent(resolved)}${refParam}${fullParam}`;
    }
    if (kind === "control") {
      return `${requestOrigin}/api/proxy?url=${encodeURIComponent(resolved)}${refParam}`;
    }
    // Modo económico por defecto: segmentos directos sin pasar por el Worker
    if (!proxySegments) {
      return resolved;
    }
    return `${requestOrigin}/api/proxy?url=${encodeURIComponent(resolved)}${refParam}`;
  };

  return manifestText
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (trimmed.startsWith("#")) {
        const isKeyOrMap =
          /^#EXT-X-KEY:/i.test(trimmed) || /^#EXT-X-MAP:/i.test(trimmed);
        const isMediaOrIframePlaylist =
          /^#EXT-X-MEDIA:/i.test(trimmed) || /^#EXT-X-I-FRAME-STREAM-INF:/i.test(trimmed);

        return line.replace(/URI="([^"]+)"/gi, (fullMatch, uri) => {
          const resolved = resolveSafe(uri);
          if (!resolved) return fullMatch;
          if (isMediaOrIframePlaylist || PLAYLIST_EXT_RE.test(resolved)) {
            return `URI="${formatTargetUri(resolved, "playlist")}"`;
          }
          if (isKeyOrMap) {
            return `URI="${formatTargetUri(resolved, "control")}"`;
          }
          return `URI="${formatTargetUri(resolved, "segment")}"`;
        });
      }

      const resolved = resolveSafe(trimmed);
      if (!resolved) return line;
      const isPlaylist = PLAYLIST_EXT_RE.test(resolved);
      return formatTargetUri(resolved, isPlaylist ? "playlist" : "segment");
    })
    .join("\n");
}

// -----------------------------------------------------------------------------
// 6. Sanitizador HTMLRewriter en streaming (una pasada) + shim anti-popups
// -----------------------------------------------------------------------------

function buildRuntimeProxyShim(effectiveUrl, proxyOrigin, referer, proxySegments = false, parentOrigin = "") {
  const safeUrl = JSON.stringify(effectiveUrl);
  const safeProxyOrigin = JSON.stringify(proxyOrigin || "");
  const safeParentOrigin = JSON.stringify(parentOrigin || proxyOrigin || "*");
  const safeRef = JSON.stringify(referer || effectiveUrl);
  const safeProxySegments = proxySegments ? "true" : "false";

  return `<script data-bymontana-proxy="1">(function(){
var UPSTREAM_URL=${safeUrl};
var UPSTREAM_ORIGIN=(function(){try{return new URL(UPSTREAM_URL).origin}catch(e){return""}})();
var PROXY_ORIGIN=${safeProxyOrigin}||(typeof window!=="undefined"?window.location.origin:"");
var PARENT_ORIGIN=${safeParentOrigin}||PROXY_ORIGIN||"*";
var UPSTREAM_REF=${safeRef};
var PROXY_SEGMENTS=${safeProxySegments};
var SEGMENT_RE=/\\.(?:ts|m4s|aac|mp4|cmfv|cmfa)(?:$|\\?|#)/i;
var PLAYLIST_RE=/\\.m3u8(?:$|\\?|#)/i;
var BYPASS_RE=/(?:challenges\\.cloudflare\\.com|fonts\\.googleapis\\.com|fonts\\.gstatic\\.com|cdn\\.jsdelivr\\.net|unpkg\\.com|cdnjs\\.cloudflare\\.com|content\\.jwplatform\\.com|ssl\\.p\\.jwpcdn\\.com|cdn\\.clappr\\.io)/i;
var AD_URL_RE=/(?:aclib|acscdn\\.com|czernik\\.org|marksdespitelinear\\.com|profitableratecpmnetwork\\.com|livenswhacked\\.com|vbcojhroxkoaf\\.online|waterera\\.net|embed\\.tawk\\.to|runpop|popads|popcash|exoclick|juicyads|propellerads|adsterra|hilltopads|clickadu|monetag|realsrv\\.com|magsrv\\.com|onclickalgo\\.com|popunder\\.net|tsyndicate\\.com|trafficjunky\\.net|trafficstars\\.com|ero-advertising|popmyads|bidgear|adnxs\\.com|wyylde|top-vpn|capitalhospitals\\.org|imasdk\\.googleapis\\.com|pubads\\.g\\.doubleclick|betteradsystem|a-ads\\.com|coinzilla|bitmedia|admaven|adcash|clickaine|galaksion|richads|adspyglass|vdo\\.ai|llvpn\\.com|justestslacked|wpnxiswpuyrfn|cogwayskerb|histats\\.com|waust\\.at|disable-devtool|doubleclick\\.net|googlesyndication\\.com|googleadservices\\.com|taboola\\.com|outbrain\\.com|roamersitemise\\.com|daffytrainel\\.com|ppof\\.net|visariomedia\\.com|zduqzqlvp\\.com|tawxetolpu\\.com|d13k7prax1yi04\\.cloudfront\\.net|cloud3-easiness925\\.workers\\.dev)/i;
var POP_FN_RE=/(?:ZpQw9XkLmN8c3vR3|x4G9Tq2Kw6R7v1Dy3P0B5N8Lc9M2zF|window\\.open|_blank|popunder|runPop|aclib|popads|exoclick|puJsDomain|openWindowIFrame|openWindowA|top\\.location|parent\\.location|clickCount|click_count|popCount|adCount|openTab|newTab|waterera|tawk\\.to|first-click-ad|ADCASH_ZONE_ID)/i;
var discoveredHls={};
function notifyHlsDiscovered(absUrl){
  try{
    if(!absUrl||typeof absUrl!=="string")return;
    if(!/^https?:\\/\\//i.test(absUrl)||!PLAYLIST_RE.test(absUrl)||AD_URL_RE.test(absUrl))return;
    if(discoveredHls[absUrl])return;
    discoveredHls[absUrl]=true;
    if(window.parent&&window.parent!==window){
      var tgtOrigin=PARENT_ORIGIN||PROXY_ORIGIN||"*";
      window.parent.postMessage({type:"bm:hls-discovered",streamUrl:absUrl,referer:UPSTREAM_URL||UPSTREAM_REF},tgtOrigin);
    }
  }catch(e){}
}

// 1) window.open bloqueado de forma no configurable + ocultación de frameElement + referrer real + bloqueo target/_blank en <a>
try{
  Object.defineProperty(window,"frameElement",{get:function(){return null;},configurable:true});
}catch(e){}
try{
  if(UPSTREAM_REF||UPSTREAM_ORIGIN){
    Object.defineProperty(document,"referrer",{get:function(){return UPSTREAM_REF||(UPSTREAM_ORIGIN+"/");},configurable:true});
  }
}catch(e){}
try{
  var noopOpen=function(){return null;};
  Object.defineProperty(window,"open",{value:noopOpen,writable:false,configurable:false});
}catch(e){try{window.open=function(){return null;};}catch(e2){}}
try{
  if(typeof HTMLAnchorElement!=="undefined"&&HTMLAnchorElement.prototype){
    var tgtDesc=Object.getOwnPropertyDescriptor(HTMLAnchorElement.prototype,"target");
    if(tgtDesc&&tgtDesc.set&&tgtDesc.configurable){
      Object.defineProperty(HTMLAnchorElement.prototype,"target",{
        configurable:true,
        enumerable:true,
        get:function(){return "";},
        set:function(v){
          var s=String(v||"").toLowerCase();
          if(s==="_blank"||s==="_new"||s==="_top"||s==="_parent")return;
          return tgtDesc.set.call(this,v);
        }
      });
    }
    if(HTMLAnchorElement.prototype.click){
      var origAnchorClick=HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click=function(){
        try{
          var href=this.getAttribute("href")||"";
          var tgt=(this.getAttribute("target")||"").toLowerCase();
          if(AD_URL_RE.test(href)||tgt==="_blank"||tgt==="_new"||tgt==="_top"||tgt==="_parent"||/^javascript:/i.test(href))return undefined;
        }catch(e){}
        return origAnchorClick.apply(this,arguments);
      };
    }
  }
}catch(e){}

// 2) Envoltura selectiva de addEventListener para eventos de clic/toque en nodos globales
var origAdd=EventTarget.prototype.addEventListener;
var origRemove=EventTarget.prototype.removeEventListener;
var wrappedMap=typeof WeakMap!=="undefined"?new WeakMap():null;
var guardActive=true;
var GUARD_EV_RE=/^(?:click|mousedown|mouseup|pointerdown|pointerup|touchstart|auxclick)$/i;

function isRootEventTarget(target){
  return target===document||target===window||target===document.documentElement||target===document.body;
}

function shouldBlockListener(target,type,listener){
  if(!guardActive)return false;
  if(!isRootEventTarget(target))return false;
  if(typeof type!=="string"||!GUARD_EV_RE.test(type))return false;
  if(!listener)return false;
  try{
    var src=typeof listener==="function"?Function.prototype.toString.call(listener):"";
    if(src&&src.length<6144&&POP_FN_RE.test(src))return true;
  }catch(e){}
  return false;
}

EventTarget.prototype.addEventListener=function(type,listener,options){
  if(shouldBlockListener(this,type,listener)){
    return undefined;
  }
  if(guardActive&&isRootEventTarget(this)&&typeof type==="string"&&GUARD_EV_RE.test(type)&&typeof listener==="function"&&wrappedMap){
    var wrapped=wrappedMap.get(listener);
    if(!wrapped){
      wrapped=function(ev){
        var node=ev&&ev.target;
        while(node&&node!==document&&node.nodeType===1){
          if(node.tagName==="A"){
            var href=node.getAttribute("href")||"";
            if(AD_URL_RE.test(href)){
              ev.preventDefault();
              ev.stopImmediatePropagation();
              return;
            }
          }
          node=node.parentElement;
        }
        return listener.call(this,ev);
      };
      wrappedMap.set(listener,wrapped);
    }
    return origAdd.call(this,type,wrapped,options);
  }
  return origAdd.call(this,type,listener,options);
};

EventTarget.prototype.removeEventListener=function(type,listener,options){
  if(wrappedMap&&typeof listener==="function"){
    var wrapped=wrappedMap.get(listener);
    if(wrapped)return origRemove.call(this,type,wrapped,options);
  }
  return origRemove.call(this,type,listener,options);
};

// Referencia para desactivar/desenganchar el wrapper si hiciera falta depurar
window.__bmDetachGuard=function(){
  guardActive=false;
  EventTarget.prototype.addEventListener=origAdd;
  EventTarget.prototype.removeEventListener=origRemove;
};

// 3) Reescritura de URLs + detección al vuelo de flujos .m3u8
function toUpstreamAbs(raw){
  if(!raw||typeof raw!=="string")return null;
  var s=raw.trim();
  if(!s||/^(?:data:|blob:|javascript:|mailto:|about:|#)/i.test(s))return null;
  if(s.indexOf("/api/proxy")!==-1||s.indexOf("/api/hls")!==-1)return null;
  try{
    if(PROXY_ORIGIN&&s.indexOf(PROXY_ORIGIN)===0){
      var relPath=s.slice(PROXY_ORIGIN.length)||"/";
      return new URL(relPath,UPSTREAM_ORIGIN||UPSTREAM_URL).toString();
    }
    return new URL(s,UPSTREAM_URL).toString();
  }catch(e){return null;}
}

function wrapProxy(raw,isIframe){
  var abs=toUpstreamAbs(raw);
  if(!abs)return raw;
  try{
    var u=new URL(abs);
    if(BYPASS_RE.test(u.hostname))return abs;
    if(AD_URL_RE.test(abs))return "about:blank";
  }catch(e){}
  var isPlaylist=PLAYLIST_RE.test(abs);
  if(isPlaylist){
    notifyHlsDiscovered(abs);
  }
  // Excluir segmentos (.ts, .m4s, .aac, .mp4, .cmfv, .cmfa) en modo económico
  if(!isPlaylist&&!PROXY_SEGMENTS&&SEGMENT_RE.test(abs)){
    return abs;
  }
  var endpoint=isPlaylist?"/api/hls":"/api/proxy";
  var out=PROXY_ORIGIN+endpoint+"?url="+encodeURIComponent(abs)+"&ref="+encodeURIComponent(UPSTREAM_URL||UPSTREAM_REF);
  if(isPlaylist&&PROXY_SEGMENTS)out+="&full=1";
  if(isIframe&&!isPlaylist)out+="&embed=1";
  return out;
}

if(window.fetch){
  var origFetch=window.fetch.bind(window);
  window.fetch=function(input,init){
    try{
      if(typeof input==="string"){
        var p=wrapProxy(input,false);
        if(p==="about:blank")return Promise.resolve(new Response("",{status:204}));
        return origFetch(p,init);
      }
      if(input&&typeof input.url==="string"){
        var proxied=wrapProxy(input.url,false);
        if(proxied==="about:blank")return Promise.resolve(new Response("",{status:204}));
        if(proxied!==input.url){
          var req=new Request(proxied,input);
          return origFetch(req,init);
        }
      }
    }catch(e){}
    return origFetch(input,init);
  };
}

if(window.XMLHttpRequest){
  var origOpen=XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open=function(method,url){
    try{
      if(typeof url==="string"){
        var p=wrapProxy(url,false);
        arguments[1]=p==="about:blank"?"data:text/plain,":p;
      }
    }catch(e){}
    return origOpen.apply(this,arguments);
  };
}

var origSetAttr=Element.prototype.setAttribute;
Element.prototype.setAttribute=function(name,value){
  try{
    var n=String(name).toLowerCase();
    var tag=this.tagName;
    if(n==="target"&&(tag==="A"||tag==="FORM"))return;
    if(n==="src"&&typeof value==="string"&&(tag==="SCRIPT"||tag==="IFRAME"||tag==="SOURCE"||tag==="VIDEO"||tag==="IMG")){
      value=wrapProxy(value,tag==="IFRAME");
    }else if(n==="href"&&typeof value==="string"&&tag==="LINK"){
      value=wrapProxy(value,false);
    }
  }catch(e){}
  return origSetAttr.call(this,name,value);
};

function hookSrcProp(Ctor,isIframe){
  try{
    var desc=Object.getOwnPropertyDescriptor(Ctor.prototype,"src");
    if(desc&&desc.set&&desc.configurable){
      Object.defineProperty(Ctor.prototype,"src",{
        configurable:true,
        enumerable:true,
        get:desc.get,
        set:function(v){
          return desc.set.call(this,typeof v==="string"?wrapProxy(v,isIframe):v);
        }
      });
    }
  }catch(e){}
}
if(typeof HTMLScriptElement!=="undefined")hookSrcProp(HTMLScriptElement,false);
if(typeof HTMLIFrameElement!=="undefined")hookSrcProp(HTMLIFrameElement,true);
if(typeof HTMLSourceElement!=="undefined")hookSrcProp(HTMLSourceElement,false);
if(typeof HTMLVideoElement!=="undefined")hookSrcProp(HTMLVideoElement,false);
try{
  if(typeof MutationObserver!=="undefined"){
    var mediaMo=new MutationObserver(function(muts){
      for(var i=0;i<muts.length;i++){
        var t=muts[i].target;
        if(t&&(t.tagName==="VIDEO"||t.tagName==="SOURCE")){
          var s=t.getAttribute("src")||t.currentSrc||"";
          var abs=toUpstreamAbs(s);
          if(abs&&PLAYLIST_RE.test(abs))notifyHlsDiscovered(abs);
        }
      }
    });
    mediaMo.observe(document.documentElement,{attributes:true,attributeFilter:["src"],subtree:true});
  }
}catch(e){}

// Bloquear beacons publicitarios
try{
  if(navigator&&typeof navigator.sendBeacon==="function"){
    var origBeacon=navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon=function(url,data){
      if(typeof url==="string"&&AD_URL_RE.test(url))return true;
      return origBeacon(url,data);
    };
  }
}catch(e){}

// 4) Mini-escudo anti-anuncios, anti-Skip-Ad y garantía de primer clic en el vídeo
try{
  window.alert=function(){};
  window.confirm=function(){return false;};
  window.prompt=function(){return null;};
}catch(e){}

try{
  var shieldStyle=document.createElement("style");
  shieldStyle.setAttribute("data-bm-shield","1");
  shieldStyle.textContent='ins.adsbygoogle,[data-ad],[data-ad-slot],[data-adzone],[class*="skip-ad" i],[class*="skipad" i],[id*="skip-ad" i],[id*="skipad" i],[class*="preroll" i],[class*="vast-" i],[class*="ad-overlay" i],[class*="popunder" i],.jw-ads,.vjs-ad-overlay,.tawk-min-container,[id*="tawk"],iframe[src*="tawk.to"],iframe[src*="doubleclick"],iframe[src*="googlesyndication"],iframe[src*="imasdk"],iframe[src*="exoclick"],iframe[src*="popads"],iframe[src*="adsterra"],iframe[src*="propellerads"],iframe[src*="hilltopads"],iframe[src*="clickadu"],iframe[src*="monetag"],iframe[src*="realsrv"],iframe[src*="trafficjunky"],iframe[src*="admaven"],a[href*="wyylde"],a[href*="exoclick"],a[href*="popads"],a[href*="adsterra"],a[href*="top-vpn"]{display:none!important;pointer-events:none!important;visibility:hidden!important;opacity:0!important;}';
  (document.head||document.documentElement).appendChild(shieldStyle);
}catch(e){}

var FAKE_AD_TEXT_RE=/(?:wyylde|popunder|skip\\s*ad|close\\s*ad|saltar\\s*anuncio|cerrar\\s*anuncio|confirme para continuar|confirmar para continuar|allow notifications|permitir notificaciones|click to continue|haz clic para continuar)/i;
var PLAYER_CTL_SEL='video,iframe,input,select,[class*="control"],[class*="play"],[class*="jw-"],[class*="vjs-"],[class*="plyr"],[aria-label*="play" i],[aria-label*="volume" i],[aria-label*="mute" i],[aria-label*="fullscreen" i]';
function isProtectedPlayerEl(el){
  try{
    if(!el||el.nodeType!==1)return true;
    var tag=el.tagName;
    if(tag==="HTML"||tag==="BODY"||tag==="HEAD"||tag==="VIDEO"||tag==="IFRAME"||tag==="SCRIPT"||tag==="STYLE")return true;
    if(el.querySelector&&el.querySelector(PLAYER_CTL_SEL))return true;
    return false;
  }catch(e){return true;}
}

function isTransparentClickCover(el,st){
  try{
    var pos=st.position;
    if(pos!=="fixed"&&pos!=="absolute")return false;
    var vw=window.innerWidth||1280,vh=window.innerHeight||720;
    var rect=el.getBoundingClientRect();
    var area=rect.width*rect.height;
    if(area<vw*vh*0.25)return false;
    var z=parseInt(st.zIndex,10)||0;
    var op=parseFloat(st.opacity);
    var bg=st.backgroundColor||"";
    var isBlank=op<=0.08||bg==="transparent"||bg==="rgba(0, 0, 0, 0)";
    return isBlank&&z>=1&&!(el.querySelector&&el.querySelector("video,iframe"));
  }catch(e){return false;}
}

function isFloatingImageBanner(el,st){
  try{
    var pos=st.position;
    if(pos!=="fixed"&&pos!=="absolute")return false;
    if(isProtectedPlayerEl(el))return false;
    if(el.tagName==="IMG"||Boolean(el.querySelector&&el.querySelector("img"))){
      var rect=el.getBoundingClientRect();
      return rect.width>=40&&rect.height>=40;
    }
    return false;
  }catch(e){return false;}
}

function findVideoAtPoint(x,y){
  try{
    if(document.elementsFromPoint&&typeof x==="number"&&typeof y==="number"){
      var stack=document.elementsFromPoint(x,y);
      for(var i=0;i<stack.length;i++){
        if(stack[i]&&stack[i].tagName==="VIDEO")return stack[i];
      }
    }
    return document.querySelector("video");
  }catch(e){return null;}
}

// Captura global antes que cualquier script de terceros: destruye capas trampa y garantiza 1er clic válido
if(origAdd){
  var captureFirstClick=function(ev){
    try{
      var node=ev&&ev.target;
      var removedLayer=false;
      while(node&&node!==document&&node.nodeType===1){
        if(node.tagName==="A"){
          var href=node.getAttribute("href")||"";
          var tgt=(node.getAttribute("target")||"").toLowerCase();
          if(AD_URL_RE.test(href)||/^javascript:/i.test(href)){
            ev.preventDefault();
            ev.stopImmediatePropagation();
            if(!isProtectedPlayerEl(node))node.remove();
            removedLayer=true;
            break;
          }
          if(tgt==="_blank"||tgt==="_new"||tgt==="_top"||tgt==="_parent"){
            node.removeAttribute("target");
          }
        }
        if(!isProtectedPlayerEl(node)){
          var st=window.getComputedStyle?window.getComputedStyle(node):null;
          var txt=(node.textContent||"").trim().slice(0,120);
          var isAdClose=(txt==="×"||txt==="X"||FAKE_AD_TEXT_RE.test(txt))&&node.parentElement&&!isProtectedPlayerEl(node.parentElement)&&(isFloatingImageBanner(node.parentElement,window.getComputedStyle(node.parentElement))||FAKE_AD_TEXT_RE.test(txt));
          if(isAdClose){
            ev.preventDefault();
            ev.stopImmediatePropagation();
            (node.parentElement||node).remove();
            removedLayer=true;
            break;
          }
          if(st&&(isTransparentClickCover(node,st)||isFloatingImageBanner(node,st))){
            ev.preventDefault();
            ev.stopImmediatePropagation();
            node.remove();
            removedLayer=true;
            break;
          }
        }
        node=node.parentElement;
      }
      if(removedLayer&&ev.type==="click"){
        var vid=findVideoAtPoint(ev.clientX,ev.clientY);
        if(vid){
          try{
            vid.muted=false;
            if(vid.paused)vid.play().catch(function(){});
          }catch(e){}
        }
      }
    }catch(e){}
  };
  ["pointerdown","mousedown","touchstart","click","auxclick"].forEach(function(evtName){
    origAdd.call(window,evtName,captureFirstClick,true);
  });
}

// Limpiador DOM continuo: retira capas/banners flotantes y covers invisibles sin tocar <video> ni controles reales
function sweepOverlays(){
  try{
    var vw=window.innerWidth||1280;
    var vh=window.innerHeight||720;
    var minArea=vw*vh*0.25;
    var nodes=document.querySelectorAll('a,div,section,aside,button,img');
    for(var i=0;i<nodes.length&&i<450;i++){
      var el=nodes[i];
      if(!el||!el.parentNode||isProtectedPlayerEl(el))continue;
      var st=window.getComputedStyle?window.getComputedStyle(el):null;
      if(!st)continue;
      var text=(el.textContent||"").trim().slice(0,220);
      if(el.tagName==="BUTTON"&&FAKE_AD_TEXT_RE.test(text)){
        el.remove();
        continue;
      }
      if(isFloatingImageBanner(el,st)){
        el.remove();
        continue;
      }
      var pos=st.position;
      if(pos!=="fixed"&&pos!=="absolute")continue;
      var z=parseInt(st.zIndex,10)||0;
      var rect=el.getBoundingClientRect();
      var area=rect.width*rect.height;
      var href=(el.tagName==="A"?(el.getAttribute("href")||""):"");
      var isAdAnchor=Boolean(href&&AD_URL_RE.test(href));
      var isSkipOverlay=FAKE_AD_TEXT_RE.test(text)&&(area>=minArea||z>=5);
      var isInvisibleCover=isTransparentClickCover(el,st)||(area>=minArea&&(z>=50&&!text&&el.tagName==="A"));
      if(isAdAnchor||isSkipOverlay||isInvisibleCover){
        el.remove();
      }
    }
  }catch(e){}
}
var sweepTimer=null;
function scheduleSweep(){
  if(sweepTimer)return;
  sweepTimer=setTimeout(function(){sweepTimer=null;sweepOverlays();},200);
}
if(document.readyState==="loading"){
  origAdd.call(document,"DOMContentLoaded",scheduleSweep,{once:true});
}else{
  scheduleSweep();
}
try{
  if(typeof MutationObserver!=="undefined"){
    var mo=new MutationObserver(scheduleSweep);
    mo.observe(document.documentElement,{childList:true,subtree:true});
  }
}catch(e){}
})();</script>`;
}

function hasExactAdClass(classAttr) {
  if (!classAttr) return false;
  const tokens = String(classAttr).split(/\s+/);
  for (let i = 0; i < tokens.length; i += 1) {
    if (tokens[i] && AD_CLASS_TOKENS.has(tokens[i].toLowerCase())) {
      return true;
    }
  }
  return false;
}

function hasDataAdAttribute(el) {
  for (const [attrName] of el.attributes) {
    const lower = attrName.toLowerCase();
    if (lower === "data-ad" || lower.startsWith("data-ad-") || lower === "data-adzone") {
      return true;
    }
  }
  return false;
}

function rewriteHtmlAttrUrl(rawVal, effectiveUrl, proxyOrigin, referer, { isIframe = false, proxySegments = false, dropUnlisted = false } = {}) {
  const val = String(rawVal || "").trim();
  if (
    !val ||
    /^(?:data:|blob:|javascript:|mailto:|about:|#)/i.test(val) ||
    val.includes("/api/proxy") ||
    val.includes("/api/hls")
  ) {
    return val;
  }
  try {
    const u = new URL(val, effectiveUrl);
    if (u.protocol !== "http:" && u.protocol !== "https:") return val;
    stripTrackingParams(u);
    const abs = u.toString();
    const host = normalizeHostname(u.hostname);

    if (BYPASS_CDN_HOSTS.has(host)) return abs;
    if (AD_SCRIPT_URL_RE.test(abs)) return "";

    const isPlaylist = PLAYLIST_EXT_RE.test(abs);
    if (!isPlaylist && !proxySegments && SEGMENT_EXT_RE.test(abs)) {
      return abs;
    }

    if (dropUnlisted && !isPlaylist && !isIframe && !isHostInAllowlist(host)) {
      return "";
    }

    const endpoint = isPlaylist ? "/api/hls" : "/api/proxy";
    const refParam = encodeURIComponent(effectiveUrl || referer || u.origin);
    let out = `${proxyOrigin}${endpoint}?url=${encodeURIComponent(abs)}&ref=${refParam}`;
    if (isPlaylist && proxySegments) out += "&full=1";
    if (isIframe && !isPlaylist) out += "&embed=1";
    return out;
  } catch {
    return val;
  }
}

function sanitizeAndRewriteHtmlResponse(upstream, effectiveUrl, proxyOrigin, referer, options = {}) {
  const proxySegments = Boolean(options.proxySegments);
  const parentOrigin = options.parentOrigin || proxyOrigin;
  const baseHref = (() => {
    try {
      const u = new URL(effectiveUrl);
      return `${u.origin}${u.pathname.replace(/[^/]*$/, "")}`;
    } catch {
      return "";
    }
  })();

  const shimTag = buildRuntimeProxyShim(effectiveUrl, proxyOrigin, referer, proxySegments, parentOrigin);
  let shimInjected = false;
  let hasBase = false;
  let inScript = false;
  let scriptRemoved = false;
  let scriptTail = "";

  const rewriter = new HTMLRewriter()
    // 1) Inyección prioritaria como primer <script> dentro de <head>
    .on("head", {
      element(el) {
        if (!shimInjected) {
          shimInjected = true;
          el.prepend(shimTag, { html: true });
        }
      },
    })
    .on("base", {
      element() {
        hasBase = true;
      },
    })
    // 2) Fallback si el documento carece de <head> (antes del primer elemento real)
    .on("*", {
      element(el) {
        const tag = el.tagName.toLowerCase();

        if (!shimInjected && tag !== "html" && tag !== "head") {
          shimInjected = true;
          el.before(shimTag, { html: true });
        }

        // Eliminar <ins> publicitarios y overlays de primer clic conocidos
        const idAttr = (el.getAttribute("id") || "").toLowerCase();
        if (tag === "ins" || idAttr === "first-click-ad" || idAttr.includes("click-ad")) {
          el.remove();
          return;
        }

        // Eliminar elementos con atributos data-ad-*
        if (hasDataAdAttribute(el)) {
          el.remove();
          return;
        }

        // Eliminar clases exactas de publicidad/popunder (Set, no substring)
        const cls = el.getAttribute("class");
        if (cls && hasExactAdClass(cls)) {
          el.remove();
          return;
        }

        // Eliminar capas invisibles con opacity: 0 (clickjacking) sin romper html/body/video
        if (SAFE_CLICKJACK_TAGS.has(tag)) {
          const styleAttr = el.getAttribute("style");
          if (styleAttr && INLINE_OPACITY_ZERO_RE.test(styleAttr)) {
            el.remove();
            return;
          }
        }

        // Eliminar handlers inline agresivos en <html> y <body>
        if (tag === "html" || tag === "body") {
          for (let i = 0; i < ROOT_INLINE_EVENTS.length; i += 1) {
            el.removeAttribute(ROOT_INLINE_EVENTS[i]);
          }
        }

        // Eliminar target="_blank" y similares en <a> y <form>
        if (tag === "a" || tag === "form") {
          const targetAttr = (el.getAttribute("target") || "").toLowerCase();
          if (targetAttr === "_blank" || targetAttr === "_new" || targetAttr === "_top" || targetAttr === "_parent") {
            el.removeAttribute("target");
          }
        }
      },
    })
    // 3) <meta>: eliminar refresh, X-Frame-Options y CSP/Report-Only
    .on("meta", {
      element(el) {
        const equiv = (el.getAttribute("http-equiv") || "").toLowerCase();
        if (
          equiv === "refresh" ||
          equiv === "x-frame-options" ||
          equiv === "content-security-policy" ||
          equiv === "content-security-policy-report-only"
        ) {
          el.remove();
        }
      },
    })
    // 4) <script>: filtrar dominios/tokens de anuncios y reescribir src
    .on("script", {
      element(el) {
        inScript = true;
        scriptRemoved = false;
        scriptTail = "";
        const src = el.getAttribute("src");
        if (src) {
          if (AD_SCRIPT_URL_RE.test(src)) {
            scriptRemoved = true;
            el.remove();
            return;
          }
          const rewritten = rewriteHtmlAttrUrl(src, effectiveUrl, proxyOrigin, referer, {
            proxySegments,
            dropUnlisted: true,
          });
          if (!rewritten) {
            scriptRemoved = true;
            el.remove();
            return;
          }
          el.setAttribute("src", rewritten);
        }
      },
      text(chunk) {
        if (!inScript) return;
        if (scriptRemoved) {
          chunk.replace("");
          if (chunk.lastInTextNode) {
            inScript = false;
            scriptTail = "";
          }
          return;
        }
        const combined = scriptTail + chunk.text;
        if (AD_INLINE_TOKEN_RE.test(combined)) {
          chunk.replace("");
          scriptRemoved = true;
          if (chunk.lastInTextNode) {
            inScript = false;
            scriptTail = "";
          }
          return;
        }
        // Solo conservar una cola breve (128 bytes) para detectar tokens partidos entre chunks
        scriptTail = combined.length > 128 ? combined.slice(-128) : combined;
        if (chunk.lastInTextNode) {
          inScript = false;
          scriptTail = "";
        }
      },
    })
    // 5) <a>: limpiar parámetros de rastreo y enlaces publicitarios conocidos
    .on("a[href]", {
      element(el) {
        const href = el.getAttribute("href");
        if (!href) return;
        if (AD_SCRIPT_URL_RE.test(href)) {
          el.remove();
          return;
        }
        try {
          const u = new URL(href, effectiveUrl);
          if (u.protocol === "javascript:") {
            el.removeAttribute("href");
            return;
          }
          if (AD_SCRIPT_URL_RE.test(u.toString())) {
            el.remove();
            return;
          }
          if (stripTrackingParams(u)) {
            el.setAttribute("href", u.toString());
          }
        } catch {
          // conservar href relativo no estándar
        }
      },
    })
    // 6) <link>: reescribir href (hojas de estilo, preload, etc.)
    .on("link[href]", {
      element(el) {
        const href = el.getAttribute("href");
        if (!href) return;
        const rel = (el.getAttribute("rel") || "").toLowerCase();
        if (rel.includes("preconnect") || rel.includes("dns-prefetch")) return;
        const rewritten = rewriteHtmlAttrUrl(href, effectiveUrl, proxyOrigin, referer, {
          proxySegments,
          dropUnlisted: true,
        });
        if (!rewritten) {
          el.remove();
          return;
        }
        el.setAttribute("href", rewritten);
      },
    })
    // 7) <iframe>: reescribir src/data-src con &embed=1 (si host es publicitario o no está permitido, eliminar el sub-iframe ad)
    .on("iframe", {
      element(el) {
        for (const attr of ["src", "data-src"]) {
          const val = el.getAttribute(attr);
          if (!val) continue;
          if (AD_SCRIPT_URL_RE.test(val)) {
            el.remove();
            return;
          }
          try {
            const subU = new URL(val, effectiveUrl);
            if (!isHostInAllowlist(subU.hostname)) {
              el.remove();
              return;
            }
          } catch {
            // ignorar URL no parseable
          }
          const rewritten = rewriteHtmlAttrUrl(val, effectiveUrl, proxyOrigin, referer, {
            isIframe: true,
            proxySegments,
          });
          if (rewritten) el.setAttribute(attr, rewritten);
        }
      },
    })
    // 8) <source>, <video>, <img>: reescribir src/data-src/poster respetando modo económico
    .on("source, video, img", {
      element(el) {
        const isImg = el.tagName.toLowerCase() === "img";
        for (const attr of ["src", "data-src", "poster"]) {
          const val = el.getAttribute(attr);
          if (!val) continue;
          const rewritten = rewriteHtmlAttrUrl(val, effectiveUrl, proxyOrigin, referer, {
            proxySegments,
            dropUnlisted: isImg,
          });
          if (!rewritten && isImg) {
            el.remove();
            return;
          }
          if (rewritten) el.setAttribute(attr, rewritten);
        }
      },
    });

  // Inyectar <base href="..."> al final de <head> si no existía ya (para rutas relativas CSS/JS)
  rewriter.on("head", {
    element(el) {
      if (!hasBase && baseHref) {
        el.append(`<base href="${baseHref}">`, { html: true });
      }
    },
  });

  // Construir cabeceras de respuesta limpiando X-Frame-Options y CSP/Report-Only restrictivas
  const outHeaders = new Headers();
  const contentType = upstream.headers.get("content-type") || "text/html; charset=utf-8";
  outHeaders.set("Content-Type", contentType);
  outHeaders.set("Cache-Control", "no-store");
  outHeaders.set("Referrer-Policy", "strict-origin-when-cross-origin");
  // Permitir iframe de nuestra app y ejecución del shim inline inyectado
  outHeaders.set("Content-Security-Policy", "frame-ancestors *");
  outHeaders.set("X-BM-Sanitizer", "htmlrewriter-v1");
  outHeaders.set("X-BM-HLS-Mode", proxySegments ? "full" : "economic");

  for (const [k, v] of Object.entries(options.corsHeaders || {})) {
    outHeaders.set(k, v);
  }

  return rewriter.transform(
    new Response(upstream.body, {
      status: upstream.status,
      headers: outHeaders,
    })
  );
}

// -----------------------------------------------------------------------------
// 7. Lógica de /api/ranking (caché de 90 s dependiente de isWorkersDev)
// -----------------------------------------------------------------------------

async function handleRanking(request, env, ctx, corsHeaders, isWorkersDev) {
  const cacheKeyUrl = new URL("/__internal/ranking-cache", new URL(request.url).origin).toString();
  const cacheKey = `${RANKING_KV_KEY}`;

  if (isWorkersDev) {
    const cached = getMemoryCache(cacheKey);
    if (cached) {
      return new Response(cached.body, {
        status: 200,
        headers: {
          ...corsHeaders,
          "Content-Type": cached.contentType,
          "Cache-Control": `public, max-age=${RANKING_CACHE_TTL_SECONDS}`,
          "X-Cache": "HIT-MEMORY",
        },
      });
    }
  } else {
    const edgeCache = caches.default;
    const edgeHit = await edgeCache.match(new Request(cacheKeyUrl));
    if (edgeHit) {
      const text = await edgeHit.text();
      return new Response(text, {
        status: 200,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": `public, max-age=${RANKING_CACHE_TTL_SECONDS}`,
          "X-Cache": "HIT-EDGE",
        },
      });
    }
  }

  let data = {
    version: 1,
    updatedAt: null,
    targets: {},
  };

  if (env && env.RANKING_KV && typeof env.RANKING_KV.get === "function") {
    const stored = await env.RANKING_KV.get(RANKING_KV_KEY, { type: "json" });
    if (stored && typeof stored === "object") {
      data = stored;
    }
  }

  const body = JSON.stringify({
    ...data,
    kvBound: Boolean(env && env.RANKING_KV),
    cacheMode: isWorkersDev ? "memory-fallback" : "edge-cache",
    ttlSeconds: RANKING_CACHE_TTL_SECONDS,
  });

  if (isWorkersDev) {
    setMemoryCache(cacheKey, body, "application/json; charset=utf-8", RANKING_CACHE_TTL_MS);
  } else {
    const cacheResponse = new Response(body, {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": `public, max-age=${RANKING_CACHE_TTL_SECONDS}`,
      },
    });
    ctx.waitUntil(caches.default.put(new Request(cacheKeyUrl), cacheResponse));
  }

  return new Response(body, {
    status: 200,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": `public, max-age=${RANKING_CACHE_TTL_SECONDS}`,
      "X-Cache": "MISS",
    },
  });
}

// -----------------------------------------------------------------------------
// 8. Health-check por Cron Trigger (scheduled) — una sola clave JSON en KV
// -----------------------------------------------------------------------------

function isValidHealthUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || /^TODO\b/i.test(trimmed) || trimmed.includes("TODO:")) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function isAntibotChallenge(res) {
  if (!res) return false;
  const status = res.status;
  const cfMitigated = (res.headers.get("cf-mitigated") || "").toLowerCase();
  const server = (res.headers.get("server") || "").toLowerCase();
  if (cfMitigated.includes("challenge")) return true;
  if (status === 403 || status === 429) return true;
  if (status === 503 && server.includes("cloudflare")) return true;
  return false;
}

function computeScore({ okCount, blockedCount, failCount, avgTtfbMs }) {
  const realTotal = okCount + failCount;
  const totalAll = okCount + failCount + blockedCount;
  if (totalAll === 0) return 0;

  if (okCount === 0) {
    if (failCount === 0 && blockedCount > 0) return 25;
    if (blockedCount > 0) return Math.round((blockedCount / totalAll) * 15);
    return 0;
  }

  const reliability = okCount / realTotal;
  const blockedRatio = blockedCount / totalAll;

  let latencyScore = 0;
  if (typeof avgTtfbMs === "number" && avgTtfbMs > 0) {
    latencyScore = Math.max(0, Math.min(30, 30 * (1 - (avgTtfbMs - 200) / 2800)));
  }

  const rawScore = reliability * 70 + latencyScore - blockedRatio * 15;
  return Math.max(0, Math.min(100, Math.round(rawScore)));
}

async function probeTarget(target, budget) {
  const nowIso = new Date().toISOString();
  const startedAt = Date.now();
  const headers = {
    "User-Agent": BROWSER_UA,
    Accept: "application/json,text/html,*/*;q=0.5",
    "Accept-Language": "es-ES,es;q=0.9,en;q=0.8",
  };

  const doFetch = async (method) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), HEALTH_FETCH_TIMEOUT_MS);
    try {
      budget.used += 1;
      return await fetch(target.healthUrl, {
        method,
        headers,
        redirect: "manual",
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    let res = await doFetch("HEAD");

    if ((res.status === 405 || res.status === 501) && budget.used < MAX_HEALTH_SUBREQUESTS) {
      if (res.body && typeof res.body.cancel === "function") {
        await res.body.cancel().catch(() => {});
      }
      res = await doFetch("GET");
    }

    const ttfbMs = Math.max(1, Date.now() - startedAt);
    const httpStatus = res.status;

    if (res.body && typeof res.body.cancel === "function") {
      await res.body.cancel().catch(() => {});
    }

    if (isAntibotChallenge(res)) {
      return {
        id: target.id,
        outcome: "blocked",
        httpStatus,
        ttfbMs,
        checkedAt: nowIso,
      };
    }

    if (httpStatus >= 200 && httpStatus < 400) {
      return {
        id: target.id,
        outcome: "ok",
        httpStatus,
        ttfbMs,
        checkedAt: nowIso,
      };
    }

    return {
      id: target.id,
      outcome: "error",
      httpStatus,
      ttfbMs,
      checkedAt: nowIso,
    };
  } catch (err) {
    const ttfbMs = Math.max(1, Date.now() - startedAt);
    const isTimeout = err && err.name === "AbortError";
    return {
      id: target.id,
      outcome: isTimeout ? "timeout" : "error",
      httpStatus: 0,
      ttfbMs,
      checkedAt: nowIso,
    };
  }
}

async function runHealthCheck(env) {
  if (!env || !env.RANKING_KV || typeof env.RANKING_KV.get !== "function") {
    return;
  }

  const prev = (await env.RANKING_KV.get(RANKING_KV_KEY, { type: "json" })) || {
    version: 1,
    targets: {},
  };
  const nextTargets = { ...(prev.targets || {}) };
  const budget = { used: 0 };

  const activeTargets = HEALTH_TARGETS.filter((t) => isValidHealthUrl(t.healthUrl)).slice(
    0,
    MAX_HEALTH_TARGETS
  );
  const skippedTargets = HEALTH_TARGETS.filter((t) => !isValidHealthUrl(t.healthUrl));

  for (const skipped of skippedTargets) {
    const existing = nextTargets[skipped.id] || {};
    nextTargets[skipped.id] = {
      ...existing,
      id: skipped.id,
      status: "skipped",
      note: String(skipped.healthUrl || "TODO"),
      score: typeof existing.score === "number" ? existing.score : 0,
    };
  }

  const BATCH_SIZE = 7;
  for (let i = 0; i < activeTargets.length; i += BATCH_SIZE) {
    if (budget.used >= MAX_HEALTH_SUBREQUESTS) break;
    const batch = activeTargets.slice(i, i + BATCH_SIZE);
    const results = await Promise.allSettled(
      batch.map((target) => probeTarget(target, budget))
    );

    for (const r of results) {
      if (r.status !== "fulfilled" || !r.value) continue;
      const sample = r.value;
      const existing = nextTargets[sample.id] || {
        id: sample.id,
        okCount: 0,
        blockedCount: 0,
        failCount: 0,
        avgTtfbMs: 0,
        samples: [],
      };

      const samples = Array.isArray(existing.samples)
        ? existing.samples.slice(-(MAX_ROLLING_SAMPLES - 1))
        : [];
      samples.push({
        o: sample.outcome,
        t: sample.ttfbMs,
        c: sample.httpStatus,
      });

      let okCount = 0;
      let blockedCount = 0;
      let failCount = 0;
      let okTtfbSum = 0;
      for (const s of samples) {
        if (s.o === "ok") {
          okCount += 1;
          okTtfbSum += s.t || 0;
        } else if (s.o === "blocked") {
          blockedCount += 1;
        } else {
          failCount += 1;
        }
      }

      const avgTtfbMs = okCount > 0 ? Math.round(okTtfbSum / okCount) : 0;
      const realTotal = okCount + failCount;
      const successRate = realTotal > 0 ? Number((okCount / realTotal).toFixed(3)) : 0;

      nextTargets[sample.id] = {
        id: sample.id,
        status: sample.outcome,
        antibot: sample.outcome === "blocked",
        httpStatus: sample.httpStatus,
        lastTtfbMs: sample.ttfbMs,
        avgTtfbMs,
        okCount,
        blockedCount,
        failCount,
        successRate,
        score: computeScore({ okCount, blockedCount, failCount, avgTtfbMs }),
        lastCheckedAt: sample.checkedAt,
        samples,
      };
    }
  }

  const record = {
    version: 1,
    updatedAt: new Date().toISOString(),
    subrequestsUsed: budget.used,
    activeCount: activeTargets.length,
    skippedCount: skippedTargets.length,
    targets: nextTargets,
  };

  await env.RANKING_KV.put(RANKING_KV_KEY, JSON.stringify(record));
}

// -----------------------------------------------------------------------------
// 8B. Extractor profundo de vídeo puro en Edge (/api/extract)
// -----------------------------------------------------------------------------

const EXTRACT_CACHE_TTL_MS = 25 * 1000;
const EXTRACT_FETCH_TIMEOUT_MS = 4200;
const EXTRACT_MAX_DEPTH = 4;
const EXTRACT_MAX_URLS_PER_BATCH = 6;
const EXTRACT_EMBED_SKIP_RE =
  /(?:doubleclick|googlesyndication|google-analytics|googletagmanager|recaptcha|hcaptcha|tawk\.to|popads|exoclick|juicyads|propellerads|adsterra|hilltopads|clickadu|monetag|histats\.com|waust\.at|wyylde|llvpn\.com|roamersitemise\.com|daffytrainel\.com|ppof\.net|visariomedia\.com|zduqzqlvp\.com|tawxetolpu\.com|block\.html|ads\.livetv|ad\.apl\d+\.xyz|apl107\.xyz|getbanner\.php|\/player\/links\/|ltv_popup\.php|cpxinteractive\.com|capitalhospitals\.org|track-tvope)/i;
const EXTRACT_PLAYER_SUBEMBED_PRIORITY_RE =
  /(?:emb\.|tvp69|p2p|player|embed|playstream|stream|canal|live|daddy|wigistream|voodc|footunder|tvf90)/i;

function decodeEscapedTextForExtract(raw = "") {
  let out = String(raw || "");
  out = out.replace(/\\\//g, "/");
  out = out.replace(/\\x([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  out = out.replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  out = out.replace(/&amp;/g, "&");
  return out;
}

function unpackDeanEdwardsSafe(text = "") {
  if (!text || text.indexOf("function(p,a,c,k,e,") === -1) return "";
  const unpackedChunks = [];
  const packerRe =
    /eval\s*\(\s*function\s*\(\s*p\s*,\s*a\s*,\s*c\s*,\s*k\s*,\s*e\s*,\s*[rd]\s*\)\s*\{[\s\S]*?\}\s*\(\s*(['"`])([\s\S]*?)\1\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(['"`])([\s\S]*?)\5\.split\s*\(\s*['"]\|['"]\s*\)/g;
  let m;
  let count = 0;
  while ((m = packerRe.exec(text)) !== null && count < 4) {
    count += 1;
    try {
      const p = m[2].replace(/\\'/g, "'").replace(/\\"/g, '"');
      const a = Number(m[3]) || 36;
      const c = Number(m[4]) || 0;
      const k = m[6].split("|");
      const encodeRadix = (num) => {
        const prefix = num < a ? "" : encodeRadix(Math.floor(num / a));
        const rem = num % a;
        return prefix + (rem > 35 ? String.fromCharCode(rem + 29) : rem.toString(36));
      };
      const dict = new Map();
      for (let i = c - 1; i >= 0; i -= 1) {
        if (k[i]) dict.set(encodeRadix(i), k[i]);
      }
      const decoded = p.replace(/\b\w+\b/g, (tok) => dict.get(tok) || tok);
      unpackedChunks.push(decoded);
    } catch {
      // ignorar bloque packer inválido
    }
  }
  return unpackedChunks.join("\n");
}

function tryDecodeBase64Str(b64 = "") {
  const clean = String(b64 || "").trim().replace(/-/g, "+").replace(/_/g, "/");
  if (clean.length < 8 || clean.length > 2048 || !/^[A-Za-z0-9+/=]+$/.test(clean)) return "";
  try {
    const pad = clean.length % 4 === 0 ? clean : clean + "=".repeat(4 - (clean.length % 4));
    const bin = atob(pad);
    if (!/^[\x20-\x7e]+$/.test(bin)) return "";
    return bin.trim();
  } catch {
    return "";
  }
}

function scanMediaAndSubEmbeds(rawText, pageUrl, workerOrigin) {
  const media = [];
  const subEmbeds = [];
  const scriptCandidates = [];
  const seenMedia = new Set();
  const seenEmbed = new Set();

  const decodedPacker = unpackDeanEdwardsSafe(rawText);
  const fullText = `${decodeEscapedTextForExtract(rawText)}\n${decodeEscapedTextForExtract(decodedPacker)}`;

  const pushMedia = (rawUrl, type) => {
    try {
      const abs = new URL(rawUrl.trim(), pageUrl).toString();
      if (!/^https?:\/\//i.test(abs) || EXTRACT_EMBED_SKIP_RE.test(abs) || seenMedia.has(abs)) return;
      const check = validateProxyTarget(abs, workerOrigin);
      if (!check.ok) return;
      seenMedia.add(abs);
      media.push({ url: check.url, type });
    } catch {
      // ignorar URL no válida
    }
  };

  const pushEmbed = (rawUrl) => {
    try {
      const abs = new URL(rawUrl.trim(), pageUrl).toString();
      if (!/^https?:\/\//i.test(abs) || abs === pageUrl || EXTRACT_EMBED_SKIP_RE.test(abs) || seenEmbed.has(abs)) return;
      if (/\.(?:css|png|jpg|jpeg|gif|svg|webp|ico|woff2?)(?:$|\?)/i.test(abs)) return;
      const check = validateProxyTarget(abs, workerOrigin);
      if (!check.ok) return;
      seenEmbed.add(abs);
      subEmbeds.push(check.url);
    } catch {
      // ignorar
    }
  };

  // 1) Desempaquetar parámetros Base64 (?r=, ?u=, ?url=, ?src=, ?stream=)
  try {
    const pu = new URL(pageUrl);
    for (const k of ["r", "u", "url", "src", "stream"]) {
      const v = pu.searchParams.get(k);
      if (v) {
        const dec = tryDecodeBase64Str(v);
        if (/^https?:\/\//i.test(dec)) {
          if (/\.m3u8(?:$|\?|#)/i.test(dec)) pushMedia(dec, "hls");
          else pushEmbed(dec);
        }
      }
    }
  } catch {
    // ignorar
  }

  // 2) URLs directas .m3u8 y .mp4/.webm (incluidas cadenas de config JS y protocol-relative //)
  let m;
  const m3u8AbsRe = /["'`]((?:https?:)?\/\/[^"'`\s<>]+\.m3u8(?:\?[^"'`\s<>]*)?)["'`]/gi;
  while ((m = m3u8AbsRe.exec(fullText)) !== null) {
    pushMedia(m[1], "hls");
  }
  const m3u8CfgRe =
    /(?:file|source|src|hls(?:_?url)?|stream(?:_?url)?|manifest(?:_?url)?|playlist(?:_?url)?|url)\s*[:=]\s*["'`]((?:(?:https?:)?\/\/|\/)[^"'`\s<>]+\.m3u8(?:\?[^"'`\s<>]*)?)["'`]/gi;
  while ((m = m3u8CfgRe.exec(fullText)) !== null) {
    pushMedia(m[1], "hls");
  }
  const mp4Re = /["'`]((?:https?:)?\/\/[^"'`\s<>]+\.(?:mp4|webm)(?:\?[^"'`\s<>]*)?)["'`]/gi;
  while ((m = mp4Re.exec(fullText)) !== null) {
    pushMedia(m[1], "html5");
  }

  // 3) Literales atob('...') y variables Base64
  const atobRe = /(?:window\.)?atob\(\s*["']([A-Za-z0-9+/=_-]{8,})["']\s*\)/gi;
  while ((m = atobRe.exec(fullText)) !== null) {
    const dec = tryDecodeBase64Str(m[1]);
    if (/^(?:https?:\/\/|\/\/[a-z0-9_.-]|\/[a-z0-9_.-])/i.test(dec)) {
      if (/\.m3u8(?:$|\?|#)/i.test(dec)) pushMedia(dec, "hls");
      else if (/\.(?:mp4|webm)(?:$|\?|#)/i.test(dec)) pushMedia(dec, "html5");
      else pushEmbed(dec);
    }
  }
  if (/\batob\s*\(/i.test(fullText)) {
    const b64VarRe = /(?:const|let|var)\s+[A-Za-z_$][\w$]*\s*=\s*["']([A-Za-z0-9+/=_-]{12,})["']/gi;
    while ((m = b64VarRe.exec(fullText)) !== null) {
      const dec = tryDecodeBase64Str(m[1]);
      if (/^(?:https?:\/\/|\/\/[a-z0-9_.-]|\/[a-z0-9_.-])/i.test(dec)) {
        if (/\.m3u8(?:$|\?|#)/i.test(dec)) pushMedia(dec, "hls");
        else if (/\.(?:mp4|webm)(?:$|\?|#)/i.test(dec)) pushMedia(dec, "html5");
        else pushEmbed(dec);
      }
    }
  }

  // 4) Sub-iframes, sources y redirecciones JS
  const iframeRe = /<(?:iframe|source|video)\b[^>]*(?:src|data-src|data-url)\s*=\s*["']([^"']+)["']/gi;
  while ((m = iframeRe.exec(fullText)) !== null) {
    if (/\.m3u8(?:$|\?|#)/i.test(m[1])) pushMedia(m[1], "hls");
    else if (/\.(?:mp4|webm)(?:$|\?|#)/i.test(m[1])) pushMedia(m[1], "html5");
    else pushEmbed(m[1]);
  }
  const redirectRe = /(?:window\.)?location(?:\.href)?\s*=\s*["'](https?:\/\/[^"'\s<>]+)["']|location\.replace\(\s*["'](https?:\/\/[^"'\s<>]+)["']\s*\)/gi;
  while ((m = redirectRe.exec(fullText)) !== null) {
    const u = m[1] || m[2];
    if (u) pushEmbed(u);
  }

  // 5) Enlaces de scripts player locales si aún no apareció vídeo directo
  if (media.length === 0) {
    const scriptRe = /<script\b[^>]*src\s*=\s*["']([^"']+)["']/gi;
    while ((m = scriptRe.exec(fullText)) !== null && scriptCandidates.length < 2) {
      try {
        const sAbs = new URL(m[1], pageUrl).toString();
        if (
          !AD_SCRIPT_URL_RE.test(sAbs) &&
          /(?:player|stream|embed|bundle|jw|clappr|hls|channel|live)/i.test(sAbs) &&
          validateProxyTarget(sAbs, workerOrigin).ok
        ) {
          scriptCandidates.push(sAbs);
        }
      } catch {
        // ignorar
      }
    }
  }

  subEmbeds.sort((a, b) => {
    const pa = EXTRACT_PLAYER_SUBEMBED_PRIORITY_RE.test(a) ? 0 : 1;
    const pb = EXTRACT_PLAYER_SUBEMBED_PRIORITY_RE.test(b) ? 0 : 1;
    return pa - pb;
  });

  return { media, subEmbeds, scriptCandidates };
}

function parseHlsMasterVariantsEdge(manifest = "") {
  const rawLines = String(manifest).split(/\r?\n/).map((l) => l.trim());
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
    if (uri) variants.push({ width, height, bandwidth, uri });
  }
  variants.sort((a, b) => b.height - a.height || b.bandwidth - a.bandwidth);
  return variants;
}

async function verifyStreamAtEdge(mediaUrl, type, referer, workerOrigin, clientUa = "", clientLang = "") {
  if (type === "html5") {
    try {
      const check = await fetchWithSafeRedirects(mediaUrl, workerOrigin, referer, {
        method: "HEAD",
        clientUa,
        clientLang,
        timeoutMs: EXTRACT_FETCH_TIMEOUT_MS,
      });
      if (check.ok && check.response.ok) {
        if (check.response.body?.cancel) await check.response.body.cancel().catch(() => {});
        return {
          tipo: "html5",
          rawUrl: check.effectiveUrl,
          referer,
          calidad: "720p",
          maxHeight: 720,
          resolucionExacta: "",
          forceFullProxy: true,
          verificado: true,
        };
      }
      if (check.ok && check.response.body?.cancel) await check.response.body.cancel().catch(() => {});
    } catch {
      // ignorar
    }
    return null;
  }

  try {
    const fetched = await fetchWithSafeRedirects(mediaUrl, workerOrigin, referer, {
      method: "GET",
      clientUa,
      clientLang,
      timeoutMs: EXTRACT_FETCH_TIMEOUT_MS,
    });
    if (!fetched.ok) return null;
    const { response: upstream, effectiveUrl } = fetched;
    if (!upstream.ok) {
      if (upstream.body?.cancel) await upstream.body.cancel().catch(() => {});
      return null;
    }
    const manifest = await upstream.text();
    if (!manifest.includes("#EXTM3U")) return null;

    const streamClass = classifyHlsStream(manifest, effectiveUrl);
    const variants = parseHlsMasterVariantsEdge(manifest);
    const best = variants[0] || null;
    const maxW = best?.width || 0;
    const maxH = best?.height || 0;
    const calidad =
      maxH >= 2160 ? "4K" : maxH >= 1080 ? "1080p" : maxH >= 720 ? "720p" : maxH >= 480 ? "480p" : "720p";
    const resolucionExacta = maxW > 0 && maxH > 0 ? `${maxW}x${maxH}` : "";
    const isHttpOrigin = /^http:\/\//i.test(effectiveUrl);

    return {
      tipo: "hls",
      rawUrl: effectiveUrl,
      referer,
      calidad,
      maxHeight: maxH || (calidad === "1080p" ? 1080 : 720),
      resolucionExacta,
      streamClass,
      forceFullProxy: Boolean(isHttpOrigin || streamClass === "B-token"),
      verificado: true,
    };
  } catch {
    return null;
  }
}

async function extractPureStreamsForTarget(targetUrl, referer, workerOrigin, clientUa = "", clientLang = "") {
  const discoveredMedia = [];
  const seenMediaUrls = new Set();
  const visitedPages = new Set();

  const walk = async (url, ref, depth = 0) => {
    if (!url || depth > EXTRACT_MAX_DEPTH || visitedPages.has(url) || discoveredMedia.length >= 4) return;
    visitedPages.add(url);

    if (PLAYLIST_EXT_RE.test(url)) {
      if (!seenMediaUrls.has(url)) {
        seenMediaUrls.add(url);
        discoveredMedia.push({ url, type: "hls", referer: ref || url });
      }
      return;
    }

    const fetched = await fetchWithSafeRedirects(url, workerOrigin, ref || url, {
      method: "GET",
      clientUa,
      clientLang,
      timeoutMs: EXTRACT_FETCH_TIMEOUT_MS,
    }).catch(() => null);
    if (!fetched || !fetched.ok) return;
    const { response: resp, effectiveUrl } = fetched;
    if (!resp.ok) {
      if (resp.body?.cancel) await resp.body.cancel().catch(() => {});
      return;
    }
    const cType = resp.headers.get("content-type") || "";
    const text = await resp.text();
    if (/mpegurl/i.test(cType) || text.trimStart().startsWith("#EXTM3U")) {
      if (!seenMediaUrls.has(effectiveUrl)) {
        seenMediaUrls.add(effectiveUrl);
        discoveredMedia.push({ url: effectiveUrl, type: "hls", referer: ref || effectiveUrl });
      }
      return;
    }

    const scanned = scanMediaAndSubEmbeds(text, effectiveUrl, workerOrigin);
    for (const m of scanned.media) {
      if (!seenMediaUrls.has(m.url)) {
        seenMediaUrls.add(m.url);
        discoveredMedia.push({ url: m.url, type: m.type, referer: effectiveUrl });
      }
    }

    if (discoveredMedia.length === 0 && scanned.scriptCandidates.length > 0 && depth < 2) {
      await Promise.allSettled(
        scanned.scriptCandidates.map(async (sUrl) => {
          const sRes = await fetchWithSafeRedirects(sUrl, workerOrigin, effectiveUrl, {
            method: "GET",
            clientUa,
            clientLang,
            timeoutMs: EXTRACT_FETCH_TIMEOUT_MS,
          }).catch(() => null);
          if (!sRes || !sRes.ok || !sRes.response.ok) return;
          const jsText = await sRes.response.text();
          const jsScanned = scanMediaAndSubEmbeds(jsText, effectiveUrl, workerOrigin);
          for (const m of jsScanned.media) {
            if (!seenMediaUrls.has(m.url)) {
              seenMediaUrls.add(m.url);
              discoveredMedia.push({ url: m.url, type: m.type, referer: effectiveUrl });
            }
          }
          for (const se of jsScanned.subEmbeds) {
            if (!scanned.subEmbeds.includes(se)) scanned.subEmbeds.push(se);
          }
        })
      );
    }

    if (discoveredMedia.length === 0 && depth < EXTRACT_MAX_DEPTH && scanned.subEmbeds.length > 0) {
      await Promise.allSettled(
        scanned.subEmbeds.slice(0, 5).map((subUrl) => walk(subUrl, effectiveUrl, depth + 1))
      );
    }
  };

  await walk(targetUrl, referer || targetUrl, 0);

  if (discoveredMedia.length === 0) return [];

  const verifiedList = await Promise.allSettled(
    discoveredMedia
      .slice(0, 4)
      .map((item) => verifyStreamAtEdge(item.url, item.type, item.referer, workerOrigin, clientUa, clientLang))
  );

  const out = [];
  const seenVerified = new Set();
  for (const res of verifiedList) {
    if (res.status !== "fulfilled" || !res.value?.rawUrl) continue;
    if (!seenVerified.has(res.value.rawUrl)) {
      seenVerified.add(res.value.rawUrl);
      out.push(res.value);
    }
  }
  return out;
}

async function handleExtractEndpoint(request, workerOrigin, corsHeaders) {
  if (request.method !== "GET" && request.method !== "POST") {
    return jsonResponse({ error: "Método no permitido" }, 405, corsHeaders);
  }
  const clientUa = request.headers.get("User-Agent") || "";
  const clientLang = request.headers.get("Accept-Language") || "";

  const targets = [];
  if (request.method === "GET") {
    const reqUrl = new URL(request.url);
    const u = reqUrl.searchParams.get("url") || "";
    const ref = reqUrl.searchParams.get("ref") || "";
    if (!u) return jsonResponse({ error: "Falta parámetro ?url=" }, 400, corsHeaders);
    targets.push({ url: u, ref });
  } else {
    let bodyJson = null;
    try {
      bodyJson = await request.json();
    } catch {
      return jsonResponse({ error: "JSON inválido" }, 400, corsHeaders);
    }
    const items = Array.isArray(bodyJson?.urls) ? bodyJson.urls : [];
    for (const item of items.slice(0, EXTRACT_MAX_URLS_PER_BATCH)) {
      if (item && typeof item.url === "string" && item.url.trim()) {
        targets.push({
          url: item.url.trim(),
          ref: typeof item.ref === "string" ? item.ref.trim() : "",
          label: typeof item.label === "string" ? item.label.trim() : "",
          idioma: typeof item.idioma === "string" ? item.idioma.trim() : "",
        });
      }
    }
  }

  if (targets.length === 0) {
    return jsonResponse({ ok: true, streams: [] }, 200, corsHeaders);
  }

  const cacheKey = `extract:${targets.map((t) => `${t.url}|${t.ref}`).join(",")}`;
  const cached = getMemoryCache(cacheKey);
  if (cached) {
    return new Response(cached.body, {
      status: 200,
      headers: {
        ...corsHeaders,
        "Content-Type": cached.contentType,
        "Cache-Control": "no-store",
        "X-Cache": "HIT-EXTRACT",
      },
    });
  }

  const allStreams = [];
  const seen = new Set();

  await Promise.allSettled(
    targets.map(async (tgt) => {
      const check = validateProxyTarget(tgt.url, workerOrigin);
      if (!check.ok) return;
      const extracted = await extractPureStreamsForTarget(
        check.url,
        tgt.ref || check.url,
        workerOrigin,
        clientUa,
        clientLang
      );
      for (const s of extracted) {
        if (!seen.has(s.rawUrl)) {
          seen.add(s.rawUrl);
          allStreams.push({
            ...s,
            sourceUrl: check.url,
            ...(tgt.label ? { label: tgt.label } : {}),
            ...(tgt.idioma ? { idioma: tgt.idioma } : {}),
          });
        }
      }
    })
  );

  const bodyStr = JSON.stringify({ ok: true, streams: allStreams });
  if (allStreams.length > 0) {
    setMemoryCache(cacheKey, bodyStr, "application/json; charset=utf-8", EXTRACT_CACHE_TTL_MS);
  }
  return jsonResponse({ ok: true, streams: allStreams }, 200, {
    ...corsHeaders,
    "Cache-Control": "no-store",
  });
}

// -----------------------------------------------------------------------------
// 9. Entrypoints ES Modules (fetch y scheduled)
// -----------------------------------------------------------------------------

function escapeHtml(raw) {
  return String(raw || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function resolveAllowedParentOrigin(request, workerOrigin) {
  const candidates = [];
  if (request && request.headers) {
    const reqOrigin = request.headers.get("Origin") || "";
    if (reqOrigin) candidates.push(reqOrigin);
    const reqReferer = request.headers.get("Referer") || "";
    if (reqReferer) {
      try {
        candidates.push(new URL(reqReferer).origin);
      } catch {
        // ignorar Referer inválido
      }
    }
  }
  for (const cand of candidates) {
    if (cand && isAllowedOrigin(cand, workerOrigin)) {
      return cand;
    }
  }
  return workerOrigin;
}

function proxyBlockedResponse(check, { embedMode, workerOrigin, request, corsHeaders }) {
  const payload = {
    error: check.error || "Host no permitido en ALLOWED_HOSTS",
    rejectedHost: check.rejectedHost || "",
    ...(check.hop ? { hop: check.hop } : {}),
  };

  if (embedMode && check.status === 403) {
    const safeHost = escapeHtml(payload.rejectedHost || "(desconocido)");
    const safeError = escapeHtml(payload.error);
    const msgJson = JSON.stringify({
      type: "bm:proxy-blocked",
      rejectedHost: payload.rejectedHost,
      error: payload.error,
    });
    const targetParentOrigin = resolveAllowedParentOrigin(request, workerOrigin);
    const safeTargetOrigin = JSON.stringify(targetParentOrigin);
    const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Host bloqueado</title><style>body{margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#070a0f;color:#f4f4f5;font-family:system-ui,sans-serif;padding:24px;text-align:center}.box{max-width:460px;border:1px solid rgba(248,113,113,.35);background:rgba(248,113,113,.08);border-radius:12px;padding:20px}code{background:rgba(255,255,255,.1);padding:2px 6px;border-radius:4px;color:#fff}</style></head><body data-rejected-host="${safeHost}"><div class="box"><p style="margin:0 0 8px;font-weight:700;color:#fecaca">${safeError}</p><p style="margin:0;font-size:13px;color:#e4e4e7">Dominio rechazado (403): <code>${safeHost}</code></p></div><script>try{window.parent&&window.parent!==window&&window.parent.postMessage(${msgJson},${safeTargetOrigin});}catch(e){}</script></body></html>`;
    return new Response(html, {
      status: 403,
      headers: {
        ...corsHeaders,
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Content-Security-Policy": "frame-ancestors *",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  return jsonResponse(payload, check.status || 403, corsHeaders);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const workerOrigin = url.origin;
    // Detección explícita solo dentro de fetch() — nunca en scheduled() ni con global location
    const isWorkersDev = url.hostname.endsWith(".workers.dev");
    const origin = request.headers.get("Origin") || "";
    const corsHeaders = buildCorsHeaders(origin, workerOrigin);

    let routedPath = url.pathname;
    let targetUrl = url.searchParams.get("url") || "";
    let referer = url.searchParams.get("ref") || "";
    let embedMode = url.searchParams.get("embed") === "1";
    let proxySegments = url.searchParams.get("full") === "1";

    const isKnownApiRoute =
      routedPath === "/api/proxy" ||
      routedPath === "/api/hls" ||
      routedPath === "/api/extract" ||
      routedPath === "/api/health" ||
      routedPath === "/api/ranking";

    if (!isKnownApiRoute) {
      const isOwnAppPath =
        routedPath === "/" ||
        routedPath === "/index.html" ||
        routedPath === "/canales" ||
        routedPath === "/manifest.webmanifest" ||
        routedPath === "/favicon.ico" ||
        routedPath.startsWith("/assets/") ||
        routedPath.startsWith("/app-icon") ||
        routedPath.startsWith("/@") ||
        routedPath.startsWith("/src/");

      let bridgedUpstream = "";
      let bridgedReferer = "";
      if (!isOwnAppPath) {
        const reqRef = request.headers.get("Referer") || "";
        if (reqRef.startsWith(`${workerOrigin}/api/proxy`)) {
          try {
            const refParsed = new URL(reqRef);
            const upstreamBase = refParsed.searchParams.get("url") || "";
            if (upstreamBase && /^https?:\/\//i.test(upstreamBase)) {
              const relSub = routedPath.startsWith("/api/")
                ? routedPath.slice(5)
                : routedPath;
              bridgedUpstream = new URL(`${relSub}${url.search}`, upstreamBase).toString();
              bridgedReferer = upstreamBase;
            }
          } catch {
            bridgedUpstream = "";
          }
        }
      }

      if (bridgedUpstream) {
        const checkBridge = validateProxyTarget(bridgedUpstream, workerOrigin);
        if (!checkBridge.ok) {
          return jsonResponse(
            { error: checkBridge.error, rejectedHost: checkBridge.rejectedHost || "" },
            checkBridge.status || 403,
            corsHeaders
          );
        }
        const secDest = request.headers.get("Sec-Fetch-Dest") || "";
        if (
          request.method === "GET" &&
          (secDest === "script" || /\.(?:mjs|js)(?:$|\?)/i.test(bridgedUpstream))
        ) {
          const destUrl = `${workerOrigin}/api/proxy?url=${encodeURIComponent(
            bridgedUpstream
          )}&ref=${encodeURIComponent(bridgedReferer)}`;
          return new Response(null, {
            status: 302,
            headers: {
              ...corsHeaders,
              Location: destUrl,
              "Cache-Control": "no-store",
            },
          });
        }
        routedPath = PLAYLIST_EXT_RE.test(bridgedUpstream) ? "/api/hls" : "/api/proxy";
        targetUrl = bridgedUpstream;
        referer = bridgedReferer;
        embedMode = false;
        proxySegments = false;
      } else if (!routedPath.startsWith("/api/")) {
        if (env && env.ASSETS && typeof env.ASSETS.fetch === "function") {
          return env.ASSETS.fetch(request);
        }
        return jsonResponse({ error: "Ruta no encontrada" }, 404, corsHeaders);
      }
    }

    // Preflight CORS
    if (request.method === "OPTIONS") {
      if (origin && !isAllowedOrigin(origin, workerOrigin)) {
        return jsonResponse(
          { error: "Origen no permitido en ALLOWED_ORIGINS" },
          403,
          { Vary: "Origin" }
        );
      }
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    // Si hay Origin explícito y no está autorizado, rechazar (disuasión, no auth)
    if (origin && !isAllowedOrigin(origin, workerOrigin)) {
      return jsonResponse(
        { error: "Origen no permitido en ALLOWED_ORIGINS" },
        403,
        { Vary: "Origin" }
      );
    }

    if (routedPath === "/api/health") {
      const validTargets = HEALTH_TARGETS.filter((t) => isValidHealthUrl(t.healthUrl)).length;
      return jsonResponse(
        {
          ok: true,
          phase: "1B",
          isWorkersDev,
          cacheMode: isWorkersDev ? "memory-fallback" : "edge-cache",
          memoryCacheEntries: memoryCache.size,
          memoryCacheLimit: MAX_MEMORY_CACHE_ENTRIES,
          kvBound: Boolean(env && env.RANKING_KV),
          allowedHostsCount: ALLOWED_HOSTS.length,
          ssrfMode: ALLOWED_HOSTS.length > 0 ? "fail-closed-allowlist" : "deny-all",
          hlsDefaultMode: "economic",
          htmlSanitizer: "HTMLRewriter-streaming",
          healthTargetsTotal: HEALTH_TARGETS.length,
          healthTargetsActive: validTargets,
          healthTargetsSkippedTodo: HEALTH_TARGETS.length - validTargets,
        },
        200,
        corsHeaders
      );
    }

    if (routedPath === "/api/ranking") {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return jsonResponse({ error: "Método no permitido" }, 405, corsHeaders);
      }
      return handleRanking(request, env, ctx, corsHeaders, isWorkersDev);
    }

    if (routedPath === "/api/extract") {
      return handleExtractEndpoint(request, workerOrigin, corsHeaders);
    }

    if (routedPath !== "/api/proxy" && routedPath !== "/api/hls") {
      return jsonResponse({ error: "Ruta API no encontrada" }, 404, corsHeaders);
    }

    if (!targetUrl) {
      return jsonResponse({ error: "Falta parámetro ?url=" }, 400, corsHeaders);
    }

    const initialCheck = validateProxyTarget(targetUrl, workerOrigin);
    if (!initialCheck.ok) {
      return proxyBlockedResponse(initialCheck, {
        embedMode: routedPath === "/api/proxy" && embedMode,
        workerOrigin,
        request,
        corsHeaders,
      });
    }

    try {
      const clientUa = request.headers.get("User-Agent") || "";
      const clientLang = request.headers.get("Accept-Language") || "";

      if (routedPath === "/api/hls") {
        if (request.method !== "GET" && request.method !== "HEAD") {
          return jsonResponse({ error: "Método no permitido" }, 405, corsHeaders);
        }

        const manifestCacheKey = `hls:${proxySegments ? "full" : "eco"}:${initialCheck.url}:${referer}`;
        const manifestCacheUrl = new URL(
          `/__internal/hls-cache?k=${encodeURIComponent(manifestCacheKey)}`,
          workerOrigin
        ).toString();

        // Caché corta de manifiestos (4 s): Map en *.workers.dev, caches.default en dominio propio
        if (request.method === "GET") {
          if (isWorkersDev) {
            const cached = getMemoryCache(manifestCacheKey);
            if (cached) {
              return new Response(cached.body, {
                status: 200,
                headers: {
                  ...corsHeaders,
                  "Content-Type": cached.contentType,
                  "Cache-Control": `public, max-age=${MANIFEST_CACHE_TTL_SECONDS}`,
                  "X-Content-Type-Options": "nosniff",
                  "X-Cache": "HIT-MEMORY",
                  "X-BM-HLS-Mode": proxySegments ? "full" : "economic",
                },
              });
            }
          } else if (typeof caches !== "undefined" && caches.default) {
            const edgeCached = await caches.default.match(new Request(manifestCacheUrl));
            if (edgeCached) {
              const hitHeaders = new Headers(edgeCached.headers);
              for (const [k, v] of Object.entries(corsHeaders)) hitHeaders.set(k, v);
              hitHeaders.set("X-Cache", "HIT-EDGE");
              return new Response(edgeCached.body, { status: 200, headers: hitHeaders });
            }
          }
        }

        const fetched = await fetchWithSafeRedirects(initialCheck.url, workerOrigin, referer, {
          method: "GET",
          clientUa,
          clientLang,
        });
        if (!fetched.ok) {
          return jsonResponse(
            {
              error: fetched.check.error,
              rejectedHost: fetched.check.rejectedHost || "",
              ...(fetched.check.hop ? { hop: fetched.check.hop } : {}),
            },
            fetched.check.status,
            corsHeaders
          );
        }

        const { response: upstream, effectiveUrl } = fetched;
        if (!upstream.ok) {
          if (upstream.body && typeof upstream.body.cancel === "function") {
            await upstream.body.cancel().catch(() => {});
          }
          return new Response(`Upstream HLS error ${upstream.status}`, {
            status: upstream.status,
            headers: {
              ...corsHeaders,
              "Content-Type": "text/plain; charset=utf-8",
              "X-Content-Type-Options": "nosniff",
            },
          });
        }

        const contentLen = Number(upstream.headers.get("content-length") || "0");
        if (contentLen > MAX_MANIFEST_BYTES) {
          if (upstream.body && typeof upstream.body.cancel === "function") {
            await upstream.body.cancel().catch(() => {});
          }
          return jsonResponse({ error: "Manifiesto HLS demasiado grande" }, 502, corsHeaders);
        }

        const manifest = await upstream.text();
        if (manifest.length > MAX_MANIFEST_BYTES) {
          return jsonResponse({ error: "Manifiesto HLS demasiado grande" }, 502, corsHeaders);
        }

        const streamClass = classifyHlsStream(manifest, effectiveUrl);
        const rewritten = rewriteM3u8Manifest(manifest, effectiveUrl, referer, workerOrigin, {
          proxySegments,
        });

        const hlsHeaders = {
          ...corsHeaders,
          "Content-Type": "application/vnd.apple.mpegurl; charset=utf-8",
          "Cache-Control": `public, max-age=${MANIFEST_CACHE_TTL_SECONDS}`,
          "X-Content-Type-Options": "nosniff",
          "X-Cache": "MISS",
          "X-BM-HLS-Mode": proxySegments ? "full" : "economic",
          "X-BM-Stream-Class": streamClass,
        };

        if (request.method === "GET") {
          if (isWorkersDev) {
            setMemoryCache(
              manifestCacheKey,
              rewritten,
              "application/vnd.apple.mpegurl; charset=utf-8",
              MANIFEST_CACHE_TTL_MS
            );
          } else if (typeof caches !== "undefined" && caches.default) {
            const toCache = new Response(rewritten, { status: 200, headers: hlsHeaders });
            if (ctx && typeof ctx.waitUntil === "function") {
              ctx.waitUntil(caches.default.put(new Request(manifestCacheUrl), toCache));
            }
          }
        }

        return new Response(rewritten, { status: 200, headers: hlsHeaders });
      }

      // /api/proxy
      if (!["GET", "HEAD", "POST"].includes(request.method)) {
        return jsonResponse({ error: "Método no permitido" }, 405, corsHeaders);
      }

      let body = null;
      let reqContentType = "";
      if (request.method === "POST") {
        const len = Number(request.headers.get("content-length") || "0");
        if (len > MAX_PROXY_POST_BYTES) {
          return jsonResponse({ error: "Cuerpo POST demasiado grande" }, 413, corsHeaders);
        }
        body = await request.arrayBuffer();
        if (body.byteLength > MAX_PROXY_POST_BYTES) {
          return jsonResponse({ error: "Cuerpo POST demasiado grande" }, 413, corsHeaders);
        }
        reqContentType = request.headers.get("content-type") || "";
      }

      const fetched = await fetchWithSafeRedirects(initialCheck.url, workerOrigin, referer, {
        method: request.method,
        body,
        contentType: reqContentType,
        range: request.headers.get("range") || "",
        clientUa,
        clientLang,
        clientAccept: request.headers.get("Accept") || "",
      });
      if (!fetched.ok) {
        return proxyBlockedResponse(fetched.check, {
          embedMode,
          workerOrigin,
          request,
          corsHeaders,
        });
      }

      const { response: upstream, effectiveUrl } = fetched;
      const contentType = upstream.headers.get("content-type") || "application/octet-stream";

      // Detectar manifiestos HLS devueltos por /api/proxy y aplicar modo económico + tope de tamaño
      if (/mpegurl/i.test(contentType) || PLAYLIST_EXT_RE.test(effectiveUrl)) {
        const contentLen = Number(upstream.headers.get("content-length") || "0");
        if (contentLen > MAX_MANIFEST_BYTES) {
          if (upstream.body && typeof upstream.body.cancel === "function") {
            await upstream.body.cancel().catch(() => {});
          }
          return jsonResponse({ error: "Manifiesto HLS demasiado grande" }, 502, corsHeaders);
        }
        const manifest = await upstream.text();
        if (manifest.length > MAX_MANIFEST_BYTES) {
          return jsonResponse({ error: "Manifiesto HLS demasiado grande" }, 502, corsHeaders);
        }
        if (manifest.includes("#EXTM3U")) {
          const streamClass = classifyHlsStream(manifest, effectiveUrl);
          const rewritten = rewriteM3u8Manifest(manifest, effectiveUrl, referer, workerOrigin, {
            proxySegments,
          });
          return new Response(rewritten, {
            status: upstream.status,
            headers: {
              ...corsHeaders,
              "Content-Type": "application/vnd.apple.mpegurl; charset=utf-8",
              "Cache-Control": `public, max-age=${MANIFEST_CACHE_TTL_SECONDS}`,
              "X-Content-Type-Options": "nosniff",
              "X-BM-HLS-Mode": proxySegments ? "full" : "economic",
              "X-BM-Stream-Class": streamClass,
            },
          });
        }
        return new Response(manifest, {
          status: upstream.status,
          headers: {
            ...corsHeaders,
            "Content-Type": contentType,
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
          },
        });
      }

      // HTML en modo embed: streaming con HTMLRewriter en una pasada y corte limpio por tamaño
      if (embedMode && /text\/html/i.test(contentType)) {
        const htmlLen = Number(upstream.headers.get("content-length") || "0");
        if (htmlLen > MAX_HTML_BYTES) {
          if (upstream.body && typeof upstream.body.cancel === "function") {
            await upstream.body.cancel().catch(() => {});
          }
          return jsonResponse({ error: "Documento HTML demasiado grande" }, 502, corsHeaders);
        }
        let limitedStream = upstream.body;
        if (upstream.body && typeof TransformStream !== "undefined") {
          let seenBytes = 0;
          const limiter = new TransformStream({
            transform(chunk, controller) {
              seenBytes += chunk.byteLength || 0;
              if (seenBytes > MAX_HTML_BYTES) {
                controller.terminate();
                return;
              }
              controller.enqueue(chunk);
            },
          });
          limitedStream = upstream.body.pipeThrough(limiter);
        }
        const limitedUpstream = new Response(limitedStream, {
          status: upstream.status,
          headers: upstream.headers,
        });
        return sanitizeAndRewriteHtmlResponse(limitedUpstream, effectiveUrl, workerOrigin, referer, {
          corsHeaders,
          proxySegments,
          parentOrigin: resolveAllowedParentOrigin(request, workerOrigin),
        });
      }

      // Resto de respuestas (JS, CSS, claves HLS, JSON, etc.): streaming directo con cabeceras seguras
      const outHeaders = new Headers();
      outHeaders.set("Content-Type", contentType);
      outHeaders.set("Cache-Control", "no-store");
      outHeaders.set("Referrer-Policy", "strict-origin-when-cross-origin");
      outHeaders.set("X-Content-Type-Options", "nosniff");
      const passContentLength = upstream.headers.get("content-length");
      if (passContentLength) outHeaders.set("Content-Length", passContentLength);
      const passContentRange = upstream.headers.get("content-range");
      if (passContentRange) outHeaders.set("Content-Range", passContentRange);
      const passAcceptRanges = upstream.headers.get("accept-ranges");
      if (passAcceptRanges) outHeaders.set("Accept-Ranges", passAcceptRanges);
      for (const [k, v] of Object.entries(corsHeaders)) {
        outHeaders.set(k, v);
      }

      return new Response(upstream.body, {
        status: upstream.status,
        headers: outHeaders,
      });
    } catch (err) {
      const isTimeout = err && err.name === "AbortError";
      return jsonResponse(
        {
          error: isTimeout
            ? "Tiempo de espera agotado al contactar el origen"
            : err instanceof Error
              ? err.message
              : "Worker proxy error",
        },
        isTimeout ? 504 : 502,
        corsHeaders
      );
    }
  },

  async scheduled(controller, env, ctx) {
    // Nunca calcular isWorkersDev ni leer `request` / `location` dentro de scheduled().
    ctx.waitUntil(runHealthCheck(env));
  },
};
