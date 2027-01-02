import type { ReactNode } from "react";
import type { CurrentTactic } from "./tactic-form";

import { Data } from "effect";

export type OpenedTactic = Data.TaggedEnum<{
  New: {};
  Loading: { readonly notice: ReactNode };
  Saved: { readonly tactic: CurrentTactic; readonly onDelete: () => void };
  Deleted: { readonly notice: ReactNode };
}>;

export const OpenedTactic = Data.taggedEnum<OpenedTactic>();
