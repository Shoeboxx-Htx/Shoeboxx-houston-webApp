import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

/**
 * Next 16 "proxy" (formerly middleware): runs before each matched request.
 * Refreshes the Supabase auth session everywhere and gates /admin.
 */
export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  // Refresh the auth session everywhere (customer + admin) except static assets
  // and the webhook; updateSession only *gates* /admin.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon.svg|api/webhooks|.*\.(?:png|jpg|jpeg|gif|webp|svg|ico)$).*)",
  ],
};
