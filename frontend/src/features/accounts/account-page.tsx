import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { getAccount, getProviders } from "./account.data";
import { AvatarForm, PasswordForm, ProfileForm, ResendConfirmation } from "./account-forms";
import { signOut } from "./actions";
import { FormMessage } from "./fields";

const NOTICES: Record<string, { tone: "ok" | "danger"; text: string }> = {
  reset: { tone: "ok", text: "Your new password is saved. You’re signed out everywhere else." },
  "google-taken": {
    tone: "danger",
    text: "That Google account is already connected to another pagesiq account.",
  },
};

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-6 border-t border-line py-10 md:grid-cols-[220px_1fr]">
      <h2 className="font-display text-[26px] leading-tight font-medium">{title}</h2>
      <div className="max-w-[480px]">{children}</div>
    </section>
  );
}

/** The signed-in user's own page. A guest is sent to sign in first. */
export async function AccountPage({ notice }: { notice?: string }) {
  const account = await getAccount();
  if (!account) redirect("/sign-in?next=/account");
  const providers = await getProviders();
  const google = account.providers.includes("google");
  const shown = notice ? NOTICES[notice] : undefined;
  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4 pb-8">
        <div>
          <h1 className="font-display text-[52px] leading-none font-medium">Your account</h1>
          <p className="mt-3 text-[15px] text-muted">{account.email}</p>
        </div>
        <form action={signOut}>
          <button
            type="submit"
            className="h-11 rounded-full border border-line-strong px-5 text-sm font-medium hover:border-ink"
          >
            Sign out
          </button>
        </form>
      </header>
      {shown && (
        <div className="mb-8">
          <FormMessage tone={shown.tone} message={shown.text} />
        </div>
      )}
      {!account.emailVerified && (
        <div className="mb-8 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-chip px-5 py-4">
          <p className="text-[15px]">
            Confirm your email: we sent a link to <strong>{account.email}</strong>.
          </p>
          <ResendConfirmation />
        </div>
      )}
      <Section title="Profile">
        <div className="flex flex-col gap-8">
          <AvatarForm name={account.name} avatar={account.avatar} />
          <ProfileForm name={account.name} country={account.country} />
        </div>
      </Section>
      <Section title="Password">
        <PasswordForm hasPassword={account.hasPassword} />
      </Section>
      {(google || providers.includes("google")) && (
        <Section title="Google">
          {google ? (
            <p className="text-[15px]">
              Connected. You can sign in with Google as well as with your email.
            </p>
          ) : (
            <div className="flex flex-col items-start gap-4">
              <p className="text-[15px] text-muted">
                Connect your Google account to sign in with it next time.
              </p>
              {/* A full navigation: the route handler sends the browser on to Google. */}
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
              <a
                href="/auth/oidc/google/login?link=true&next=/account"
                className="inline-flex h-11 items-center rounded-full border border-line-strong px-5 text-sm font-medium hover:border-ink"
              >
                Connect Google
              </a>
            </div>
          )}
        </Section>
      )}
    </>
  );
}

export function AccountFallback() {
  return <div className="h-[70vh] rounded bg-well" aria-busy="true" />;
}
