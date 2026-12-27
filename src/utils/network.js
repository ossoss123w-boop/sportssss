/**
 * Utilidades de red compatibles con navegadores antiguos de Smart TV:
 * - Usa AbortController + setTimeout en lugar de AbortSignal.timeout().
 * - Caché de ranking en memoria + localStorage (TTL 90 s).
 * - Detección y registro de `rejectedHost` cuando el Worker responde 403.
 * - Hints preconnect / dns-prefetch para los 3 dominios principales.
 */

const RANKING_CACHE_KEY = "bm:ranking:v1";
const RANKING_TTL_MS = 90 * 1000;

let rankingMemCache = null; // { expiresAt: number, data: object }
let rankingInFlight = null;

/**
 * fetch() con timeout compatible con Smart TV (sin AbortSignal.timeout)
 * y encadenamiento opcional a un AbortSignal externo para cancelar al cambiar de evento.
 */
export function fetchWithTimeout(url, options = {}, timeoutMs = 4500, externalSignal = null) {
  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timer);
      controller.abort();
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  return fetch(url, { ...options, signal: controller.signal })
    .catch((err) => {
      if (timedOut && err && err.name === "AbortError") {
        const timeoutErr = new Error(`Tiempo de espera agotado (${timeoutMs} ms)`);
        timeoutErr.name = "TimeoutError";
        throw timeoutErr;
      }
      throw err;
    })
    .finally(() => {
      clearTimeout(timer);
      if (externalSignal) {
        externalSignal.removeEventListener("abort", onExternalAbort);
      }
    });
}

/**
 * Extrae `rejectedHost` de una respuesta 403 del Worker (/api/proxy o /api/hls)
 * y lo muestra claramente en consola para facilitar el alta de CDNs secundarios.
 */
export async function inspectProxyForbidden(response, sourceUrl = "", context = "proxy") {
  if (!response || response.status !== 403) return null;
  let rejectedHost = "";
  let message = "Host bloqueado por ALLOWED_HOSTS (403)";
  try {
    const data = await response.clone().json();
    if (data && typeof data === "object") {
      if (typeof data.rejectedHost === "string" && data.rejectedHost.trim()) {
        rejectedHost = data.rejectedHost.trim();
      }
      if (typeof data.error === "string" && data.error.trim()) {
        message = data.error.trim();
      }
    }
  } catch {
    // La respuesta 403 puede venir de un antibot externo sin JSON del Worker
    return null;
  }

  if (!rejectedHost && sourceUrl) {
    try {
      rejectedHost = new URL(sourceUrl).hostname;
    } catch {
      rejectedHost = "";
    }
  }

  if (rejectedHost) {
    console.warn(
      `[BYMONTANA][${context}] 403 bloqueado — rejectedHost: "${rejectedHost}" (${message})`,
      sourceUrl || ""
    );
  }

  return { rejectedHost, message };
}

