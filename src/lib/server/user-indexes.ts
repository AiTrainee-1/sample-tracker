import "server-only";
import { User } from "@/lib/models/user";

/**
 * Optional contact fields. Most accounts leave them blank, and MongoDB indexes a missing field as
 * `null`, so a plain unique index on one of them allows only ONE account without it.
 */
const OPTIONAL_FIELDS = new Set(["email", "phone"]);

/**
 * Production's `users` collection carried a unique, non-sparse `email_1` index that this app never
 * defines (it predates the current code). With it, every account created without an email after the
 * first one failed with `E11000 duplicate key ... email_1 dup key: { email: null }`: Add user, and
 * loading the demo data, both broke.
 *
 * Runs before users are written (rare: add / edit user, admin sign-in, demo data; one index listing
 * each time) and drops only such an index: unique, on a single optional field, neither sparse nor
 * partial. `username` stays unique and no data is changed. Never throws: a failed check is logged and
 * the write goes ahead (a duplicate-key error then reaches the form as a message).
 */
export async function repairUserIndexes(): Promise<void> {
  try {
    let indexes: Awaited<ReturnType<typeof User.collection.indexes>>;
    try {
      indexes = await User.collection.indexes();
    } catch (error) {
      if ((error as { code?: number }).code === 26) return; // no users collection yet: nothing to repair
      throw error;
    }
    for (const ix of indexes) {
      const keys = Object.keys(ix.key);
      if (!ix.unique || ix.sparse || ix.partialFilterExpression || keys.length !== 1 || !OPTIONAL_FIELDS.has(keys[0]!) || !ix.name) continue;
      await User.collection.dropIndex(ix.name);
      console.warn(`[users] dropped index ${ix.name}: it was unique on an optional field, so only one account could leave ${keys[0]} blank`);
    }
  } catch (error) {
    console.error("[users] could not check the users indexes", error);
  }
}

/** The field behind a MongoDB duplicate-key error (E11000), or null for any other error. */
export function duplicateKeyField(error: unknown): string | null {
  const e = error as { code?: number; keyPattern?: Record<string, unknown> } | null;
  if (!e || e.code !== 11000) return null;
  return Object.keys(e.keyPattern ?? {})[0] ?? "value";
}

const DUPLICATE_MESSAGE: Record<string, string> = {
  username: "This username is already taken",
  email: "Another account already uses this email",
  phone: "Another account already uses this phone number",
};

export function duplicateMessage(field: string): string {
  return DUPLICATE_MESSAGE[field] ?? `Another account already has the same ${field}`;
}
