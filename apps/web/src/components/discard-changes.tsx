import type { ShouldBlockFn } from "@tanstack/react-router";

import { useBlocker } from "@tanstack/react-router";
import { useState } from "react";

import { ConfirmationContent } from "@/components/confirmation";
import { AlertDialog } from "@/components/ui/alert-dialog";

const leavesPage: ShouldBlockFn = ({ current, next }) => current.pathname !== next.pathname;

const discardChanges = {
  title: "Discard changes?",
  description: "Your changes aren't saved. This can't be undone.",
  action: "Discard changes",
  cancel: "Keep editing",
};

const stopSaving = {
  title: "Stop saving?",
  description: "Changes that haven't reached the server are lost. This can't be undone.",
  action: "Stop saving",
  cancel: "Keep saving",
};

export function useDiscardChanges({
  hasChanges,
  isSaving,
  onDiscard,
}: {
  readonly hasChanges: boolean;
  readonly isSaving: boolean;
  readonly onDiscard?: () => void;
}) {
  const [isClosing, setIsClosing] = useState(false);
  const blocker = useBlocker({
    shouldBlockFn: leavesPage,
    disabled: !hasChanges,
    withResolver: true,
  });

  const close = () => {
    if (hasChanges) {
      setIsClosing(true);
    } else {
      onDiscard?.();
    }
  };

  const keepEditing = () => {
    setIsClosing(false);
    blocker.reset?.();
  };

  const discard = () => {
    setIsClosing(false);
    if (blocker.status === "blocked") {
      blocker.proceed();
    } else {
      onDiscard?.();
    }
  };

  const confirmation = (
    <AlertDialog
      open={isClosing || blocker.status === "blocked"}
      onOpenChange={(open) => !open && keepEditing()}
    >
      <ConfirmationContent {...(isSaving ? stopSaving : discardChanges)} onConfirm={discard} />
    </AlertDialog>
  );

  return { close, confirmation };
}
