export const initialVersion = 1;

export const versionOf = ({ version }: { readonly version: number | null }) =>
  version ?? initialVersion;
