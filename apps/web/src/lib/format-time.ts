import { Array, Option, pipe } from "effect";

import { locale } from "./locale";

const relative = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });

const units = [
  ["day", 24 * 60 * 60_000],
  ["hour", 60 * 60_000],
  ["minute", 60_000],
] as const;

export const formatRelative = (time: number, { now }: { readonly now: number }): string => {
  const difference = time - now;

  return pipe(
    units,
    Array.findFirst(([, millis]) => Math.abs(difference) >= millis),
    Option.match({
      onSome: ([unit, millis]) => relative.format(Math.round(difference / millis), unit),
      onNone: () => relative.format(0, "minute"),
    }),
  );
};

const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });

export const formatDate = (time: number): string => date.format(time);

export const formatRelativeOrDate = (time: number, now: Option.Option<number>): string =>
  Option.match(now, {
    onNone: () => `on ${formatDate(time)}`,
    onSome: (now) => formatRelative(time, { now }),
  });
