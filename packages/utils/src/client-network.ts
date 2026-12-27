import { Array, pipe, String } from "effect";

export const clientAddressHeader = "cf-connecting-ip";

const groupCount = 8;
const networkGroupCount = 4;

const groupsOf = (part: string) =>
  pipe(
    part.split(":"),
    Array.filter(String.isNonEmpty),
    Array.map((group) => group.toLowerCase().replace(/^0+(?=.)/, "")),
  );

export const clientNetworkOf = (address: string): string => {
  if (!address.includes(":")) {
    return address;
  }

  const [start = "", end = ""] = address.split("::");
  const startGroups = groupsOf(start);
  const endGroups = groupsOf(end);
  const omitted = Math.max(0, groupCount - startGroups.length - endGroups.length);
  const groups = [...startGroups, ...globalThis.Array<string>(omitted).fill("0"), ...endGroups];

  return `${pipe(groups, Array.take(networkGroupCount), Array.join(":"))}::/64`;
};
