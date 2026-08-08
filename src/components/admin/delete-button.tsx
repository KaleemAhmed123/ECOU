"use client";

// Deleting, with the confirmation in front of it.
//
// `confirm()` rather than a modal: this is an admin tool used by two people, the
// browser dialog cannot be missed, and a hand-rolled modal here would be more
// code than the thing it guards. The button is styled as dangerous and sits
// apart from the save button, because the two are one mis-click away from each
// other otherwise.

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import type { ActionState } from "@/app/admin/actions";

const EMPTY: ActionState = { ok: false };

export function DeleteButton({
  id,
  action,
  label,
  confirmText,
  hint,
}: {
  id: number;
  action: (prev: ActionState, form: FormData) => Promise<ActionState>;
  label: string;
  confirmText: string;
  hint?: string;
}) {
  const [state, run] = useActionState(action, EMPTY);

  return (
    <div>
      <form
        action={run}
        onSubmit={(event) => {
          if (!window.confirm(confirmText)) event.preventDefault();
        }}
      >
        <input type="hidden" name="id" value={id} />
        <Submit label={label} />
      </form>
      {/* A refusal comes back here — deleting a producer who has been texted
          deactivates them instead and says so. */}
      {state.error && (
        <p className="mt-2 max-w-md rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
          {state.error}
        </p>
      )}
      {hint && !state.error && <p className="mt-1 text-xs opacity-50">{hint}</p>}
    </div>
  );
}

function Submit({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-xl border border-red-500/30 px-4 py-2 text-sm text-red-700 transition hover:bg-red-500/10 disabled:opacity-50 dark:text-red-400"
    >
      {label}
    </button>
  );
}
