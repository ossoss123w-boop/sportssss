import fs from "fs";
import path from "path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import {
  CORS_HEADERS,
  EMBED_FRAME_HEADERS,
  proxyFetch,
  rewriteEmbedHtml,
  rewriteM3u8Manifest,
} from "./server/proxy-core.js";

function readRequestBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", () => resolve(Buffer.alloc(0)));
  });
}

function createApiMiddleware() {
  return async (req, res, next) => {
    if (!req.url || !req.url.startsWith("/api/")) {
      return next();
    }
    if (req.method === "OPTIONS") {
      res.writeHead(204, CORS_HEADERS);
      return res.end();
    }
    try {
      const reqUrl = new URL(req.url, `http://${req.headers.host || "localhost:3000"}`);

      if (reqUrl.pathname === "/api/health") {
        res.writeHead(200, {
          ...CORS_HEADERS,
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store",
        });
        return res.end(JSON.stringify({ ok: true, mode: "vite-dev-proxy" }));
      }

      if (reqUrl.pathname === "/api/ranking") {
        res.writeHead(200, {
          ...CORS_HEADERS,
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store",
        });
        return res.end(JSON.stringify({ targets: {}, source: "dev-fallback" }));
      }

      const targetUrl = reqUrl.searchParams.get("url");
      const referer = reqUrl.searchParams.get("ref") || "";
      const embedMode = reqUrl.searchParams.get("embed") === "1";

      if (!targetUrl) {
        res.writeHead(400, {
          ...CORS_HEADERS,
          "Content-Type": "application/json; charset=utf-8",
        });
        return res.end(JSON.stringify({ error: "Falta parámetro ?url=" }));
      }

      const parsedTarget = new URL(targetUrl);
      if (parsedTarget.origin === reqUrl.origin) {
        res.writeHead(400, {
          ...CORS_HEADERS,
          "Content-Type": "application/json; charset=utf-8",
        });
        return res.end(JSON.stringify({ error: "No se permite auto-proxy" }));
      }

      if (reqUrl.pathname === "/api/proxy") {
        const isPost = req.method === "POST";
        const body = isPost ? await readRequestBody(req) : null;
        const reqContentType = String(req.headers["content-type"] || "");
        const upstream = await proxyFetch(targetUrl, referer, {
          method: req.method,
          body,
          contentType: reqContentType,
        });
        const contentType =
          upstream.headers.get("content-type") || "application/octet-stream";
        const effectiveUrl = upstream.url || targetUrl;

        if (/mpegurl/i.test(contentType) || /\.m3u8(\?|$)/i.test(effectiveUrl)) {
          const manifest = await upstream.text();
          if (manifest.includes("#EXTM3U")) {
            const rewritten = rewriteM3u8Manifest(manifest, effectiveUrl, referer, reqUrl.origin);
            res.writeHead(upstream.status, {
              ...CORS_HEADERS,
              "Content-Type": "application/vnd.apple.mpegurl; charset=utf-8",
              "Cache-Control": "no-store",
              "X-Final-Url": effectiveUrl,
            });
            return res.end(rewritten);
          }
          res.writeHead(upstream.status, {
            ...EMBED_FRAME_HEADERS,
            "Content-Type": contentType,
            "X-Final-Url": effectiveUrl,
          });
          return res.end(manifest);
        }

        if (embedMode && /text\/html/i.test(contentType)) {
          const html = await upstream.text();
          const rewrittenHtml = rewriteEmbedHtml(html, effectiveUrl, reqUrl.origin, referer);
          res.writeHead(upstream.status, {
            ...EMBED_FRAME_HEADERS,
            "Content-Type": contentType,
            "X-Final-Url": effectiveUrl,
          });
          return res.end(rewrittenHtml);
        }

        const buf = Buffer.from(await upstream.arrayBuffer());
        res.writeHead(upstream.status, {
          ...EMBED_FRAME_HEADERS,
          "Content-Type": contentType,
          "X-Final-Url": effectiveUrl,
        });
        return res.end(buf);
      }

      if (reqUrl.pathname === "/api/hls") {
        const upstream = await proxyFetch(targetUrl, referer);
        if (!upstream.ok) {
          res.writeHead(upstream.status, {
            ...CORS_HEADERS,
            "Content-Type": "text/plain; charset=utf-8",
          });
          return res.end(`Upstream HLS error ${upstream.status}`);
        }
        const effectiveUrl = upstream.url || targetUrl;
        const manifest = await upstream.text();
        if (!manifest.includes("#EXTM3U")) {
          res.writeHead(502, {
            ...CORS_HEADERS,
            "Content-Type": "text/plain; charset=utf-8",
          });
          return res.end("Respuesta upstream sin manifiesto HLS válido (#EXTM3U)");
        }
        const rewritten = rewriteM3u8Manifest(manifest, effectiveUrl, referer, reqUrl.origin);
        res.writeHead(200, {
          ...CORS_HEADERS,
          "Content-Type": "application/vnd.apple.mpegurl; charset=utf-8",
          "Cache-Control": "no-store",
          "X-Final-Url": effectiveUrl,
        });
        return res.end(rewritten);
      }

      res.writeHead(404, {
        ...CORS_HEADERS,
        "Content-Type": "application/json; charset=utf-8",
      });
      res.end(JSON.stringify({ error: "Ruta API no encontrada" }));
    } catch (err) {
      res.writeHead(502, {
        ...CORS_HEADERS,
        "Content-Type": "application/json; charset=utf-8",
      });
      res.end(
        JSON.stringify({
          error: err instanceof Error ? err.message : "Proxy error",
        })
      );
    }
  };
}

function cloudflareApiDevPlugin() {
  return {
    name: "cloudflare-api-dev-plugin",
    configureServer(server) {
      server.middlewares.use(createApiMiddleware());
    },
    configurePreviewServer(server) {
      server.middlewares.use(createApiMiddleware());
    },
  };
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    cloudflareApiDevPlugin(),
    {
      name: "copy-unbundled-src-assets",
      apply: "build",
      closeBundle(error) {
        if (error) return;
        const distDir = path.resolve(process.cwd(), "dist");
        const srcAssets = path.resolve(process.cwd(), "src/assets");
        const distAssets = path.resolve(distDir, "src/assets");
        if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
          fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
        }
      },
    },
  ],
  resolve: {
    alias: {
      "@": path.resolve(process.cwd(), "."),
    },
  },
  server: {
    host: "0.0.0.0",
    port: 3000,
    allowedHosts: true,
    hmr: process.env.DISABLE_HMR !== "true",
    watch: process.env.DISABLE_HMR === "true" ? null : {},
  },
  preview: {
    host: "0.0.0.0",
    port: 3000,
    allowedHosts: true,
  },
});
