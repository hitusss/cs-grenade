import { Option } from "effect";
import { useCallback, useState } from "react";

export function useWidth(): [Option.Option<number>, (element: HTMLElement | null) => () => void] {
  const [width, setWidth] = useState(Option.none<number>());
  const measure = useCallback((element: HTMLElement | null) => {
    if (element === null) {
      return () => {};
    }

    setWidth(Option.some(element.getBoundingClientRect().width));
    const observer = new ResizeObserver(([entry]) => {
      if (entry !== undefined) {
        setWidth(Option.fromUndefinedOr(entry.borderBoxSize[0]?.inlineSize));
      }
    });
    observer.observe(element);

    return () => observer.disconnect();
  }, []);

  return [width, measure];
}
