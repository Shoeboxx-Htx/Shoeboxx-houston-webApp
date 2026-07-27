import { createSupabasePublicClient } from "@/lib/supabase/public";
import type { ReleaseStatus } from "@/lib/types/database";

export interface PublicRelease {
  id: string;
  brand: string;
  model: string;
  colorway: string | null;
  description: string | null;
  image_url: string | null;
  release_date: string | null;
  price: number;
  sizes: string[];
  status: ReleaseStatus;
  slug: string;
}

/** Open/upcoming drops for the storefront. */
export async function getOpenReleases(): Promise<PublicRelease[]> {
  const supabase = createSupabasePublicClient();
  const { data } = await supabase
    .from("releases_public")
    .select("id, brand, model, colorway, description, image_url, release_date, price, sizes, status, slug")
    .order("release_date", { ascending: true });
  return (data ?? []) as PublicRelease[];
}

export async function getReleaseBySlug(slug: string): Promise<PublicRelease | null> {
  const supabase = createSupabasePublicClient();
  const { data } = await supabase
    .from("releases_public")
    .select("id, brand, model, colorway, description, image_url, release_date, price, sizes, status, slug")
    .eq("slug", slug)
    .maybeSingle();
  return (data as PublicRelease) ?? null;
}
