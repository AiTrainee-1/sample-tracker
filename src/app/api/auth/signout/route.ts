import { NextResponse, connection, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/constants";

/**
 * Clears a session cookie that is still signed but no longer valid
 * (e.g. the user was disabled or deleted). Normal sign-out uses the
 * `logout` Server Action instead.
 */
export async function GET(request: NextRequest) {
  await connection();
  const response = NextResponse.redirect(new URL("/login", request.url));
  response.cookies.delete(SESSION_COOKIE);
  return response;
}
