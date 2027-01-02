import type { MediaKind } from "@cs-grenade/contracts/media";
import type { PGlite } from "@electric-sql/pglite";

export const makeMediaFixtures = (client: PGlite) => {
  let sequence = 0;
  const nextMediaId = () =>
    `00000000-0000-4000-8000-${(++sequence).toString(16).padStart(12, "0")}`;
  const pending: { readonly id: string; readonly kind: MediaKind }[] = [];
  const upload = (kind: MediaKind) => {
    const id = nextMediaId();
    pending.push({ id, kind });

    return id;
  };
  const uploadAs = async (userId: string) => {
    for (const { id, kind } of pending) {
      await client.query(`insert into media (id,kind,uploaded_by_id) values ($1,$2,$3)`, [
        id,
        kind,
        userId,
      ]);
    }

    pending.length = 0;
  };
  const attached = async (mediaId: string) => {
    const { rows } = await client.query<{ attached_at: Date | null }>(
      `select attached_at from media where id = $1`,
      [mediaId],
    );

    return rows[0]?.attached_at != null;
  };

  return { upload, uploadAs, attached, nextMediaId };
};
