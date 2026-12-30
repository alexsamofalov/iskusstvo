import { callApi } from "@/lib/session";

/**
 * Google sign-in goes through the site, not the API's own host: the API's session cookie
 * (`__Host-`) is then set for this origin. The browser is sent on wherever the API says,
 * Google first, then back to the page it came from.
 */
export async function GET(
  request: Request,
  { params }: RouteContext<"/auth/oidc/[provider]/[step]">,
) {
  const { provider, step } = await params;
  if (step !== "login" && step !== "callback") return new Response(null, { status: 404 });
  const { search } = new URL(request.url);
  const response = await callApi(
    `/auth/oidc/${encodeURIComponent(provider)}/${step}${search}`,
  );
  const location = response.headers.get("location");
  if (!location) return Response.redirect(new URL("/sign-in?error=google", request.url), 303);
  return new Response(null, {
    status: 303,
    headers: { location, "cache-control": "no-store" },
  });
}
