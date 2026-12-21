import "server-only";
import { SITE_URL } from "./site";

export function clientIp(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || "unknown";
  return request.headers.get("x-real-ip") ?? "unknown";
}

/**
 * Cross-site form posts carry the attacker's Origin, so a state-changing request is accepted only
 * when its Origin is this site. Behind a proxy (Railway) the URL the app sees is an internal one,
 * so the public address reported by the proxy and NEXT_PUBLIC_SITE_URL count as this site too.
 */
export function originAllowed(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    const requested = new URL(request.url);
    const own = new Set<string>([requested.origin, new URL(SITE_URL).origin]);
    const host = (request.headers.get("x-forwarded-host") ?? request.headers.get("host"))?.split(",")[0]?.trim();
    if (host) {
      const proto =
        request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ?? requested.protocol.replace(":", "");
      own.add(`${proto}://${host}`);
    }
    return own.has(new URL(origin).origin);
  } catch {
    return false;
  }
}
