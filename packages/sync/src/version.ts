import { initialVersion } from "@cs-grenade/contracts/version";

export const versionOf = ({ version }: { readonly version: number | null }) =>
  version ?? initialVersion;
