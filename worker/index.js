import {
  CORS_HEADERS,
  EMBED_FRAME_HEADERS,
  proxyFetch,
  rewriteEmbedHtml,
  rewriteM3u8Manifest,
} from "../server/proxy-core.js";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (!url.pathname.startsWith("/api/")) {
      return env.ASSETS.fetch(request);
    }

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const targetUrl = url.searchParams.get("url");
    const referer = url.searchParams.get("ref") || "";
    const embedMode = url.searchParams.get("embed") === "1";

    if (!targetUrl) {
      return new Response(JSON.stringify({ error: "Falta parámetro ?url=" }), {
        status: 400,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8" },
      });
    }

    try {
      const parsedTarget = new URL(targetUrl);
      if (parsedTarget.origin === url.origin) {
        return new Response(JSON.stringify({ error: "No se permite auto-proxy" }), {
          status: 400,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8" },
        });
      }

      if (url.pathname === "/api/proxy") {
        const isPost = request.method === "POST";
        const body = isPost ? await request.arrayBuffer() : null;
        const reqContentType = request.headers.get("content-type") || "";
        const upstream = await proxyFetch(targetUrl, referer, {
          method: request.method,
          body,
          contentType: reqContentType,
        });
        const contentType = upstream.headers.get("content-type") || "application/octet-stream";
        const effectiveUrl = upstream.url || targetUrl;

        if (/mpegurl/i.test(contentType) || /\.m3u8(\?|$)/i.test(effectiveUrl)) {
          const manifest = await upstream.text();
          if (manifest.includes("#EXTM3U")) {
            const rewritten = rewriteM3u8Manifest(manifest, effectiveUrl, referer, url.origin);
            return new Response(rewritten, {
              status: upstream.status,
              headers: {
                ...CORS_HEADERS,
                "Content-Type": "application/vnd.apple.mpegurl; charset=utf-8",
                "Cache-Control": "no-store",
              },
            });
          }
          return new Response(manifest, {
            status: upstream.status,
            headers: {
              ...EMBED_FRAME_HEADERS,
              "Content-Type": contentType,
            },
          });
        }

        if (embedMode && /text\/html/i.test(contentType)) {
          const html = await upstream.text();
          const rewrittenHtml = rewriteEmbedHtml(html, effectiveUrl, url.origin, referer);
          return new Response(rewrittenHtml, {
            status: upstream.status,
            headers: {
              ...EMBED_FRAME_HEADERS,
              "Content-Type": contentType,
            },
          });
        }

        return new Response(upstream.body, {
          status: upstream.status,
          headers: {
            ...EMBED_FRAME_HEADERS,
            "Content-Type": contentType,
          },
        });
      }

      if (url.pathname === "/api/hls") {
        const upstream = await proxyFetch(targetUrl, referer);
        if (!upstream.ok) {
          return new Response(`Upstream HLS error ${upstream.status}`, {
            status: upstream.status,
            headers: { ...CORS_HEADERS, "Content-Type": "text/plain; charset=utf-8" },
          });
        }
        const effectiveUrl = upstream.url || targetUrl;
        const manifest = await upstream.text();
        const rewritten = rewriteM3u8Manifest(manifest, effectiveUrl, referer, url.origin);
        return new Response(rewritten, {
          status: 200,
          headers: {
            ...CORS_HEADERS,
            "Content-Type": "application/vnd.apple.mpegurl; charset=utf-8",
            "Cache-Control": "no-store",
          },
        });
      }

      return new Response(JSON.stringify({ error: "Ruta API no encontrada" }), {
        status: 404,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8" },
      });
    } catch (err) {
      return new Response(
        JSON.stringify({ error: err instanceof Error ? err.message : "Worker proxy error" }),
        {
          status: 502,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8" },
        }
      );
    }
  },
};
