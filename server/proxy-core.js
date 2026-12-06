const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, POST, OPTIONS",
  "Access-Control-Allow-Headers": "*",
  "Access-Control-Expose-Headers": "*",
};

export const EMBED_FRAME_HEADERS = {
  ...CORS_HEADERS,
  "Content-Security-Policy": "frame-ancestors *",
  "Cache-Control": "no-store",
};

const AD_SCRIPT_PATTERN =
  /(aclib|runPop|runAutoTag|llvpn\.com|justestslacked|wpnxiswpuyrfn|popads|exoclick|juicyads|waust\.at|disable-devtool|cogwayskerb|histats\.com)/i;

function buildUpstreamHeaders(targetUrl, referer, extraContentType = "") {
  const u = new URL(targetUrl);
  const effectiveRef = referer || `${u.origin}/`;
  let effectiveOrigin = u.origin;
  try {
    effectiveOrigin = new URL(effectiveRef).origin;
  } catch {
    // keep u.origin
  }
  const headers = {
    "User-Agent": BROWSER_UA,
    Accept:
      "text/html,application/xhtml+xml,application/xml;q=0.9,application/vnd.apple.mpegurl,application/x-mpegURL,*/*;q=0.8",
    "Accept-Language": "es-ES,es;q=0.9,en;q=0.8,ar;q=0.7",
    Referer: effectiveRef,
    Origin: effectiveOrigin,
  };
  if (extraContentType) {
    headers["Content-Type"] = extraContentType;
  }
  return headers;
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

function buildRuntimeProxyShim(effectiveUrl, proxyOrigin, referer) {
  const safeUrl = JSON.stringify(effectiveUrl);
  const safeProxyOrigin = JSON.stringify(proxyOrigin || "");
  const safeRef = JSON.stringify(referer || effectiveUrl);

  return `<script data-bymontana-proxy="1">(function(){
var UPSTREAM_URL=${safeUrl};
var UPSTREAM_ORIGIN=(function(){try{return new URL(UPSTREAM_URL).origin}catch(e){return""}})();
var PROXY_ORIGIN=${safeProxyOrigin}||location.origin;
var UPSTREAM_REF=${safeRef};
var BYPASS_HOSTS=/(challenges\\.cloudflare\\.com|fonts\\.googleapis\\.com|fonts\\.gstatic\\.com|cdn\\.jsdelivr\\.net|unpkg\\.com)/i;

try{window.open=function(){return null};}catch(e){}

function toUpstreamAbs(raw){
  if(!raw||typeof raw!=="string")return null;
  var s=raw.trim();
  if(!s||/^(data:|blob:|javascript:|mailto:|about:|#)/i.test(s))return null;
  if(s.indexOf("/api/proxy")!==-1||s.indexOf("/api/hls")!==-1)return null;
  try{
    if(s.indexOf(location.origin)===0){
      var relPath=s.slice(location.origin.length)||"/";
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
    if(BYPASS_HOSTS.test(u.hostname))return abs;
  }catch(e){}
  var isM3u8=/\\.m3u8(\\?|$)/i.test(abs);
  var endpoint=isM3u8?"/api/hls":"/api/proxy";
  var out=PROXY_ORIGIN+endpoint+"?url="+encodeURIComponent(abs)+"&ref="+encodeURIComponent(UPSTREAM_URL||UPSTREAM_REF);
  if(isIframe&&!isM3u8)out+="&embed=1";
  return out;
}

if(window.fetch){
  var origFetch=window.fetch.bind(window);
  window.fetch=function(input,init){
    try{
      if(typeof input==="string"){
        return origFetch(wrapProxy(input,false),init);
      }
      if(input&&typeof input.url==="string"){
        var proxied=wrapProxy(input.url,false);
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
        arguments[1]=wrapProxy(url,false);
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
hookSrcProp(HTMLScriptElement,false);
hookSrcProp(HTMLIFrameElement,true);
hookSrcProp(HTMLSourceElement,false);
})();</script>`;
}

export function rewriteEmbedHtml(htmlText, effectiveUrl, proxyOrigin = "", referer = "") {
  let baseHref = "";
  let baseUrlObj;
  try {
    baseUrlObj = new URL(effectiveUrl);
    baseHref = `${baseUrlObj.origin}${baseUrlObj.pathname.replace(/[^/]*$/, "")}`;
  } catch {
    return htmlText;
  }

  let out = htmlText
    // Strip frame-blocking meta directives
    .replace(/<meta[^>]+http-equiv\s*=\s*["'](?:X-Frame-Options|Content-Security-Policy)["'][^>]*>/gi, "")
    // Strip known popup/ad/anti-devtools script tags
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, (block) => {
      if (AD_SCRIPT_PATTERN.test(block)) return "";
      return block;
    })
    // Neutralize inline top-window frame-busters so proxied embeds don't self-redirect
    .replace(/\bwindow\s*={2,3}\s*window\.top\b/gi, "false")
    .replace(/\bwindow\.top\s*!={1,2}\s*window\.self\b/gi, "false")
    .replace(/\btop\s*!={1,2}\s*self\b/gi, "false")
    .replace(/\b(?:window\.)?top\.location\s*=/gi, "void 0&&")
    .replace(/\b(?:window\.)?parent\.location\s*=/gi, "void 0&&");

  const rewriteAttrUrl = (rawVal, isIframe = false) => {
    const val = String(rawVal || "").trim();
    if (
      !val ||
      /^(data:|blob:|javascript:|mailto:|about:|#)/i.test(val) ||
      val.includes("/api/proxy") ||
      val.includes("/api/hls")
    ) {
      return val;
    }
    try {
      const abs = new URL(val, baseUrlObj).toString();
      if (/challenges\.cloudflare\.com/i.test(abs)) return abs;
      const isM3u8 = /\.m3u8(\?|$)/i.test(abs);
      const endpoint = isM3u8 ? "/api/hls" : "/api/proxy";
      const ref = encodeURIComponent(effectiveUrl || referer || baseUrlObj.origin);
      return `${proxyOrigin}${endpoint}?url=${encodeURIComponent(abs)}&ref=${ref}${
        isIframe && !isM3u8 ? "&embed=1" : ""
      }`;
    } catch {
      return val;
    }
  };

  // Rewrite <script src>, <link href>, <img src>, <source src>, <iframe src>
  out = out.replace(
    /<(script|link|img|source|video|iframe)\b([^>]*?)\s(src|href|data-src)\s*=\s*(["'])([^"']+)\4([^>]*)>/gi,
    (full, tag, pre, attr, quote, val, post) => {
      const lowerTag = tag.toLowerCase();
      const lowerAttr = attr.toLowerCase();
      if (lowerTag === "link" && lowerAttr !== "href") return full;
      if (lowerTag !== "link" && lowerAttr === "href") return full;
      const rewritten = rewriteAttrUrl(val, lowerTag === "iframe");
      return `<${tag}${pre} ${attr}=${quote}${rewritten}${quote}${post}>`;
    }
  );

  const headInject = `${buildRuntimeProxyShim(effectiveUrl, proxyOrigin, referer)}${
    /<base\b/i.test(out) ? "" : `<base href="${baseHref}">`
  }`;

  if (/<head\b[^>]*>/i.test(out)) {
    return out.replace(/<head\b([^>]*)>/i, `<head$1>${headInject}`);
  }
  return `${headInject}${out}`;
}

export async function proxyFetch(targetUrl, referer, options = {}) {
  const parsed = new URL(targetUrl);
  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new Error("Protocolo no permitido");
  }
  const method = String(options.method || "GET").toUpperCase();
  const allowedMethod = ["GET", "HEAD", "POST"].includes(method) ? method : "GET";
  const init = {
    method: allowedMethod,
    headers: buildUpstreamHeaders(parsed.toString(), referer, options.contentType || ""),
    redirect: "follow",
    signal: AbortSignal.timeout(7000),
  };
  if (allowedMethod === "POST" && options.body != null) {
    init.body = options.body;
  }
  return fetch(parsed.toString(), init);
}
