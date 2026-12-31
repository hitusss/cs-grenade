import { MediaId } from "@cs-grenade/contracts/media";

export const mediaId = (n: number) =>
  MediaId.make(`00000000-0000-4000-8000-${globalThis.String(n).padStart(12, "0")}`);