function readLocalRankingCache() {
  try {
    if (typeof localStorage === "undefined") return null;
    const raw = localStorage.getItem(RANKING_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    if (Date.now() >= Number(parsed.expiresAt || 0)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeLocalRankingCache(entry) {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(RANKING_CACHE_KEY, JSON.stringify(entry));
  } catch {
    // Ignorar errores de cuota o modo privado
  }
}

/**
 * Obtiene el ranking dinámico del Worker (/api/ranking) con caché de 90 s.
 * Falla en silencio si no está disponible para no bloquear la cartelera.
 */
export async function fetchProviderRanking({ force = false, signal = null } = {}) {
  const now = Date.now();
  if (!force) {
    if (rankingMemCache && now < rankingMemCache.expiresAt) {
      return rankingMemCache.data;
    }
    const local = readLocalRankingCache();
    if (local && local.data) {
      rankingMemCache = local;
      return local.data;
    }
  }

  if (rankingInFlight && !force) {
    return rankingInFlight;
  }

  const req = fetchWithTimeout("/api/ranking", { method: "GET" }, 3500, signal)
    .then(async (res) => {
      if (!res.ok) return { targets: {} };
      const data = await res.json();
      const normalized = data && typeof data === "object" ? data : { targets: {} };
      const entry = {
        expiresAt: Date.now() + RANKING_TTL_MS,
        data: normalized,
      };
      rankingMemCache = entry;
      writeLocalRankingCache(entry);
      return normalized;
    })
    .catch(() => ({ targets: {} }))
    .finally(() => {
      if (rankingInFlight === req) {
        rankingInFlight = null;
      }
    });

  rankingInFlight = req;
  return req;
}

/**
 * Añade <link rel="preconnect"> y <link rel="dns-prefetch"> para los 3 dominios principales.
 */
export function applyTopPreconnectHints(origins = []) {
  if (typeof document === "undefined" || !document.head) return;
  const seen = new Set();
  const topOrigins = [];

  for (const raw of origins) {
    if (!raw || typeof raw !== "string") continue;
    try {
      const origin = new URL(raw).origin;
      if (origin === window.location.origin || seen.has(origin)) continue;
      seen.add(origin);
      topOrigins.push(origin);
      if (topOrigins.length >= 3) break;
    } catch {
      // ignorar URL inválida
    }
  }

  const existing = document.head.querySelectorAll('link[data-bm-preconnect="1"]');
  existing.forEach((node) => node.remove());

  for (const origin of topOrigins) {
    const dns = document.createElement("link");
    dns.rel = "dns-prefetch";
    dns.href = origin;
    dns.dataset.bmPreconnect = "1";
    document.head.appendChild(dns);

    const pre = document.createElement("link");
    pre.rel = "preconnect";
    pre.href = origin;
    pre.crossOrigin = "anonymous";
    pre.dataset.bmPreconnect = "1";
    document.head.appendChild(pre);
  }
}

export function isLowResourceDevice() {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  if (/(VIDAA|Tizen|web0S|WebOS|Android TV|SmartTV|SMART-TV|Hisense|BRAVIA|AFT|Roku|NetCast|Viera)/i.test(ua)) {
    return true;
  }
  if (typeof navigator.deviceMemory === "number" && navigator.deviceMemory <= 2) {
    return true;
  }
  return false;
}

export function getWorkerOrigin() {
  const configured =
    (typeof import.meta !== "undefined" && import.meta.env?.VITE_WORKER_ORIGIN) || "";
  if (configured && /^https?:\/\//i.test(configured)) {
    try {
      return new URL(configured).origin;
    } catch {
      // ignorar URL inválida
    }
  }
  if (typeof window !== "undefined") {
    return window.location.origin;
  }
  return "";
}

const GUARD_AD_URL_RE =
  /(?:aclib|acscdn\.com|czernik\.org|marksdespitelinear\.com|profitableratecpmnetwork\.com|livenswhacked\.com|vbcojhroxkoaf\.online|waterera\.net|embed\.tawk\.to|runpop|popads|popcash|exoclick|juicyads|propellerads|adsterra|hilltopads|clickadu|monetag|realsrv\.com|magsrv\.com|onclickalgo\.com|popunder\.net|tsyndicate\.com|trafficjunky\.net|trafficstars\.com|ero-advertising|popmyads|bidgear|adnxs\.com|wyylde|top-vpn|capitalhospitals\.org|llvpn\.com|justestslacked|wpnxiswpuyrfn|cogwayskerb|histats\.com|waust\.at|doubleclick\.net|googlesyndication\.com|googleadservices\.com)/i;

let windowOpenGuardInstalled = false;

/**
 * Guardia a nivel de página para window.open:
 * bloquea popups automáticos sin gesto de usuario, URLs no http(s) o dominios de anuncios,
 * y fuerza noopener,noreferrer cuando se permite una apertura legítima.
 */
export function installWindowOpenGuard() {
  if (typeof window === "undefined" || windowOpenGuardInstalled) return;
  windowOpenGuardInstalled = true;
  const origOpen = typeof window.open === "function" ? window.open.bind(window) : null;

  if (origOpen) {
    const AUTH_POPUP_URL_RE =
      /^https:\/\/(?:[a-z0-9-]+\.(?:firebaseapp\.com|web\.app)|accounts\.google\.com)\//i;

    const guardedOpen = function guardedOpen(url, target, features) {
      const raw = typeof url === "string" ? url.trim() : "";
      const isPendingAuthBlank =
        (!raw || raw === "about:blank") &&
        typeof window.__bmAuthPopupPendingUntil === "number" &&
        Date.now() <= window.__bmAuthPopupPendingUntil;

      if (isPendingAuthBlank || AUTH_POPUP_URL_RE.test(raw)) {
        return origOpen(url, target, features);
      }

      if (!raw || GUARD_AD_URL_RE.test(raw)) return null;
      let parsed;
      try {
        parsed = new URL(raw, window.location.origin);
      } catch {
        return null;
      }
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
      if (
        typeof navigator !== "undefined" &&
        navigator.userActivation &&
        !navigator.userActivation.isActive
      ) {
        return null;
      }
      const safeFeatures = [features, "noopener", "noreferrer"].filter(Boolean).join(",");
      return origOpen(parsed.toString(), target || "_blank", safeFeatures);
    };

    try {
      Object.defineProperty(window, "open", {
        value: guardedOpen,
        writable: false,
        configurable: false,
      });
    } catch {
      try {
        window.open = guardedOpen;
      } catch {
        // Algunos navegadores antiguos impiden reasignar window.open
      }
    }
  }

  // Bloqueo en captura ante enlaces de anuncios inyectados o popups al abrir el reproductor
  if (typeof document !== "undefined") {
    document.addEventListener(
      "click",
      (ev) => {
        let node = ev?.target;
        while (node && node !== document && node.nodeType === 1) {
          if (node.tagName === "A") {
            const href = node.getAttribute("href") || "";
            if (GUARD_AD_URL_RE.test(href) || /^javascript:/i.test(href.trim())) {
              ev.preventDefault();
              ev.stopPropagation();
              return;
            }
          }
          node = node.parentElement;
        }
      },
      true
    );
  }

  // Protección contra redirecciones/cierres accidentales solo mientras el reproductor esté abierto
  window.addEventListener("beforeunload", (ev) => {
    if (typeof document !== "undefined" && document.querySelector('[data-modal-content="true"]')) {
      ev.preventDefault();
      ev.returnValue = "";
    }
  });
}

