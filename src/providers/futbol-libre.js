import { resolverFuente, unwrapUrlToHls } from "./_extractor.js";

const TVF90_CHANNELS = [
  { slug: "dsports", canal: "DSports HD" },
  { slug: "espndeportes", canal: "ESPN Deportes HD" },
  { slug: "beinsportes", canal: "beIN Sports Ñ HD" },
  { slug: "espn", canal: "ESPN 1 HD" },
  { slug: "espn2", canal: "ESPN 2 HD" },
  { slug: "espn3", canal: "ESPN 3 HD" },
  { slug: "espn4", canal: "ESPN 4 HD" },
  { slug: "foxsports", canal: "Fox Sports HD" },
  { slug: "tycsports", canal: "TyC Sports HD" },
  { slug: "tudn", canal: "TUDN HD" },
  { slug: "universo", canal: "Universo HD" },
];

const provider = {
  id: "futbol-libre",
  nombre: "Fútbol Libre HD (ES)",
  deportes: ["Futbol", "Motor", "Baloncesto", "Tenis", "MMA", "NFL"],
  origen: "https://futbollibrehoy.org",
  idiomaDefault: "ES",
  buildSearchHurl() {
    return "https://futbollibrehoy.org/";
  },
  async buscar(evento) {
    const dep = evento?.deporte || "Futbol";
    const liga = (evento?.liga || "").toLowerCase();

    let preferredSlugs = ["dsports", "espndeportes", "espn", "espn2", "beinsportes"];
    if (/laliga|champions|europa/.test(liga)) {
      preferredSlugs = ["dsports", "espndeportes", "beinsportes", "espn", "espn2"];
    } else if (/premier|bundesliga|serie a|ligue 1/.test(liga)) {
      preferredSlugs = ["espn", "espn2", "espn3", "foxsports", "universo"];
    } else if (/botola|caf|libertadores|liga/.test(liga)) {
      preferredSlugs = ["beinsportes", "dsports", "tycsports", "espn", "tudn"];
    } else if (dep === "Motor" || dep === "MMA") {
      preferredSlugs = ["espn2", "espn3", "foxsports", "espndeportes", "dsports"];
    } else if (dep === "Baloncesto" || dep === "NFL") {
      preferredSlugs = ["espn", "espn2", "espn4", "foxsports", "tudn"];
    }

    const picked = TVF90_CHANNELS.filter((c) => preferredSlugs.includes(c.slug));
    const [pageSources, ...tvfResults] = await Promise.allSettled([
      resolverFuente(evento, this, [
        this.origen,
        "https://futbollibrehoy.org/en-vivo/directv-sports",
        "https://futbollibrehoy.org/en-vivo/espn-1",
      ]),
      ...picked.map((ch) =>
        unwrapUrlToHls(
          `https://tvf90.com/5.php?stream=${ch.slug}`,
          "https://tvf90.com/hd.php",
          this,
          ch.canal,
          "1080p"
        )
      ),
    ]);

    const out = [];
    const seen = new Set();
    for (const res of [pageSources, ...tvfResults]) {
      if (res.status !== "fulfilled" || !Array.isArray(res.value)) continue;
      for (const s of res.value) {
        if (!seen.has(s.rawUrl)) {
          seen.add(s.rawUrl);
          out.push({ ...s, idioma: "ES" });
        }
      }
    }
    return out.slice(0, 10);
  },
};

export default provider;
