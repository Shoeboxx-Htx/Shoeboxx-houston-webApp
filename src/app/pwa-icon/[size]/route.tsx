import { ImageResponse } from "next/og";

export const runtime = "nodejs";

const SIZES = new Set([96, 180, 192, 512]);

/** App icon for the installable admin (and notification badges). */
export async function GET(_req: Request, { params }: { params: Promise<{ size: string }> }) {
  const { size: raw } = await params;
  const size = Number(raw);
  if (!SIZES.has(size)) return new Response("Not found", { status: 404 });
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#0a0a0a",
          color: "#c9a24b",
          fontSize: size * 0.34,
          fontWeight: 800,
          letterSpacing: -size * 0.01,
        }}
      >
        SBX
      </div>
    ),
    { width: size, height: size, headers: { "Cache-Control": "public, max-age=86400" } },
  );
}
