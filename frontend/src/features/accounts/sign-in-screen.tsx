import Link from "next/link";
import { redirect } from "next/navigation";
import { getAccount, getProviders } from "./account.data";
import { AuthTabs, ProviderButtons } from "./auth-shell";
import { SignInForm } from "./sign-in-form";
import { SignUpForm } from "./sign-up-form";
import { safeNext } from "./validate";

/** Why a Google sign-in came back to the sign-in page. */
const ERRORS: Record<string, string> = {
  google: "Google didn’t sign you in. Try again, or use your email and password.",
};

function BrowseLink() {
  return (
    <p className="mt-8 border-t border-line pt-5 text-[15px] text-muted">
      Just looking?{" "}
      <Link href="/" className="font-medium text-accent hover:underline">
        Browse without an account →
      </Link>
    </p>
  );
}

/** The sign-in tab. Someone already signed in goes straight on. */
export async function SignInScreen({ next, error }: { next?: string; error?: string }) {
  const to = safeNext(next);
  if (await getAccount()) redirect(to);
  return (
    <>
      <AuthTabs current="sign-in" next={to} />
      <ProviderButtons providers={await getProviders()} next={to} />
      <div className="mt-6">
        <SignInForm next={to} notice={error ? (ERRORS[error] ?? ERRORS.google) : undefined} />
      </div>
      <BrowseLink />
    </>
  );
}

/** The create-account tab. */
export async function SignUpScreen({ next }: { next?: string }) {
  const to = safeNext(next);
  if (await getAccount()) redirect(to);
  return (
    <>
      <AuthTabs current="sign-up" next={to} />
      <ProviderButtons providers={await getProviders()} next={to} />
      <div className="mt-6">
        <SignUpForm next={to} />
      </div>
      <BrowseLink />
    </>
  );
}

/** While the form loads: the tabs' place, so nothing jumps. */
export function AuthFormFallback() {
  return <div className="h-[460px] rounded-xl bg-well/60" aria-busy="true" />;
}
