export const roleNamed = ({
  id,
  name,
  rank,
}: {
  readonly id: string;
  readonly name: string;
  readonly rank: number;
}) => ({ id, name, color: null, rank, updatedAt: null, rolePermissions: [] });
