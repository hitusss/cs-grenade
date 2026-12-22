const prefix = "#grenade-lineup-";

const urlOf = (id: string) =>
  prefix + encodeURIComponent(id).replaceAll("(", "%28").replaceAll(")", "%29");

export const grenadeLineupLinks = { prefix, urlOf };
