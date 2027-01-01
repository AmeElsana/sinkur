import { NextResponse, type NextRequest } from "next/server";

/** When local accounts are required, pages need a session cookie; the API checks the session itself. */
export function middleware(request: NextRequest) {
  if (process.env.SINKUR_AUTH_MODE !== "local") return NextResponse.next();
  if (request.cookies.get("sinkur_session")) return NextResponse.next();
  const { pathname, search } = request.nextUrl;
  const target = pathname === "/" ? "/login" : `/login?next=${encodeURIComponent(pathname + search)}`;
  // Redirect on the host the browser used (127.0.0.1, a LAN name, ...), so the cookie stays with it.
  const host = request.headers.get("x-sinkur-host") ?? request.headers.get("host") ?? request.nextUrl.host;
  return new NextResponse(null, { status: 307, headers: { Location: `${request.nextUrl.protocol}//${host}${target}` } });
}

export const config = {
  matcher: ["/((?!login|api/auth|_next/|favicon|icon|robots).*)"],
};
