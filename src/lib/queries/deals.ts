import { createSupabasePublicClient } from "@/lib/supabase/public";

export interface PublicDeal {
  id: string;
  title: string;
  brand: string | null;
  size: string | null;
  price: number;
  original_price: number | null;
  image_url: string | null;
  note: string | null;
  sold: boolean;
  created_at: string;
}

/** Active deals for the storefront deals board (newest first). */
export async function getActiveDeals(): Promise<PublicDeal[]> {
  const supabase = createSupabasePublicClient();
  const { data } = await supabase
    .from("deals_public")
    .select("id, title, brand, size, price, original_price, image_url, note, sold, created_at")
    .order("created_at", { ascending: false });
  return (data ?? []) as PublicDeal[];
}
