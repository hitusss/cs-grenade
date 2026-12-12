import { useCallback, useState } from "react";

export function usePendingConversions() {
  const [pendingConversions, setPendingConversions] = useState(0);
  const onConvertingChange = useCallback(
    (started: boolean) => setPendingConversions((count) => count + (started ? 1 : -1)),
    [],
  );
  return { pendingConversions, onConvertingChange };
}
