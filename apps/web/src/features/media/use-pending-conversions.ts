import { useCallback, useState } from "react";

export function usePendingConversions() {
  const [pendingConversions, setPendingConversions] = useState(0);
  const onConvertingChange = useCallback(
    (converting: boolean) => setPendingConversions((count) => count + (converting ? 1 : -1)),
    [],
  );

  return { pendingConversions, onConvertingChange };
}
