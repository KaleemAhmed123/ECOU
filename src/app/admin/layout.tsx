// The gate and the tab bar, in one place.
//
// Putting the check in the layout means a new admin page is protected by
// existing, rather than by someone remembering to add a guard to it. The login
// screen renders *in place of* children rather than redirecting, so a deep link
// to /admin/producers/12 lands back on that page after signing in.

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ADMIN_COOKIE, expectedToken, isValidPassword, tokenForPassword } from "@/lib/admin-auth";
import { Suspense } from "react";
import { isAdmin } from "@/lib/admin-guard";
import { getTranslations } from "@/lib/i18n/server";
import { AdminTabs } from "@/components/admin/tabs";
import { AdminLoginForm } from "@/components/admin/login-form";

export const dynamic = "force-dynamic";

async function login(formData: FormData) {
  "use server";
  const password = String(formData.get("password") ?? "");
  if (!isValidPassword(password)) redirect("/admin?error=1");

  const store = await cookies();
  store.set(ADMIN_COOKIE, tokenForPassword(password), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 8,
  });
  redirect("/admin");
}

export async function logout() {
  "use server";
  (await cookies()).delete(ADMIN_COOKIE);
  redirect("/admin");
}

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { d } = await getTranslations();

  if (!(await isAdmin())) {
    return (
      <main className="flex min-h-[calc(100vh-3.25rem)] items-center justify-center p-6">
        {/* useSearchParams needs a Suspense boundary above it during SSR. */}
        <Suspense>
          <AdminLoginForm
            action={login}
            configured={expectedToken() !== null}
            labels={{
              title: d.admin.title,
              prompt: d.admin.passwordPrompt,
              wrong: d.admin.passwordWrong,
              signIn: d.admin.signIn,
              locked: d.admin.locked,
            }}
          />
        </Suspense>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <header className="mb-5 flex flex-wrap items-baseline justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{d.admin.title}</h1>
        <form action={logout}>
          <button className="text-sm underline opacity-70 transition hover:opacity-100">
            {d.admin.signOut}
          </button>
        </form>
      </header>

      <AdminTabs
        labels={{
          overview: d.admin.tabOverview,
          producers: d.admin.tabProducers,
          products: d.admin.tabProducts,
        }}
      />

      <div className="mt-6">{children}</div>
    </main>
  );
}
