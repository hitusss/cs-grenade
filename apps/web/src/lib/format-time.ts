const relative = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });

const units = [
  ["day", 24 * 60 * 60_000],
  ["hour", 60 * 60_000],
  ["minute", 60_000],
] as const;

export const formatRelative = (time: number, now = Date.now()): string => {
  const difference = time - now;
  for (const [unit, millis] of units) {
    if (Math.abs(difference) >= millis) {
      return relative.format(Math.round(difference / millis), unit);
    }
  }
  return relative.format(0, "minute");
};

const date = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

export const formatDate = (time: number): string => date.format(time);
