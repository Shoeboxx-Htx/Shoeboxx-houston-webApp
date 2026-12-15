import { permanentRedirect } from "next/navigation";

/** Old name. Links shared before the rename still work. */
export default function SwipePage() {
  permanentRedirect("/back-room");
}
