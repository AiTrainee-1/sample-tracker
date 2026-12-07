"use server";

import { connectDB } from "@/lib/db";
import { requirePermission } from "@/lib/dal";
import { Buyer } from "@/lib/models/buyer";
import { SampleOrder } from "@/lib/models/sample-order";
import { logActivity, touch } from "@/lib/server/core";
import { buyerSchema, fieldErrors, formValues, isObjectId, type FormState } from "@/lib/validations";

function read(formData: FormData) {
  return buyerSchema.safeParse({
    name: formData.get("name"),
    code: formData.get("code"),
    country: formData.get("country"),
    contactPerson: formData.get("contactPerson"),
    email: formData.get("email"),
    phone: formData.get("phone"),
    currency: formData.get("currency"),
    notes: formData.get("notes"),
  });
}

/** Next free categorical colour slot (0..7), so each buyer keeps a stable chart colour. */
async function nextColorIndex() {
  const used = await Buyer.aggregate<{ _id: number; n: number }>([{ $group: { _id: "$colorIndex", n: { $sum: 1 } } }]);
  const counts = new Map(used.map((u) => [u._id, u.n]));
  let best = 0;
  for (let i = 0; i < 8; i++) if ((counts.get(i) ?? 0) < (counts.get(best) ?? 0)) best = i;
  return best;
}

export async function createBuyer(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requirePermission("manageBuyers");
  const parsed = read(formData);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: formValues(formData) };

  await connectDB();
  if (await Buyer.exists({ code: parsed.data.code })) {
    return { errors: { code: ["This code is already used by another buyer"] }, values: formValues(formData) };
  }
  const buyer = await Buyer.create({ ...parsed.data, colorIndex: await nextColorIndex(), createdBy: user.id });
  await logActivity(user, { kind: "buyer", action: "create", message: `Added buyer ${buyer.name} (${buyer.code})`, buyer: buyer._id });
  touch();
  return { ok: true, message: `Buyer ${buyer.name} added`, redirectTo: `/buyers/${buyer._id}` };
}

export async function updateBuyer(id: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requirePermission("manageBuyers");
  if (!isObjectId(id)) return { message: "Buyer not found" };
  const parsed = read(formData);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: formValues(formData) };

  await connectDB();
  if (await Buyer.exists({ code: parsed.data.code, _id: { $ne: id } })) {
    return { errors: { code: ["This code is already used by another buyer"] }, values: formValues(formData) };
  }
  const buyer = await Buyer.findByIdAndUpdate(
    id,
    { $set: parsed.data, $unset: Object.fromEntries(Object.entries(parsed.data).filter(([, v]) => v === undefined).map(([k]) => [k, 1])) },
    { returnDocument: "after" },
  );
  if (!buyer) return { message: "Buyer not found" };
  await logActivity(user, { kind: "buyer", action: "update", message: `Updated buyer ${buyer.name}`, buyer: buyer._id });
  touch();
  return { ok: true, message: "Buyer saved", redirectTo: `/buyers/${buyer._id}` };
}

export async function toggleBuyerActive(id: string) {
  const user = await requirePermission("manageBuyers");
  if (!isObjectId(id)) return;
  await connectDB();
  const buyer = await Buyer.findById(id);
  if (!buyer) return;
  buyer.active = !buyer.active;
  await buyer.save();
  await logActivity(user, { kind: "buyer", action: buyer.active ? "activate" : "deactivate", message: `${buyer.active ? "Reactivated" : "Archived"} buyer ${buyer.name}`, buyer: buyer._id });
  touch();
}

export async function deleteBuyer(id: string): Promise<FormState> {
  const user = await requirePermission("manageBuyers");
  if (!isObjectId(id)) return { message: "Buyer not found" };
  await connectDB();
  if (await SampleOrder.exists({ buyer: id })) return { message: "This buyer has sample orders. Archive it instead of deleting." };
  const buyer = await Buyer.findByIdAndDelete(id);
  if (buyer) await logActivity(user, { kind: "buyer", action: "delete", message: `Deleted buyer ${buyer.name}` });
  touch();
  return { ok: true, message: "Buyer deleted", redirectTo: "/buyers" };
}
