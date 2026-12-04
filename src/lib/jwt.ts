// JWT helpers. No `server-only` import: proxy.ts uses them too.
import { SignJWT, jwtVerify } from "jose";
import { isRole, type Role } from "@/lib/roles";

export type SessionPayload = { userId: string; role: Role };

const SESSION_DAYS = 7;
export const SESSION_MAX_AGE_SECONDS = SESSION_DAYS * 24 * 60 * 60;

function getKey(): Uint8Array {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET is missing or shorter than 32 characters. Set it in .env.local / Vercel.");
  }
  return new TextEncoder().encode(secret);
}

export async function signSession(payload: SessionPayload): Promise<string> {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DAYS}d`)
    .sign(getKey());
}

export async function verifySession(token: string | undefined): Promise<SessionPayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getKey(), { algorithms: ["HS256"] });
    if (typeof payload.userId !== "string" || !isRole(payload.role)) return null;
    return { userId: payload.userId, role: payload.role };
  } catch {
    return null; // expired, tampered or signed with an old secret
  }
}
