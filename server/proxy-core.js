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
  /(ZpQw9XkLmN8c3vR3|x4G9Tq2Kw6R7v1Dy3P0B5N8Lc9M2zF|aclib|acscdn\.com|czernik\.org|marksdespitelinear\.com|profitableratecpmnetwork\.com|livenswhacked\.com|vbcojhroxkoaf\.online|waterera\.net|embed\.tawk\.to|puJsDomain|openWindowIFrame|openWindowA|runPop|runAutoTag|llvpn\.com|justestslacked|wpnxiswpuyrfn|popads|popcash|exoclick|juicyads|propellerads|adsterra|hilltopads|clickadu|monetag|realsrv\.com|magsrv\.com|onclickalgo\.com|popunder\.net|tsyndicate\.com|trafficjunky\.net|trafficstars\.com|ero-advertising|popmyads|bidgear|adnxs\.com|wyylde|top-vpn|capitalhospitals\.org|imasdk\.googleapis\.com|pubads\.g\.doubleclick|betteradsystem|a-ads\.com|coinzilla|bitmedia|admaven|adcash|clickaine|galaksion|richads|adspyglass|vdo\.ai|waust\.at|disable-devtool|cogwayskerb|histats\.com|doubleclick\.net|googlesyndication\.com|googleadservices\.com|taboola\.com|outbrain\.com|mksport\.ink|roamersitemise\.com|daffytrainel\.com|geryonlorimer\.click)/i;

const AD_INLINE_PATTERN =
  /(ZpQw9XkLmN8c3vR3|x4G9Tq2Kw6R7v1Dy3P0B5N8Lc9M2zF|aclib|acscdn\.com|czernik\.org|marksdespitelinear\.com|profitableratecpmnetwork\.com|livenswhacked\.com|vbcojhroxkoaf\.online|waterera\.net|embed\.tawk\.to|puJsDomain|openWindowIFrame|openWindowA|runPop|runAutoTag|llvpn\.com|justestslacked|wpnxiswpuyrfn|popads|popcash|exoclick|juicyads|propellerads|adsterra|hilltopads|clickadu|monetag|realsrv\.com|magsrv\.com|onclickalgo\.com|popunder\.net|tsyndicate\.com|trafficjunky\.net|trafficstars\.com|ero-advertising|popmyads|bidgear|adnxs\.com|wyylde|top-vpn|capitalhospitals\.org|imasdk\.googleapis\.com|pubads\.g\.doubleclick|betteradsystem|a-ads\.com|coinzilla|bitmedia|admaven|adcash|clickaine|galaksion|richads|adspyglass|vdo\.ai|waust\.at|cogwayskerb|histats\.com|doubleclick\.net|googlesyndication\.com|googleadservices\.com|taboola\.com|outbrain\.com|mksport\.ink|roamersitemise\.com|daffytrainel\.com|geryonlorimer\.click)/i;

function buildUpstreamHeaders(targetUrl, referer, extraContentType = "", method = "GET") {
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
  };
  if (method === "POST") {
    headers.Origin = effectiveOrigin;
  }
  if (extraContentType) {
    headers["Content-Type"] = extraContentType;
  }
  return headers;
}

