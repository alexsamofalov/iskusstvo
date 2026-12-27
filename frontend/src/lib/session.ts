import { cookies, headers } from "next/headers";

/** The API's session cookie (`@nestjs/authentication`'s default name). */
export const SESSION_COOKIE = "__Host-sid";

/**
 * Headers that let the API treat a call from this server as the visitor's own: their cookie,
 * the origin their browser sent (the API refuses a sign-in from another site), and their
 * address (the API trusts the private network's X-Forwarded-For, so its rate limits stay
 * per visitor rather than per web server).
 */
export async function visitorHeaders(): Promise<Record<string, string>> {
  const incoming = await headers();
  const forwarded: Record<string, string> = {};
  for (const name of ["cookie", "origin", "x-forwarded-for", "user-agent"]) {
    const value = incoming.get(name);
    if (value) forwarded[name] = value;
  }
  return forwarded;
}

/** One `Set-Cookie` header, as `cookies().set()` takes it. */
export interface ParsedCookie {
  name: string;
  value: string;
  path?: string;
  maxAge?: number;
  expires?: Date;
  httpOnly: boolean;
  secure: boolean;
  sameSite?: "lax" | "strict" | "none";
}

export function parseSetCookie(header: string): ParsedCookie | null {
  const [pair, ...attributes] = header.split(";").map((part) => part.trim());
  const eq = pair?.indexOf("=") ?? -1;
  if (!pair || eq <= 0) return null;
  const cookie: ParsedCookie = {
    name: pair.slice(0, eq),
    value: decodeURIComponent(pair.slice(eq + 1)),
    httpOnly: false,
    secure: false,
  };
  for (const attribute of attributes) {
    const [key = "", ...rest] = attribute.split("=");
    const value = rest.join("=");
    switch (key.toLowerCase()) {
      case "path":
        cookie.path = value;
        break;
      case "max-age":
        cookie.maxAge = Number(value);
        break;
      case "expires":
        cookie.expires = new Date(value);
        break;
      case "httponly":
        cookie.httpOnly = true;
        break;
      case "secure":
        cookie.secure = true;
        break;
      case "samesite":
        cookie.sameSite = value.toLowerCase() as ParsedCookie["sameSite"];
        break;
    }
  }
  return cookie;
}

/**
 * Calls the API as the visitor (see `visitorHeaders`), and passes on to their browser the
 * cookies it sets: the session after signing in, its removal after signing out. Only in a
 * server function or a route handler, where cookies can be set.
 */
export async function callApi(path: string, init: RequestInit = {}): Promise<Response> {
  const base = process.env.API_INTERNAL_URL;
  if (!base) throw new Error("API_INTERNAL_URL is not set");
  const response = await fetch(`${base}${path}`, {
    ...init,
    headers: { ...(await visitorHeaders()), ...(init.headers as Record<string, string>) },
    cache: "no-store",
    redirect: "manual",
  });
  const jar = await cookies();
  for (const header of response.headers.getSetCookie()) {
    const cookie = parseSetCookie(header);
    if (cookie) jar.set(cookie);
  }
  return response;
}
