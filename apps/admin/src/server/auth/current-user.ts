import "server-only";
import { cache } from "react";
import { auth } from "@/auth";
import { connectDb } from "../db/connect";
import { validateSession } from "./sessions";
import type { AuthContext } from "./types";

/** Current user for this request (memoised per request), or null. */
export const getAuthContext = cache(async (): Promise<AuthContext | null> => {
  const session = await auth();
  if (!session?.sid) return null;
  await connectDb();
  return validateSession(session.sid);
});
