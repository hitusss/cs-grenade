import type { QueryResultDetails } from "@rocicorp/zero";

export const isComplete = ({ type }: QueryResultDetails) => type === "complete";
