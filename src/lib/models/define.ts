import { deleteModel, model, models, type Model, type Schema } from "mongoose";

/**
 * Registers a Mongoose model once per process. In development, hot reload re-runs a model file after
 * its schema changes, but Mongoose would keep handing out the model compiled from the old schema and
 * silently drop any new fields on save. Recompiling there keeps the dev server in step with the code.
 */
export function defineModel<T>(name: string, schema: Schema<T>): Model<T> {
  if (process.env.NODE_ENV !== "production" && models[name]) deleteModel(name);
  return (models[name] as Model<T> | undefined) ?? model<T>(name, schema);
}
