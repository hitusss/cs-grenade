export function NoMapAccess() {
  return (
    <div className="flex flex-col gap-1">
      <h1 className="text-2xl font-bold">Maps</h1>
      <p className="text-sm text-muted-foreground">You don’t have permission to view Maps.</p>
    </div>
  );
}
