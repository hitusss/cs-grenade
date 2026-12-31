import { useEffect } from "react";

export function useReportConverting(
  converting: boolean,
  onConvertingChange: (converting: boolean) => void,
) {
  useEffect(() => {
    if (!converting) {
      return;
    }

    onConvertingChange(true);

    return () => onConvertingChange(false);
  }, [converting, onConvertingChange]);
}
