import { cookies } from "next/headers";
import { cache } from "react";
import { graphql } from "@/gql";
import { gqlWith } from "@/lib/api";
import { SESSION_COOKIE, visitorHeaders } from "@/lib/session";

const MeQuery = graphql(`
  query Me {
    me {
      id
      name
      email
      emailVerified
      country
      avatar
      hasPassword
      providers
    }
  }
`);

export type Account = NonNullable<Awaited<ReturnType<typeof getAccount>>>;

/**
 * Who is signed in on this browser, or null. Reads the request, so it never goes in
 * `'use cache'`: render it behind `<Suspense>`. A guest (no session cookie) costs no API call.
 */
export const getAccount = cache(async () => {
  if (!(await cookies()).has(SESSION_COOKIE)) return null;
  const { me } = await gqlWith(await visitorHeaders())(MeQuery);
  return me ?? null;
});

/** Which "Continue with …" buttons to show: none until the API has Google's credentials. */
export async function getProviders(): Promise<string[]> {
  const response = await fetch(`${process.env.API_INTERNAL_URL}/auth/providers`, {
    cache: "no-store",
  }).catch(() => null);
  if (!response?.ok) return [];
  return ((await response.json()) as { providers: string[] }).providers;
}
