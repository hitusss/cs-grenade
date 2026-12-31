import { Effect, Schema } from "effect";
import { CheckIcon, CopyIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { useLifetime } from "@/hooks/use-lifetime";

const CopyStatus = Schema.TaggedUnion({ Idle: {}, Copied: {}, Failed: {} });
type CopyStatus = typeof CopyStatus.Type;

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [status, setStatus] = useState<CopyStatus>(() => CopyStatus.cases.Idle.make({}));
  const copied = CopyStatus.guards.Copied(status);
  const lifetime = useLifetime();

  useEffect(() => {
    if (!copied) {
      return;
    }

    const timeout = setTimeout(() => setStatus(CopyStatus.cases.Idle.make({})), 2000);

    return () => clearTimeout(timeout);
  }, [copied]);

  function copy() {
    const signal = lifetime.current;
    if (!signal) {
      return;
    }

    Effect.tryPromise(() => navigator.clipboard.writeText(text)).pipe(
      Effect.match({
        onFailure: () => setStatus(CopyStatus.cases.Failed.make({})),
        onSuccess: () => setStatus(CopyStatus.cases.Copied.make({})),
      }),
      (effect) => Effect.runFork(effect, { signal }),
    );
  }

  return (
    <>
      <Button variant="outline" size="sm" aria-label={label} onClick={copy}>
        {copied ? <CheckIcon /> : <CopyIcon />}
        {copied ? "Copied" : "Copy"}
      </Button>
      {CopyStatus.guards.Failed(status) && (
        <p role="alert" className="basis-full text-sm text-destructive">
          Could not copy because the browser blocked access to the clipboard. Select the text and
          copy it yourself.
        </p>
      )}
    </>
  );
}
