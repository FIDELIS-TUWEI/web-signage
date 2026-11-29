import mongoose, { type Model, type Schema } from "mongoose";

/** Reuse compiled models across hot reloads / warm serverless invocations. */
export function defineModel<T>(name: string, schema: Schema<T>): Model<T> {
  return (mongoose.models[name] as Model<T> | undefined) ?? mongoose.model<T>(name, schema);
}

export const baseOptions = {
  timestamps: true,
  versionKey: false,
  strict: "throw",
} as const;
