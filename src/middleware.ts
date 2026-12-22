import { type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

export async function middleware(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    /*
     * Match application page routes only; exclude static assets, images,
     * manifest, backgrounds, icons, and /api/* (which enforce auth/RLS directly).
     */
    "/((?!_next/static|_next/image|favicon.ico|manifest\\.webmanifest|icons/|backgrounds/|api/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff|woff2)$).*)",
  ],
};
