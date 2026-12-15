import "server-only";
import { ImageResponse } from "next/og";
import type { StoryContent, StoryPair } from "@/lib/stories/content";

/** Instagram story size. */
export const STORY_W = 1080;
export const STORY_H = 1920;

const GOLD = "#c9a24b";
const INK = "#f5f3ef";
const MUTED = "#9a9a9a";

function usd(n: number | null) {
  return n == null ? "" : `$${Math.round(n).toLocaleString("en-US")}`;
}

function sizeLine(p: StoryPair, max = 8) {
  if (p.sizes.length === 0) return "";
  const shown = p.sizes.slice(0, max).join(" · ");
  return p.sizes.length > max ? `${shown} +${p.sizes.length - max}` : shown;
}

function Header({ text }: { text: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", fontSize: 40, fontWeight: 800, letterSpacing: 6, textTransform: "uppercase" }}>
        <span>Shoe</span>
        <span style={{ color: GOLD }}>boxx</span>
        <span style={{ color: MUTED, marginLeft: 16 }}>Houston</span>
      </div>
      <div style={{ display: "flex", fontSize: 120, fontWeight: 900, textTransform: "uppercase", lineHeight: 1, marginTop: 28, color: INK }}>
        {text}
      </div>
    </div>
  );
}

function Footer({ c }: { c: StoryContent }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
      <div style={{ display: "flex", fontSize: 40, color: INK, fontWeight: 700 }}>Tap the link to shop</div>
      <div style={{ display: "flex", fontSize: 30, color: MUTED, marginTop: 10 }}>
        {c.shortUrl} · Pickup today in Houston
      </div>
    </div>
  );
}

function Photo({ src, w, h }: { src: string | null; w: number; h: number }) {
  return (
    <div
      style={{
        display: "flex",
        width: w,
        height: h,
        borderRadius: 28,
        background: "#f2f0ea",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} width={w} height={h} style={{ objectFit: "contain", width: w, height: h }} alt="" />
      ) : (
        <div style={{ display: "flex", fontSize: 40, color: "#777" }}>Shoeboxx</div>
      )}
    </div>
  );
}

function Single({ c, drop }: { c: StoryContent; drop: boolean }) {
  const p = c.pairs[0];
  const now = p?.unit?.price ?? p?.price ?? null;
  return (
    <div style={{ display: "flex", flexDirection: "column", width: 940, height: "100%", justifyContent: "space-between" }}>
      <Header text={c.headline || (drop ? "Price drop" : "Just in")} />
      {p && (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
          <Photo src={p.image} w={940} h={820} />
          <div style={{ display: "flex", flexDirection: "column", width: 940, marginTop: 40 }}>
            <div style={{ display: "flex", fontSize: 36, letterSpacing: 8, color: MUTED, textTransform: "uppercase" }}>{p.brand}</div>
            <div style={{ display: "flex", fontSize: 76, fontWeight: 900, textTransform: "uppercase", lineHeight: 1.05, marginTop: 8 }}>
              {p.model}
            </div>
            {p.colorway && <div style={{ display: "flex", fontSize: 40, color: "#cfcfcf", marginTop: 10 }}>“{p.colorway}”</div>}
            <div style={{ display: "flex", alignItems: "center", marginTop: 30 }}>
              {p.unit && (
                <div style={{ display: "flex", fontSize: 36, border: `3px solid ${INK}`, borderRadius: 999, padding: "8px 26px", marginRight: 18 }}>
                  Size {p.unit.size}
                </div>
              )}
              {p.unit && (
                <div
                  style={{
                    display: "flex",
                    fontSize: 36,
                    borderRadius: 999,
                    padding: "8px 26px",
                    background: p.unit.grade === "DS" ? GOLD : "#2b2b2b",
                    color: p.unit.grade === "DS" ? "#0a0a0a" : INK,
                    fontWeight: 700,
                  }}
                >
                  {p.unit.grade}
                </div>
              )}
              <div style={{ display: "flex", flexGrow: 1 }} />
              {drop && c.wasPrice != null && (
                <div style={{ display: "flex", fontSize: 54, color: MUTED, textDecoration: "line-through", marginRight: 24 }}>
                  {usd(c.wasPrice)}
                </div>
              )}
              <div style={{ display: "flex", fontSize: 96, fontWeight: 900, color: GOLD }}>{usd(now)}</div>
            </div>
            {!p.unit && p.sizes.length > 0 && (
              <div style={{ display: "flex", fontSize: 34, color: "#cfcfcf", marginTop: 24 }}>Sizes: {sizeLine(p, 12)}</div>
            )}
            {p.unit && p.sizes.length > 1 && (
              <div style={{ display: "flex", fontSize: 30, color: MUTED, marginTop: 20 }}>Also in stock: {sizeLine(p, 10)}</div>
            )}
          </div>
        </div>
      )}
      <Footer c={c} />
    </div>
  );
}

function Multi({ c }: { c: StoryContent }) {
  const pairs = c.pairs.slice(0, 6);
  const cols = pairs.length <= 2 ? 1 : 2;
  const tileW = cols === 1 ? 940 : 455;
  const tileH = pairs.length <= 2 ? 520 : pairs.length <= 4 ? 470 : 250;
  return (
    <div style={{ display: "flex", flexDirection: "column", width: 940, height: "100%", justifyContent: "space-between" }}>
      <Header text={c.headline || "New drop"} />
      <div style={{ display: "flex", flexWrap: "wrap", width: 940, justifyContent: "space-between" }}>
        {pairs.map((p) => (
          <div key={p.productId} style={{ display: "flex", flexDirection: "column", width: tileW, marginBottom: pairs.length > 4 ? 22 : 34 }}>
            <Photo src={p.image} w={tileW} h={tileH} />
            <div style={{ display: "flex", fontSize: 26, letterSpacing: 5, color: MUTED, textTransform: "uppercase", marginTop: 14 }}>
              {p.brand}
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginTop: 4 }}>
              <div style={{ display: "flex", fontSize: 36, fontWeight: 800, textTransform: "uppercase", maxWidth: tileW - 160, overflow: "hidden" }}>
                {p.model.length > 26 ? `${p.model.slice(0, 25)}…` : p.model}
              </div>
              <div style={{ display: "flex", fontSize: 40, fontWeight: 900, color: GOLD }}>{usd(p.price)}</div>
            </div>
            {p.sizes.length > 0 && (
              <div style={{ display: "flex", fontSize: 24, color: "#cfcfcf", marginTop: 4 }}>Sizes {sizeLine(p, 6)}</div>
            )}
          </div>
        ))}
      </div>
      <Footer c={c} />
    </div>
  );
}

/** Render a story post as a 1080x1920 PNG. */
export function renderStory(c: StoryContent, opts: { download?: boolean } = {}) {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          alignItems: "center",
          background: "linear-gradient(170deg, #0a0a0a 0%, #121212 55%, #241c0a 100%)",
          color: INK,
          padding: "90px 70px 80px",
          fontFamily: "sans-serif",
        }}
      >
        {c.template === "multi" ? <Multi c={c} /> : <Single c={c} drop={c.template === "price_drop"} />}
      </div>
    ),
    {
      width: STORY_W,
      height: STORY_H,
      headers: {
        "cache-control": "private, no-store",
        ...(opts.download ? { "content-disposition": `attachment; filename="shoeboxx-story-${c.code}.png"` } : {}),
      },
    },
  );
}
