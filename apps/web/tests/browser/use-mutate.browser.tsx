import type { MutatorResult } from "@rocicorp/zero";

import { Effect } from "effect";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { confirmMemberChange } from "@/features/members/member-actions";
import { useMutate } from "@/features/sync/use-mutate";

const zero = vi.hoisted(() => ({ mutate: vi.fn<() => MutatorResult>() }));
vi.mock("@rocicorp/zero/react", () => ({ useZero: () => zero }));

const root = createRoot(document.body.appendChild(document.createElement("div")));
afterEach(() => flushSync(() => root.render(null)));

function Actions({ interrupted }: { interrupted: () => void }) {
  const { optimistic, error } = useMutate();
  return (
    <>
      <button
        onClick={() =>
          optimistic(confirmMemberChange({ kind: "remove", userId: "other", name: "Other" }))
        }
      >
        Remove
      </button>
      <button onClick={() => optimistic(() => Effect.die(new Error("private link")))}>Fail</button>
      <button
        onClick={() =>
          optimistic(() => Effect.never.pipe(Effect.onInterrupt(() => Effect.sync(interrupted))))
        }
      >
        Wait
      </button>
      {error && <p role="alert">{error}</p>}
    </>
  );
}

test("optimistic changes show the server refusal and replace it with a safe message on a defect", async () => {
  zero.mutate.mockReturnValueOnce({
    client: Promise.resolve({ type: "success" }),
    server: Promise.resolve({
      type: "error",
      error: { type: "app", message: "Cannot remove this Member", details: undefined },
    }),
  });
  root.render(<Actions interrupted={vi.fn()} />);
  await page.getByRole("button", { name: "Remove" }).click();
  await expect.element(page.getByRole("alert")).toHaveTextContent("Cannot remove this Member");
  await page.getByRole("button", { name: "Fail" }).click();
  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent("Could not save changes. Try again.");
});

test("unmounting interrupts the optimistic observer", async () => {
  const interrupted = vi.fn();
  root.render(<Actions interrupted={interrupted} />);
  await page.getByRole("button", { name: "Wait" }).click();
  flushSync(() => root.render(null));
  await expect.poll(() => interrupted.mock.calls.length).toBe(1);
});
