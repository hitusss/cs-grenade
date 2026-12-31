import { Effect } from "effect";
import { expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { Rejection } from "@cs-grenade/sync";

import { Confirmation, confirmMemberChange } from "@/features/members/member-actions";
import { useMutate } from "@/features/sync/use-mutate";
import { SubmitStatus } from "@/lib/submit-status";
import { refusedMutation, zero } from "./fake-zero";
import { createTestRoot } from "./test-root";

vi.mock("@rocicorp/zero/react", () => import("./fake-zero"));

const root = createTestRoot();

function Actions({ interrupted }: { interrupted: () => void }) {
  const { optimistic, status } = useMutate();
  return (
    <>
      <button
        onClick={() =>
          optimistic(
            confirmMemberChange(Confirmation.cases.Remove.make({ userId: "other", name: "Other" })),
          )
        }
      >
        Remove
      </button>
      <button onClick={() => optimistic(() => Effect.die(new Error("private link")))}>Fail</button>
      <button
        onClick={() =>
          optimistic(() => Effect.onInterrupt(Effect.never, () => Effect.sync(interrupted)))
        }
      >
        Wait
      </button>
      {SubmitStatus.guards.Failed(status) && <p role="alert">{status.message}</p>}
    </>
  );
}

test("optimistic changes show the server refusal and replace it with a safe message on a defect", async () => {
  zero.mutate.mockReturnValueOnce(
    refusedMutation(Rejection.cases.ProtectedMember.make({ userId: "other" })),
  );
  root.render(<Actions interrupted={vi.fn()} />);
  await page.getByRole("button", { name: "Remove" }).click();
  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent(
      "You can only remove Members below your highest Role, and never the Owner. Choose a Member below you and try again.",
    );
  await page.getByRole("button", { name: "Fail" }).click();
  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent(
      "An unexpected error interrupted saving. Check whether your changes were saved.",
    );
});
