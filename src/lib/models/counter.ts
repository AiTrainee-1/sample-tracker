import { Schema, model, models, type Model } from "mongoose";

/** Atomic sequence numbers (used for human-friendly sample codes like SMP-00042). */
export interface ICounter {
  _id: string;
  seq: number;
}

const CounterSchema = new Schema<ICounter>({
  _id: { type: String, required: true },
  seq: { type: Number, default: 0 },
});

export const Counter: Model<ICounter> =
  (models.Counter as Model<ICounter>) || model<ICounter>("Counter", CounterSchema);

export async function nextSequence(name: string): Promise<number> {
  const doc = await Counter.findOneAndUpdate(
    { _id: name },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: "after" },
  ).lean();
  return doc!.seq;
}
