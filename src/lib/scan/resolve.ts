import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { classifyScan } from "@/lib/scan/gtin";

export type ScanResolution =
  | { kind: "unit"; unitId: string; productId: string }
  | { kind: "gtin"; productId: string; size: string | null; gtin: string }
  | { kind: "pickup"; orderId: string }
  | { kind: "unknown_gtin"; gtin: string }
  | { kind: "not_found"; code: string; reason?: string };

/**
 * Turn anything a scanner produces into a record, for staff (RLS applies, so
 * call it from a staff-only action):
 *   - our unit QR ({site}/u/{unitId}), a unit id, or a label code (SBX-XXXXXX)
 *   - a box barcode: UPC-A / EAN-13 / GTIN-14 -> product (+ size) via product_gtins
 *   - a pickup QR ({site}/pickup/{token}) -> order
 * EPC hex from an RFID reader is not decoded here — decode it (epc-tds) and
 * pass the GTIN, or look the EPC up in rfid_tags.
 */
export async function resolveScanCode(raw: string): Promise<ScanResolution> {
  const code = raw.trim().slice(0, 300);
  const c = classifyScan(code);
  const supabase = await createSupabaseServerClient();

  switch (c.kind) {
    case "unit_url":
    case "unit_id": {
      if (!/^[0-9a-f-]{36}$/i.test(c.value)) break;
      const { data } = await supabase.from("units").select("id, product_id").eq("id", c.value).maybeSingle();
      if (data) return { kind: "unit", unitId: data.id, productId: data.product_id };
      break;
    }
    case "label_code": {
      const { data } = await supabase.from("units").select("id, product_id").eq("label_code", c.value).maybeSingle();
      if (data) return { kind: "unit", unitId: data.id, productId: data.product_id };
      break;
    }
    case "gtin": {
      const { data } = await supabase.from("product_gtins").select("product_id, size").eq("gtin", c.value).maybeSingle();
      if (data) return { kind: "gtin", productId: data.product_id, size: data.size, gtin: c.value };
      return { kind: "unknown_gtin", gtin: c.value };
    }
    case "pickup": {
      const { data } = await supabase.from("orders").select("id").eq("pickup_token", c.value).maybeSingle();
      if (data) return { kind: "pickup", orderId: data.id };
      break;
    }
    case "epc":
      return { kind: "not_found", code, reason: "That's an RFID tag (EPC). Use the RFID reader screen." };
    default:
      break;
  }
  return { kind: "not_found", code };
}
