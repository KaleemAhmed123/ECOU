// Reading the admin cookie.
//
// Split out from admin-auth.ts because that file is pure crypto and gets
// imported by tests, while this one touches next/headers and can only run in a
// request scope.
//
// Every server action calls `requireAdmin()` for itself. The layout guard is
// what a person sees; it is not what stops a POST — a server action is an
// endpoint, reachable by anyone who knows its id, whether or not they ever
// rendered the page that would have created the button.

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ADMIN_COOKIE, isValidToken } from "./admin-auth.ts";

export async function isAdmin(): Promise<boolean> {
  return isValidToken((await cookies()).get(ADMIN_COOKIE)?.value);
}

/**
 * Guard for an admin *page*, and not optional on any of them.
 *
 * The layout showing a login form instead of `children` is not a guard. Next
 * renders the page segment regardless of what the layout does with it, so the
 * page's queries run and their results are serialised into the response — which
 * is how an unauthenticated request to /admin/producers came back with every
 * farm's name and phone number in the body while displaying a password prompt.
 *
 * Called before the first query on the page, this throws a redirect and nothing
 * is ever fetched. /admin itself must not use it — that is where the login form
 * lives, and redirecting there from there is a loop; it checks `isAdmin()` and
 * renders nothing instead.
 */
export async function redirectIfNotAdmin(): Promise<void> {
  if (!(await isAdmin())) redirect("/admin");
}

export class NotAdminError extends Error {
  constructor() {
    super("Not signed in as admin.");
    this.name = "NotAdminError";
  }
}

export async function requireAdmin(): Promise<void> {
  if (!(await isAdmin())) throw new NotAdminError();
}
