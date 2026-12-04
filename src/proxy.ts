import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/domain";
import { verifySession } from "@/lib/jwt";
import { ROLE_INFO, ROUTE_GUARDS } from "@/lib/roles";

/**
 * Optimistic routing from the signed cookie only (no database):
 *  - signed-out visitors go to /login
 *  - "/" and /login send signed-in users to their role's home
 *  - role-only areas (/admin, /md, ...) bounce other roles to their home
 * The Data Access Layer re-checks the user and role from MongoDB on every
 * page, Server Action and Route Handler.
 */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const session = await verifySession(request.cookies.get(SESSION_COOKIE)?.value);
  const isLogin = pathname === "/login";

  if (!session) {
    if (isLogin) return NextResponse.next();
    const url = new URL("/login", request.url);
    if (pathname !== "/") url.searchParams.set("from", `${pathname}${search}`);
    return NextResponse.redirect(url);
  }

  const home = ROLE_INFO[session.role].home;
  if (isLogin || pathname === "/") return NextResponse.redirect(new URL(home, request.url));

  const guard = ROUTE_GUARDS.find((g) => pathname === g.prefix || pathname.startsWith(`${g.prefix}/`));
  if (guard && !guard.roles.includes(session.role)) return NextResponse.redirect(new URL(home, request.url));

  return NextResponse.next();
}

export const config = {
  // Skip API routes, Next.js internals and static files.
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml|woff2?)$).*)"],
};
