// The admin view the SRS asks for: producer directory, request history and the
// SMS transmission log.
//
// Read-only. The SRS wants upload/edit/remove too, and that is recorded as a gap
// in docs/DEVIATIONS.md rather than half-built — producer editing needs
// validation, an audit trail and a way to undo, and a POC that lets someone
// silently break the demo data an hour before the demo is worse than one that
// does not let them edit at all. Reseeding is the supported way to change data.
//
// What this screen is actually for during a demo: showing the client that the
// SMS really went out, to whom, and what it said.

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { ADMIN_COOKIE, expectedToken, isValidPassword, isValidToken, tokenForPassword } from "@/lib/admin-auth";
import { segmentCount } from "@/lib/sms/message";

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

async function logout() {
  "use server";
  (await cookies()).delete(ADMIN_COOKIE);
  redirect("/admin");
}

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  const token = (await cookies()).get(ADMIN_COOKIE)?.value;

  if (!isValidToken(token)) {
    return <LoginScreen failed={error === "1"} configured={expectedToken() !== null} />;
  }

  const [requests, logs, producerCount, listingCount, smsCount] = await Promise.all([
    prisma.buyerRequest.findMany({
      orderBy: { createdAt: "desc" },
      take: 20,
      include: { product: true, city: true, county: true },
    }),
    prisma.smsLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 25,
      include: { producer: { include: { city: true } } },
    }),
    prisma.producer.count(),
    prisma.producerListing.count(),
    prisma.smsLog.count(),
  ]);

  return (
    <main className="mx-auto max-w-5xl p-6">
      <header className="mb-6 flex items-baseline justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Ecou admin</h1>
          <p className="text-sm opacity-60">Read-only. Change data by reseeding.</p>
        </div>
        <form action={logout}>
          <button className="text-sm underline opacity-70 hover:opacity-100">Sign out</button>
        </form>
      </header>

      <div className="mb-8 grid grid-cols-3 gap-3">
        <Stat label="Producers" value={producerCount} />
        <Stat label="Listings" value={listingCount} />
        <Stat label="Messages sent" value={smsCount} />
      </div>

      <Section title="Recent requests">
        {requests.length === 0 ? (
          <Empty>Nothing yet. Record a request on the home page.</Empty>
        ) : (
          <Table head={["When", "Status", "Heard", "Resolved to", "Matched"]}>
            {requests.map((r) => (
              <tr key={r.id} className="border-t border-black/5 align-top dark:border-white/10">
                <Td className="whitespace-nowrap opacity-60">{time(r.createdAt)}</Td>
                <Td>
                  <StatusPill status={r.status} />
                </Td>
                <Td className="max-w-xs italic opacity-75">{r.transcript || "—"}</Td>
                <Td>
                  {r.product?.name ?? "—"}
                  {r.quantity != null && ` · ${r.quantity} ${r.unit ?? ""}`}
                  {r.quantityKg != null && r.unit !== "kg" && (
                    <span className="opacity-60"> ({r.quantityKg} kg)</span>
                  )}
                  <br />
                  <span className="opacity-60">
                    {r.city?.name ?? r.county?.name ?? "no location"}
                  </span>
                </Td>
                <Td className="tabular-nums">{r.matchedCount}</Td>
              </tr>
            ))}
          </Table>
        )}
      </Section>

      <Section title="SMS transmission log">
        {logs.length === 0 ? (
          <Empty>No messages have been dispatched.</Empty>
        ) : (
          <Table head={["When", "To", "Producer", "Via", "Status", "Body"]}>
            {logs.map((l) => {
              const { segments, encoding } = segmentCount(l.body);
              return (
                <tr key={l.id} className="border-t border-black/5 align-top dark:border-white/10">
                  <Td className="whitespace-nowrap opacity-60">{time(l.createdAt)}</Td>
                  <Td className="whitespace-nowrap tabular-nums">{l.toPhone}</Td>
                  <Td>
                    {l.producer.name}
                    <br />
                    <span className="opacity-60">{l.producer.city.name}</span>
                  </Td>
                  <Td>{l.provider}</Td>
                  <Td>
                    <StatusPill status={l.status} />
                    {l.error && <div className="mt-1 text-xs text-red-600">{l.error}</div>}
                  </Td>
                  <Td className="max-w-sm">
                    {l.body}
                    <div className="mt-1 text-xs opacity-50">
                      {l.body.length} chars · {segments} segment{segments === 1 ? "" : "s"} ·{" "}
                      {encoding}
                    </div>
                  </Td>
                </tr>
              );
            })}
          </Table>
        )}
      </Section>
    </main>
  );
}

function LoginScreen({ failed, configured }: { failed: boolean; configured: boolean }) {
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <form action={login} className="w-full max-w-sm rounded-2xl border border-black/10 p-6 dark:border-white/15">
        <h1 className="text-lg font-medium">Ecou admin</h1>
        {configured ? (
          <>
            <p className="mt-1 text-sm opacity-60">Enter the admin password.</p>
            <input
              type="password"
              name="password"
              autoFocus
              className="mt-4 w-full rounded-lg border border-black/15 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-600 dark:border-white/20 dark:bg-black/30"
            />
            {failed && <p className="mt-2 text-sm text-red-600">That password is not right.</p>}
            <button className="mt-4 w-full rounded-xl bg-emerald-600 px-4 py-2.5 font-medium text-white hover:bg-emerald-700">
              Sign in
            </button>
          </>
        ) : (
          <p className="mt-2 text-sm opacity-70">
            <code>ADMIN_PASSWORD</code> is unset or still the default, so this page is locked. Set
            it in <code>.env</code> and restart.
          </p>
        )}
      </form>
    </main>
  );
}

function time(date: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-black/10 p-4 dark:border-white/15">
      <div className="text-2xl font-semibold tabular-nums">{value}</div>
      <div className="text-sm opacity-60">{label}</div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-8">
      <h2 className="mb-2 text-sm font-medium uppercase tracking-wide opacity-50">{title}</h2>
      {children}
    </section>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-xl border border-dashed border-black/15 p-6 text-center text-sm opacity-60 dark:border-white/20">{children}</p>;
}

function Table({ head, children }: { head: string[]; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-black/10 dark:border-white/15">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="text-xs uppercase tracking-wide opacity-50">
            {head.map((h) => (
              <th key={h} className="px-3 py-2 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function Td({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <td className={`px-3 py-2 ${className}`}>{children}</td>;
}

function StatusPill({ status }: { status: string }) {
  const good = ["DISPATCHED", "SENT", "DELIVERED", "VALIDATED", "CONFIRMED"].includes(status);
  const bad = ["FAILED", "NO_MATCH"].includes(status);
  const tone = good
    ? "bg-emerald-600/15 text-emerald-700 dark:text-emerald-400"
    : bad
      ? "bg-red-500/15 text-red-700 dark:text-red-400"
      : "bg-black/10 dark:bg-white/15";
  return (
    <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs ${tone}`}>
      {status.toLowerCase().replace(/_/g, " ")}
    </span>
  );
}