export function rewriteM3u8Manifest(manifestText, baseUrl, referer, requestOrigin = "") {
  const base = new URL(baseUrl);
  const refParam = referer ? `&ref=${encodeURIComponent(referer)}` : "";

  const toAbsoluteHlsOrProxy = (rawUri, forceHls = false) => {
    const u = new URL(rawUri.trim(), base);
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
    const resolved = u.toString();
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
var PROXY_ORIGIN=${safeProxyOrigin}||(typeof window!=="undefined"?window.location.origin:"");
var UPSTREAM_REF=${safeRef};
var BYPASS_HOSTS=/(?:challenges\\.cloudflare\\.com|fonts\\.googleapis\\.com|fonts\\.gstatic\\.com|cdn\\.jsdelivr\\.net|unpkg\\.com|cdnjs\\.cloudflare\\.com)/i;
var PLAYLIST_RE=/\\.m3u8(?:$|\\?|#)/i;
var AD_URL_RE=/(?:aclib|acscdn\\.com|czernik\\.org|marksdespitelinear\\.com|profitableratecpmnetwork\\.com|livenswhacked\\.com|vbcojhroxkoaf\\.online|waterera\\.net|embed\\.tawk\\.to|runpop|popads|popcash|exoclick|juicyads|propellerads|adsterra|hilltopads|clickadu|monetag|realsrv\\.com|magsrv\\.com|onclickalgo\\.com|popunder\\.net|tsyndicate\\.com|trafficjunky\\.net|trafficstars\\.com|ero-advertising|popmyads|bidgear|adnxs\\.com|wyylde|top-vpn|capitalhospitals\\.org|imasdk\\.googleapis\\.com|pubads\\.g\\.doubleclick|betteradsystem|a-ads\\.com|coinzilla|bitmedia|admaven|adcash|clickaine|galaksion|richads|adspyglass|vdo\\.ai|llvpn\\.com|justestslacked|wpnxiswpuyrfn|cogwayskerb|histats\\.com|waust\\.at|disable-devtool|doubleclick\\.net|googlesyndication\\.com|googleadservices\\.com|taboola\\.com|outbrain\\.com|mksport\\.ink|roamersitemise\\.com|daffytrainel\\.com|geryonlorimer\\.click)/i;
var POP_FN_RE=/(?:ZpQw9XkLmN8c3vR3|x4G9Tq2Kw6R7v1Dy3P0B5N8Lc9M2zF|window\\.open|_blank|popunder|runPop|aclib|popads|exoclick|puJsDomain|openWindowIFrame|openWindowA|top\\.location|parent\\.location|clickCount|click_count|popCount|adCount|openTab|newTab|waterera|tawk\\.to)/i;
var discoveredHls={};
function notifyHlsDiscovered(absUrl){
  try{
    if(!absUrl||typeof absUrl!=="string")return;
    if(!/^https?:\\/\\//i.test(absUrl)||!PLAYLIST_RE.test(absUrl)||AD_URL_RE.test(absUrl))return;
    if(discoveredHls[absUrl])return;
    discoveredHls[absUrl]=true;
    if(window.parent&&window.parent!==window){
      var tgtOrigin=PROXY_ORIGIN||(typeof window!=="undefined"?window.location.origin:"");
      if(tgtOrigin){
        window.parent.postMessage({type:"bm:hls-discovered",streamUrl:absUrl,referer:UPSTREAM_URL||UPSTREAM_REF},tgtOrigin);
      }
    }
  }catch(e){}
}

try{
  if(typeof window.DisableDevtool==="undefined"){window.DisableDevtool=function(){};window.DisableDevtool.isSuspend=false;}
}catch(e){}
try{
  Object.defineProperty(window,"frameElement",{get:function(){return null;},configurable:true});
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

var origAdd=EventTarget.prototype.addEventListener;
var origRemove=EventTarget.prototype.removeEventListener;
var wrappedMap=typeof WeakMap!=="undefined"?new WeakMap():null;
var GUARD_EV_RE=/^(?:click|mousedown|mouseup|pointerdown|pointerup|touchstart|auxclick)$/i;
function isRootEventTarget(t){return t===document||t===window||t===document.documentElement||t===document.body;}
function shouldBlockListener(target,type,listener){
  if(!isRootEventTarget(target)||typeof type!=="string"||!GUARD_EV_RE.test(type)||!listener)return false;
  try{
    var src=typeof listener==="function"?Function.prototype.toString.call(listener):"";
    if(src&&src.length<6144&&POP_FN_RE.test(src))return true;
  }catch(e){}
  return false;
}
EventTarget.prototype.addEventListener=function(type,listener,options){
  if(shouldBlockListener(this,type,listener))return undefined;
  if(isRootEventTarget(this)&&typeof type==="string"&&GUARD_EV_RE.test(type)&&typeof listener==="function"&&wrappedMap){
    var wrapped=wrappedMap.get(listener);
    if(!wrapped){
      wrapped=function(ev){
        var node=ev&&ev.target;
        while(node&&node!==document&&node.nodeType===1){
          if(node.tagName==="A"&&AD_URL_RE.test(node.getAttribute("href")||"")){
            ev.preventDefault();ev.stopImmediatePropagation();return;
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
    var w=wrappedMap.get(listener);
    if(w)return origRemove.call(this,type,w,options);
  }
  return origRemove.call(this,type,listener,options);
};

function toUpstreamAbs(raw){
  if(!raw||typeof raw!=="string")return null;
  var s=raw.trim();
  if(!s||/^(data:|blob:|javascript:|mailto:|about:|#)/i.test(s))return null;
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
    if(BYPASS_HOSTS.test(u.hostname))return abs;
    if(AD_URL_RE.test(abs))return "about:blank";
  }catch(e){}
  var isM3u8=PLAYLIST_RE.test(abs);
  if(isM3u8)notifyHlsDiscovered(abs);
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
  if(navigator&&typeof navigator.sendBeacon==="function"){
    var origBeacon=navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon=function(url,data){
      if(typeof url==="string"&&AD_URL_RE.test(url))return true;
      return origBeacon(url,data);
    };
  }
}catch(e){}
try{window.alert=function(){};window.confirm=function(){return false;};window.prompt=function(){return null;};}catch(e){}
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
    if(st.position!=="fixed"&&st.position!=="absolute")return false;
    var vw=window.innerWidth||1280,vh=window.innerHeight||720;
    var r=el.getBoundingClientRect();
    if(r.width*r.height<vw*vh*0.25)return false;
    var z=parseInt(st.zIndex,10)||0;
    var op=parseFloat(st.opacity),bg=st.backgroundColor||"";
    return (op<=0.08||bg==="transparent"||bg==="rgba(0, 0, 0, 0)")&&z>=1&&!(el.querySelector&&el.querySelector("video,iframe"));
  }catch(e){return false;}
}
function isFloatingImageBanner(el,st){
  try{
    if(st.position!=="fixed"&&st.position!=="absolute")return false;
    if(isProtectedPlayerEl(el))return false;
    if(el.tagName==="IMG"||Boolean(el.querySelector&&el.querySelector("img"))){
      var r=el.getBoundingClientRect();
      return r.width>=40&&r.height>=40;
    }
    return false;
  }catch(e){return false;}
}
function findVideoAtPoint(x,y){
  try{
    if(document.elementsFromPoint&&typeof x==="number"&&typeof y==="number"){
      var stack=document.elementsFromPoint(x,y);
      for(var i=0;i<stack.length;i++){if(stack[i]&&stack[i].tagName==="VIDEO")return stack[i];}
    }
    return document.querySelector("video");
  }catch(e){return null;}
}
if(origAdd){
  var captureFirstClick=function(ev){
    try{
      var node=ev&&ev.target,removedLayer=false;
      while(node&&node!==document&&node.nodeType===1){
        if(node.tagName==="A"){
          var href=node.getAttribute("href")||"",tgt=(node.getAttribute("target")||"").toLowerCase();
          if(AD_URL_RE.test(href)||/^javascript:/i.test(href)){
            ev.preventDefault();ev.stopImmediatePropagation();
            if(!isProtectedPlayerEl(node))node.remove();
            removedLayer=true;break;
          }
          if(tgt==="_blank"||tgt==="_new"||tgt==="_top"||tgt==="_parent")node.removeAttribute("target");
        }
        if(!isProtectedPlayerEl(node)){
          var st=window.getComputedStyle?window.getComputedStyle(node):null;
          var txt=(node.textContent||"").trim().slice(0,120);
          var isAdClose=(txt==="×"||txt==="X"||FAKE_AD_TEXT_RE.test(txt))&&node.parentElement&&!isProtectedPlayerEl(node.parentElement)&&(isFloatingImageBanner(node.parentElement,window.getComputedStyle(node.parentElement))||FAKE_AD_TEXT_RE.test(txt));
          if(isAdClose){
            ev.preventDefault();ev.stopImmediatePropagation();(node.parentElement||node).remove();removedLayer=true;break;
          }
          if(st&&(isTransparentClickCover(node,st)||isFloatingImageBanner(node,st))){
            ev.preventDefault();ev.stopImmediatePropagation();node.remove();removedLayer=true;break;
          }
        }
        node=node.parentElement;
      }
      if(removedLayer&&ev.type==="click"){
        var vid=findVideoAtPoint(ev.clientX,ev.clientY);
        if(vid){try{vid.muted=false;if(vid.paused)vid.play().catch(function(){});}catch(e){}}
      }
    }catch(e){}
  };
  ["pointerdown","mousedown","touchstart","click","auxclick"].forEach(function(evtName){
    origAdd.call(window,evtName,captureFirstClick,true);
  });
}
function sweepOverlays(){
  try{
    var vw=window.innerWidth||1280,vh=window.innerHeight||720,minArea=vw*vh*0.25;
    var nodes=document.querySelectorAll('a,div,section,aside,button,img');
    for(var i=0;i<nodes.length&&i<450;i++){
      var el=nodes[i];
      if(!el||!el.parentNode||isProtectedPlayerEl(el))continue;
      var st=window.getComputedStyle?window.getComputedStyle(el):null;
      if(!st)continue;
      var text=(el.textContent||"").trim().slice(0,220);
      if(el.tagName==="BUTTON"&&FAKE_AD_TEXT_RE.test(text)){el.remove();continue;}
      if(isFloatingImageBanner(el,st)){el.remove();continue;}
      if(st.position!=="fixed"&&st.position!=="absolute")continue;
      var z=parseInt(st.zIndex,10)||0,r=el.getBoundingClientRect(),area=r.width*r.height;
      var href=(el.tagName==="A"?(el.getAttribute("href")||""):"");
      if((href&&AD_URL_RE.test(href))||(FAKE_AD_TEXT_RE.test(text)&&(area>=minArea||z>=5))||isTransparentClickCover(el,st)||(area>=minArea&&z>=50&&!text&&el.tagName==="A")){
        el.remove();
      }
    }
  }catch(e){}
}
var sweepTimer=null;
function scheduleSweep(){if(sweepTimer)return;sweepTimer=setTimeout(function(){sweepTimer=null;sweepOverlays();},200);}
if(document.readyState==="loading"){origAdd.call(document,"DOMContentLoaded",scheduleSweep,{once:true});}else{scheduleSweep();}
try{if(typeof MutationObserver!=="undefined"){new MutationObserver(scheduleSweep).observe(document.documentElement,{childList:true,subtree:true});}}catch(e){}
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
    .replace(/<meta[^>]+http-equiv\s*=\s*["'](?:X-Frame-Options|Content-Security-Policy|Content-Security-Policy-Report-Only|refresh)["'][^>]*>/gi, "")
    // Strip known popup/ad script tags while keeping inline player scripts intact
    .replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (block, attrs, body) => {
      if (/\bsrc\s*=/i.test(attrs) && AD_SCRIPT_PATTERN.test(attrs)) return "";
      if (AD_INLINE_PATTERN.test(body)) return "";
      return block;
    })
    // Strip target="_blank" on anchors/forms
    .replace(/(<(?:a|form)\b[^>]*?)\s+target\s*=\s*(["'])(?:_blank|_new|_top|_parent)\2/gi, "$1")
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
      if (AD_SCRIPT_PATTERN.test(abs)) return "about:blank";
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
      if (lowerTag === "iframe" && (!rewritten || rewritten === "about:blank")) {
        return "";
      }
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
    headers: buildUpstreamHeaders(
      parsed.toString(),
      referer,
      options.contentType || "",
      allowedMethod
    ),
    redirect: "follow",
    signal: AbortSignal.timeout(7000),
  };
  if (allowedMethod === "POST" && options.body != null) {
    init.body = options.body;
  }
  return fetch(parsed.toString(), init);
}
