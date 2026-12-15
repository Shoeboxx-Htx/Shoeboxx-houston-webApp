import { permanentRedirect } from "next/navigation";
import { DISCOVER } from "@/lib/discover";

/** Old name for Discover; keep links shared on Instagram working. */
export default function BackRoomRedirect() {
  permanentRedirect(DISCOVER.href);
}
