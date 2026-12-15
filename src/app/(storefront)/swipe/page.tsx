import { permanentRedirect } from "next/navigation";
import { DISCOVER } from "@/lib/discover";

/** Old name. Links shared before the rename still work. */
export default function SwipePage() {
  permanentRedirect(DISCOVER.href);
}
