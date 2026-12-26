import { Array, Result, Schema } from "effect";

const maxQueryLength = 512;
const maxQueriesPerBatch = 1000;

export const RequestedQuery = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  args: Schema.Array(Schema.Json),
});
export type RequestedQuery = typeof RequestedQuery.Type;

const refusalOf = ({ id, name }: RequestedQuery, message: string) => ({
  error: "app" as const,
  id,
  name,
  message,
});

export const applyQueryLimits = (queries: ReadonlyArray<RequestedQuery>) => {
  const [accepted, refused] = Array.partition(queries, (query, index) => {
    if (index >= maxQueriesPerBatch) {
      return Result.fail(
        refusalOf(
          query,
          "The query was refused because too many are open. Close other CS-Grenade tabs and reload.",
        ),
      );
    }

    if (JSON.stringify(query).length > maxQueryLength) {
      return Result.fail(
        refusalOf(query, "The query was refused because it is too large. Reload CS-Grenade."),
      );
    }

    return Result.succeed(query);
  });

  return { accepted, refused };
};
