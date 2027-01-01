import test from "node:test";
import assert from "node:assert/strict";
import {
  extractEmbedSourcesFromHtml,
  findMatchingEventLinks,
  scoreStrictEventMatch,
} from "../providers/_extractor.js";
import { decodeStreamxPlaybackUrl, isWrongBeinChannelUrl } from "./tvChannels.js";
import { rewriteEmbedHtml } from "../../server/proxy-core.js";

test("scoreStrictEventMatch matches Arabic and hyphenated transliterations", () => {
  const saudiMatch = {
    local: "Al Kholood",
    visitante: "Al Hazem",
    deporte: "Futbol",
  };
  assert.ok(scoreStrictEventMatch("Al-Kholood vs Al-Hazem", saudiMatch) > 0);
  assert.ok(scoreStrictEventMatch("بث مباشر مباراة الخلود و الحزم", saudiMatch) > 0);
  assert.equal(scoreStrictEventMatch("Real Madrid vs Barcelona", saudiMatch), 0);
  assert.equal(scoreStrictEventMatch("Al Kholood vs Al Hazem NBA Basketball", saudiMatch), 0);
});

test("decodeStreamxPlaybackUrl decodes var cdnpeerPayload JSON and legacy playbackURL", () => {
  const k1 = 10;
  const k2 = 20;
  const k = k1 + k2;
  const encodePayload = (str: string) =>
    JSON.stringify(
      Array.from(str).map((ch: string, idx: number) => [
        idx + 1,
        Buffer.from(String(ch.charCodeAt(0) + k)).toString("base64"),
      ])
    );

  const jsonUrl = "https://khala.futvivosk.com/global/mlaliga/mono.m3u8?ip=1.2.3.4&token=abc";
  const cdnpeerHtml = `
    <script>
      var cdnpeerPayload = ${encodePayload(JSON.stringify({ src: jsonUrl, fallback: "" }))};
      function fa(){ return ${k1}; }
      function fb(){ return ${k2}; }
      var k = fa() + fb();
    </script>
  `;
  assert.equal(decodeStreamxPlaybackUrl(cdnpeerHtml), jsonUrl);

  const legacyUrl = "https://cdn.example.com/global/daznlaliga/mono.m3u8?token=xyz";
  const legacyHtml = `
    <script>
      var playbackURL = ${encodePayload(legacyUrl)};
      function f1(){ return ${k1}; }
      function f2(){ return ${k2}; }
      var k = f1() + f2();
    </script>
  `;
  assert.equal(decodeStreamxPlaybackUrl(legacyHtml), legacyUrl);
});

test("isWrongBeinChannelUrl rejects mismatched beIN channel numbers", () => {
  const bein8 = { id: "tv-bein-hd8-ar" };
  assert.equal(isWrongBeinChannelUrl("https://27day.publicvm.com/splayer/Live1.php", bein8), true);
  assert.equal(isWrongBeinChannelUrl("https://31bac.publicvm.com/hls/1/index.m3u8", bein8), true);
  assert.equal(isWrongBeinChannelUrl("https://27day.publicvm.com/splayer/Live8.php", bein8), false);
  assert.equal(isWrongBeinChannelUrl("https://31bac.publicvm.com/hls/8/index.m3u8", bein8), false);

  const bein1 = { id: "tv-bein-hd1-ar" };
  assert.equal(isWrongBeinChannelUrl("https://cp11.adabmedia.com/hls2/bein1.m3u8", bein1), false);
  assert.equal(isWrongBeinChannelUrl("https://27day.publicvm.com/splayer/Live1.php", bein1), false);
  assert.equal(isWrongBeinChannelUrl("https://27day.publicvm.com/splayer/Live2.php", bein1), true);
});

test("findMatchingEventLinks decodes UTF-8 percent-encoded Arabic URL slugs", () => {
  const slug = encodeURIComponent("الخلود-ضد-الحزم");
  const html = `
    <a href="/matches/${slug}">Link</a>
    <a href="/matches/other-game">Other</a>
  `;
  const links = findMatchingEventLinks(html, "https://yallakhaleej.online/", {
    local: "Al Kholood",
    visitante: "Al Hazem",
    deporte: "Futbol",
  });
  assert.equal(links.length, 1);
  assert.ok(links[0].startsWith("https://yallakhaleej.online/matches/"));
});

test("extractEmbedSourcesFromHtml extracts iframe tags, JS .src, and JSON iframe entries while filtering spam", () => {
  const html = `
    <iframe id="streamIframe" src="https://trengdft.st/embed/abc"></iframe>
    <iframe src="https://mksport.ink/go.php"></iframe>
    <script>
      var f = document.createElement('iframe');
      f.src = "https://streamer.st/ch1";
      var cfg = {"url":"https://auraplay.cfd/embed/99","type":"iframe"};
    </script>
  `;
  const meta = { id: "test-prov", nombre: "Test", origen: "https://example.com", idiomaDefault: "ES" };
  const sources = extractEmbedSourcesFromHtml(html, "https://example.com/live", meta);
  const rawUrls = sources.map((s) => s.rawUrl);
  assert.ok(rawUrls.includes("https://trengdft.st/embed/abc"));
  assert.ok(rawUrls.includes("https://streamer.st/ch1"));
  assert.ok(rawUrls.includes("https://auraplay.cfd/embed/99"));
  assert.equal(rawUrls.some((u) => u.includes("mksport.ink")), false);
});

test("rewriteEmbedHtml drops ad iframes without about:blank and neutralizes framebusters", () => {
  const html = `<!doctype html><html><head>
    <meta http-equiv="X-Frame-Options" content="DENY">
    <script src="https://acscdn.com/script/aclib.js"></script>
    <script>if (window.top !== window.self) { window.top.location = "https://evil.example"; }</script>
    <script>window.playerInit = function () { return "ok"; };</script>
  </head><body>
    <iframe src="https://popads.net/banner.html"></iframe>
    <iframe src="https://player.example.com/embed/1"></iframe>
  </body></html>`;

  const rewritten = rewriteEmbedHtml(html, "https://yalla-shoot.trade/match/1", "");
  assert.equal(/X-Frame-Options/i.test(rewritten), false);
  assert.equal(/popads\.net/i.test(rewritten), false);
  assert.equal(/<iframe[^>]+about:blank/i.test(rewritten), false);
  assert.equal(/window\.top\s*!==\s*window\.self/.test(rewritten), false);
  assert.equal(/window\.playerInit/.test(rewritten), true);
  assert.equal(rewritten.includes("/api/proxy?url=https%3A%2F%2Fplayer.example.com%2Fembed%2F1"), true);
});
