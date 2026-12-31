export const matchesMention = (
  { name, detail }: { readonly name: string; readonly detail: string },
  search: string,
) => `${name} ${detail}`.toLowerCase().includes(search.trim().toLowerCase());
