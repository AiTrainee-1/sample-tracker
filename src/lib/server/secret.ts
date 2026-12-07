import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/** AES-256-GCM for secrets kept in MongoDB (the Gmail App Password). Key: MAIL_SECRET, else SESSION_SECRET. */
function key(): Buffer {
  const source = process.env.MAIL_SECRET || process.env.SESSION_SECRET;
  if (!source || source.length < 16) throw new Error("Set MAIL_SECRET (or SESSION_SECRET) to store the Gmail App Password.");
  return createHash("sha256").update(source).digest();
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), data.toString("base64url")].join(".");
}

/** Returns null when the value cannot be decrypted (e.g. the secret was rotated). */
export function decryptSecret(value: string | undefined | null): string | null {
  if (!value) return null;
  try {
    const [v, iv, tag, data] = value.split(".");
    if (v !== "v1" || !iv || !tag || !data) return null;
    const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
