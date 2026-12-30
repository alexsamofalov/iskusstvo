import type { TypedDocumentString } from "@/gql/graphql";

/** Where the API answers: the container network on the server, Traefik in the browser. */
function endpoint(): string {
  const base =
    typeof window === "undefined"
      ? process.env.API_INTERNAL_URL
      : process.env.NEXT_PUBLIC_API_URL;
  if (!base) throw new Error("API_INTERNAL_URL / NEXT_PUBLIC_API_URL is not set");
  return `${base}/graphql`;
}

/** Runs a typed GraphQL document; a GraphQL error throws. */
export function gql<Result, Variables>(
  document: TypedDocumentString<Result, Variables>,
  ...[variables]: Variables extends Record<string, never> ? [] : [Variables]
): Promise<Result> {
  return request(document, variables, {});
}

/**
 * Runs a document with extra request headers: a signed-in visitor's cookie, on the server only.
 * Never inside `'use cache'`, where one visitor's answer would be served to the next.
 */
export function gqlWith(headers: Record<string, string>) {
  return <Result, Variables>(
    document: TypedDocumentString<Result, Variables>,
    ...[variables]: Variables extends Record<string, never> ? [] : [Variables]
  ): Promise<Result> => request(document, variables, headers);
}

async function request<Result, Variables>(
  document: TypedDocumentString<Result, Variables>,
  variables: Variables | undefined,
  headers: Record<string, string>,
): Promise<Result> {
  const response = await fetch(endpoint(), {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify({ query: document.toString(), variables }),
  });
  const body = (await response.json()) as {
    data?: Result;
    errors?: { message: string }[];
  };
  if (body.errors?.length || !body.data)
    throw new Error(
      `GraphQL: ${body.errors?.map((e) => e.message).join("; ") ?? response.statusText}`,
    );
  return body.data;
}
