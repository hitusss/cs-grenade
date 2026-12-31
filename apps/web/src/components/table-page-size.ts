import { Array, Option, pipe } from "effect";
import { useSyncExternalStore } from "react";

export const smallestPageSize = 10;

const defaultPageSize = 25;

export const pageSizes = [smallestPageSize, defaultPageSize, 50, 100];

const storageKey = "table-page-size";

const listeners = new globalThis.Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  window.addEventListener("storage", listener);

  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
};

const savedPageSize = () => {
  const saved = localStorage.getItem(storageKey);

  return pipe(
    pageSizes,
    Array.findFirst((size) => globalThis.String(size) === saved),
    Option.getOrElse(() => defaultPageSize),
  );
};

export const savePageSize = (pageSize: number) => {
  localStorage.setItem(storageKey, globalThis.String(pageSize));
  listeners.forEach((listener) => listener());
};

export function usePageSize() {
  return useSyncExternalStore(subscribe, savedPageSize, () => defaultPageSize);
}
