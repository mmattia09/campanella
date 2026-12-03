import { NextResponse, type NextRequest } from "next/server";

/**
 * Cheap gate: pages need a session cookie. The cookie's signature and owner
 * are verified on the server by requireUser(); this only saves a round trip.
 * Left open: sign-in, the APIs (own auth), organise links (own token), assets.
 */
export function proxy(req: NextRequest) {
  if (!req.cookies.has("campanella_session")) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  // Lets the layout know the path (to skip the setup redirect on its own pages).
  const headers = new Headers(req.headers);
  headers.set("x-pathname", req.nextUrl.pathname);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: [
    "/((?!login|api/|organizza/|_next/|manifest.webmanifest|icon|icons/|apple-icon|favicon.ico|sw.js).*)",
  ],
};
