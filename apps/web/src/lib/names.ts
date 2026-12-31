import { Array, Order } from "effect";

import { locale } from "./locale";

const collator = new Intl.Collator(locale);

export const compareNames = (left: string, right: string) => collator.compare(left, right);

interface Named {
  readonly name: string;
}

const byName = Order.make<Named>((left, right) =>
  Order.Number(compareNames(left.name, right.name), 0),
);

export const sortedByName = <A extends Named>(items: globalThis.Iterable<A>): globalThis.Array<A> =>
  Array.sort(items, byName);
