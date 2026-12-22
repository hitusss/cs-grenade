import { useCallback, useState } from "react";

export function useWidth(): [number | undefined, (element: HTMLElement | null) => () => void] {
  const [width, setWidth] = useState<number>();
  const measure = useCallback((element: HTMLElement | null) => {
    if (element === null) {
      return () => {};
    }

    setWidth(element.getBoundingClientRect().width);
    const observer = new ResizeObserver(([entry]) => {
      if (entry !== undefined) {
        setWidth(entry.borderBoxSize[0]?.inlineSize);
      }
    });
    observer.observe(element);

    return () => observer.disconnect();
  }, []);

  return [width, measure];
}
