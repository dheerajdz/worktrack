import { cookies } from "next/headers";
import { ADMIN_COOKIE, verifySessionToken, type AdminSession } from "./session";

export * from "./session";

export async function getAdminSession(): Promise<AdminSession | null> {
  const store = await cookies();
  return verifySessionToken(store.get(ADMIN_COOKIE)?.value);
}
