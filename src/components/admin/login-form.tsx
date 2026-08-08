"use client";

// The password prompt.
//
// A client component for one reason: it has to show "that password is not
// right", the login action signals that with `?error=1`, and a layout — which
// is where this renders — is not given searchParams. `useSearchParams` is.
//
// The action itself is a server action passed down as a prop, so the password
// is still only ever checked on the server.

import { useSearchParams } from "next/navigation";

export function AdminLoginForm({
  action,
  configured,
  labels,
}: {
  action: (formData: FormData) => Promise<void>;
  configured: boolean;
  labels: {
    title: string;
    prompt: string;
    wrong: string;
    signIn: string;
    locked: string;
  };
}) {
  const failed = useSearchParams().get("error") === "1";

  return (
    <form
      action={action}
      className="w-full max-w-sm rounded-2xl border border-black/10 p-6 dark:border-white/15"
    >
      <h1 className="text-lg font-medium">{labels.title}</h1>

      {configured ? (
        <>
          <p className="mt-1 text-sm opacity-60">{labels.prompt}</p>
          <input
            type="password"
            name="password"
            autoFocus
            autoComplete="current-password"
            className="mt-4 w-full rounded-lg border border-black/15 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-600 dark:border-white/20 dark:bg-black/30"
          />
          {failed && <p className="mt-2 text-sm text-red-600">{labels.wrong}</p>}
          <button className="mt-4 w-full rounded-xl bg-emerald-600 px-4 py-2.5 font-medium text-white transition hover:bg-emerald-700">
            {labels.signIn}
          </button>
        </>
      ) : (
        <p className="mt-2 text-sm opacity-70">{labels.locked}</p>
      )}
    </form>
  );
}
