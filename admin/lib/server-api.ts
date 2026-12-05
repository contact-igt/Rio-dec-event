import "server-only";
import { resolveAdminUpstream } from "./upstream";

export function adminUpstream() {
  return resolveAdminUpstream(process.env);
}

export function adminCookie(token: string | undefined) {
  return token && /^[a-f0-9]{64}$/.test(token) ? `rio_admin_session=${token}` : "";
}
