import type { QueryResultDetails } from "@rocicorp/zero";

export const isConfirmed = ({ type }: QueryResultDetails) =>
  type === "complete" || type === "cached";
