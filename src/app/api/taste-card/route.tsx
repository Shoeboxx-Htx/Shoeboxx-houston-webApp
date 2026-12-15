import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";

export const runtime = "nodejs";

const clean = (v: string | null, max: number) => (v ?? "").replace(/[^\p{L}\p{N} $&,.'’–\-/]/gu, "").slice(0, max);

/**
 * "Your taste" card sized for an Instagram story (1080×1920). Carries only
 * the taste summary from the query string — no personal data.
 */
export function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  // b = up to 3 taste traits ("Suede", "Earth tones", "Travis Scott"),
  // t = their taste title ("Story collector").
  const brands = clean(sp.get("b"), 120)
    .split(",")
    .map((b) => b.trim())
    .filter(Boolean)
    .slice(0, 3);
  const vibe = clean(sp.get("t") ?? sp.get("v"), 40);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "linear-gradient(160deg, #0a0a0a 0%, #151209 60%, #2a210c 100%)",
          color: "#f5f3ef",
          padding: "120px 90px",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 44, letterSpacing: 10, color: "#c9a24b", textTransform: "uppercase" }}>My taste</div>
          <div style={{ fontSize: 30, color: "#9a9a9a", marginTop: 12 }}>so far, from the Shoeboxx Back Room</div>
        </div>

        <div style={{ display: "flex", flexDirection: "column" }}>
          {(brands.length ? brands : ["Still figuring it out"]).map((b, i) => (
            <div
              key={b}
              style={{
                fontSize: b.length > 14 ? (i === 0 ? 96 : 72) : i === 0 ? 140 : 96,
                fontWeight: 800,
                textTransform: "uppercase",
                lineHeight: 1,
                marginBottom: 24,
                color: i === 0 ? "#f5f3ef" : "#bdbdbd",
              }}
            >
              {b}
            </div>
          ))}
          {vibe && <div style={{ fontSize: 52, color: "#c9a24b", marginTop: 40 }}>{vibe}</div>}
        </div>

        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 64, fontWeight: 800, letterSpacing: 4, textTransform: "uppercase" }}>
            Shoe<span style={{ color: "#c9a24b" }}>boxx</span> Houston
          </div>
          <div style={{ fontSize: 34, color: "#9a9a9a", marginTop: 12 }}>Find yours in the Back Room · @shoeboxxhouston</div>
        </div>
      </div>
    ),
    { width: 1080, height: 1920 },
  );
}
