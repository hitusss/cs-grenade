export const createZeroTables = `
  create schema zero_0;
  create table zero_0.clients (
    "clientGroupID" text, "clientID" text, "lastMutationID" bigint,
    primary key ("clientGroupID", "clientID")
  );
  create table zero_0.mutations (
    "clientGroupID" text, "clientID" text, "mutationID" bigint, "result" json
  );`;
