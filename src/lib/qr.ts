import "server-only";
import QRCode from "qrcode";

/** An inline SVG QR code (crisp at any print size). */
export async function qrSvg(text: string, opts: { margin?: number } = {}): Promise<string> {
  return QRCode.toString(text, {
    type: "svg",
    errorCorrectionLevel: "M",
    margin: opts.margin ?? 1,
    color: { dark: "#000000", light: "#ffffff" },
  });
}

/** A PNG QR code (for emails, which don't render inline SVG reliably). */
export async function qrPng(text: string, width = 360): Promise<Buffer> {
  return QRCode.toBuffer(text, { type: "png", errorCorrectionLevel: "M", margin: 2, width });
}

/** QR as a data: URL (PNG) for <img> in client components. */
export async function qrDataUrl(text: string, width = 480): Promise<string> {
  return QRCode.toDataURL(text, { errorCorrectionLevel: "M", margin: 2, width });
}
