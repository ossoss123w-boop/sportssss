const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": "*",
  "Access-Control-Expose-Headers": "*",
};

function buildUpstreamHeaders(targetUrl, referer) {
  const u = new URL(targetUrl);
  const effectiveRef = referer || `${u.origin}/`;
  let effectiveOrigin = u.origin;
  try {
    effectiveOrigin = new URL(effectiveRef).origin;
  } catch {
    // keep u.origin
  }
  return {
    "User-Agent": BROWSER_UA,
    Accept:
      "text/html,application/xhtml+xml,application/xml;q=0.9,application/vnd.apple.mpegurl,application/x-mpegURL,*/*;q=0.8",
    "Accept-Language": "es-ES,es;q=0.9,en;q=0.8",
    Referer: effectiveRef,
    Origin: effectiveOrigin,
  };
}

export function rewriteM3u8Manifest(manifestText, baseUrl, referer, requestOrigin = "") {
  const base = new URL(baseUrl);
  const refParam = referer ? `&ref=${encodeURIComponent(referer)}` : "";

  const toAbsoluteHlsOrProxy = (rawUri, forceHls = false) => {
    const resolved = new URL(rawUri.trim(), base).toString();
    const isPlaylist = forceHls || /\.m3u8(\?|$)/i.test(resolved);
    const path = isPlaylist ? "/api/hls" : "/api/proxy";
    return `${requestOrigin}${path}?url=${encodeURIComponent(resolved)}${refParam}`;
  };

  return manifestText
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (trimmed.startsWith("#")) {
        return line.replace(/URI="([^"]+)"/gi, (_, uri) => {
          const isKey = /^#EXT-X-KEY/i.test(trimmed);
          return `URI="${toAbsoluteHlsOrProxy(uri, isKey)}"`;
        });
      }
      return toAbsoluteHlsOrProxy(trimmed, false);
    })
    .join("\n");
}

export const EMBED_FRAME_HEADERS = {
  ...CORS_HEADERS,
  "Content-Security-Policy": "frame-ancestors *",
  "Cache-Control": "no-store",
};

export function rewriteEmbedHtml(htmlText, effectiveUrl) {
  let baseHref = "";
  try {
    const u = new URL(effectiveUrl);
    baseHref = `${u.origin}${u.pathname.replace(/[^/]*$/, "")}`;
  } catch {
    return htmlText;
  }

  const baseTag = `<base href="${baseHref}">`;
  if (/<base\b/i.test(htmlText)) return htmlText;
  if (/<head\b[^>]*>/i.test(htmlText)) {
    return htmlText.replace(/<head\b([^>]*)>/i, `<head$1>${baseTag}`);
  }
  return `${baseTag}${htmlText}`;
}

export async function proxyFetch(targetUrl, referer) {
  const parsed = new URL(targetUrl);
  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new Error("Protocolo no permitido");
  }
  return fetch(parsed.toString(), {
    method: "GET",
    headers: buildUpstreamHeaders(parsed.toString(), referer),
    redirect: "follow",
  });
}
