import { CORS_HEADERS, proxyFetch, rewriteM3u8Manifest } from "../server/proxy-core.js";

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

    if (!targetUrl) {
      return new Response(JSON.stringify({ error: "Falta parámetro ?url=" }), {
        status: 400,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8" },
      });
    }

    try {
      if (url.pathname === "/api/proxy") {
        const upstream = await proxyFetch(targetUrl, referer);
        const contentType = upstream.headers.get("content-type") || "application/octet-stream";
        return new Response(upstream.body, {
          status: upstream.status,
          headers: {
            ...CORS_HEADERS,
            "Content-Type": contentType,
            "Cache-Control": "no-store",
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
