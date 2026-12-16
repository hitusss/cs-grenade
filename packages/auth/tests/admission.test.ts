import type { Admission } from "@cs-grenade/contracts/auth";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";

import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from "vite-plus/test";

import { relations } from "@cs-grenade/db/relations";

import { createAuth } from "../src/index.ts";

const baseURL = "https://team.example.test";
const ownerSetupToken = "test-only-setup-token";
const client = new PGlite();
const database = drizzle({ client, relations });
const auth = createAuth({
  database: database as unknown as NodePgDatabase<typeof relations>,
  baseURL,
  secret: "test-only-secret-851e15991b61d110fbcbdebfc3d2d269",
  ownerSetupToken,
  discord: { clientId: "discord-test-client", clientSecret: "discord-test-secret" },
});

const rows = async (query: string) => (await client.query(query)).rows;

const discordIds = new Map<string, string>();
const discordIdOf = (name: string) => {
  const id = discordIds.get(name) ?? String(1_000_000_000_000_000n + BigInt(discordIds.size));
  discordIds.set(name, id);
  return id;
};

const discordUser = (name: string) => {
  const id = discordIdOf(name);
  const realFetch = globalThis.fetch;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url.startsWith("https://discord.com/api/oauth2/token")) {
      return Response.json({ access_token: `token-${id}`, token_type: "Bearer", expires_in: 600 });
    }
    if (decodeURIComponent(url).startsWith("https://discord.com/api/users/@me")) {
      return Response.json({
        id,
        username: name,
        global_name: name,
        email: `${name}@discord.test`,
        verified: true,
        avatar: null,
        discriminator: "0",
      });
    }
    return realFetch(input, init);
  });
};

const joinAs = async (name: string, admission: Admission): Promise<URL> => {
  discordUser(name);
  const signIn = await auth.handler(
    new Request(`${baseURL}/api/auth/sign-in/social`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: baseURL },
      body: JSON.stringify({
        provider: "discord",
        requestSignUp: true,
        additionalData: { admission },
        callbackURL: "/",
        errorCallbackURL: "/failed",
      }),
    }),
  );
  const { url } = (await signIn.json()) as { url: string };
  const state = new URL(url).searchParams.get("state") ?? "";
  const cookie = signIn.headers
    .getSetCookie()
    .map((header) => header.split(";")[0])
    .join("; ");
  const callback = await auth.handler(
    new Request(`${baseURL}/api/auth/callback/discord?code=code&state=${state}`, {
      headers: { cookie },
    }),
  );
  return new URL(callback.headers.get("location") ?? "", baseURL);
};

const failAccountInsertFor = (name: string) =>
  client.exec(`
    create or replace function fail_account() returns trigger as $$
    begin raise exception 'account insert failed'; end $$ language plpgsql;
    create trigger fail_account before insert on account
      for each row when (new.account_id = '${discordIdOf(name)}') execute function fail_account();
  `);

beforeAll(async () => {
  await migrate(database, {
    migrationsFolder: fileURLToPath(new URL("../../db/migrations", import.meta.url)),
  });
});

afterEach(async () => {
  vi.restoreAllMocks();
  await client.exec(`drop trigger if exists fail_account on account`);
});

afterAll(() => client.close());

const setup: Admission = { kind: "setup", token: ownerSetupToken };
const inviteOf = (inviteId: string): Admission => ({ kind: "invite", inviteId });

describe("claiming Ownership", () => {
  test("an invalid setup token refuses signup before writing anything", async () => {
    const redirect = await joinAs("refused", { kind: "setup", token: "wrong" });
    expect(redirect.searchParams.get("error")).toBe("SETUP_TOKEN_INVALID");
    expect(await rows(`select * from instance`)).toEqual([]);
    expect(await rows(`select * from "user"`)).toEqual([]);
  });

  test("a failed account insert leaves setup unclaimed", async () => {
    await failAccountInsertFor("ghost");
    const redirect = await joinAs("ghost", setup);
    expect(redirect.searchParams.get("error")).toBe("unable_to_create_user");
    expect(await rows(`select * from instance`)).toEqual([]);
    expect(await rows(`select * from "user"`)).toEqual([]);
  });

  test("the setup link makes its holder the Owner", async () => {
    const redirect = await joinAs("owner", setup);
    expect(redirect.pathname).toBe("/");
    expect(await rows(`select u.name from instance i join "user" u on u.id = i.owner_id`)).toEqual([
      { name: "owner" },
    ]);
  });
});

describe("redeeming Invites", () => {
  const ownerId = async () =>
    (await client.query<{ owner_id: string }>(`select owner_id from instance`)).rows[0]?.owner_id ??
    "";

  beforeAll(async () => {
    await client.exec(`
      insert into "user" (id, name, email) values ('mod', 'Mod', 'mod@test');
      insert into role (id, name, rank) values ('mods', 'Mods', 2), ('players', 'Players', 1);
      insert into role_permission (role_id, permission) values
        ('mods', 'invite.create'), ('mods', 'member.update');
      insert into member_role (user_id, role_id) values ('mod', 'mods');
    `);
  });

  const createInvite = async (id: string, createdById: string, roleIds: Array<string>) => {
    await client.query(`insert into invite (id, created_by_id) values ($1, $2)`, [id, createdById]);
    for (const roleId of roleIds) {
      await client.query(`insert into invite_role (invite_id, role_id) values ($1, $2)`, [
        id,
        roleId,
      ]);
    }
  };

  test("a malformed Invite ID is refused before signup", async () => {
    const redirect = await joinAs("malformed", inviteOf("too-short"));
    expect(redirect.searchParams.get("error")).toBe("INVITE_INVALID");
    expect(await rows(`select id from "user" where name = 'malformed'`)).toEqual([]);
  });

  test("a failed account insert leaves the Invite usable", async () => {
    await createInvite("survives-failed-insert", await ownerId(), ["players"]);
    await failAccountInsertFor("unlucky");
    const redirect = await joinAs("unlucky", inviteOf("survives-failed-insert"));
    expect(redirect.searchParams.get("error")).toBe("unable_to_create_user");
    expect(await rows(`select id from invite where id = 'survives-failed-insert'`)).toHaveLength(1);
    expect(
      await rows(`select role_id from invite_role where invite_id = 'survives-failed-insert'`),
    ).toEqual([{ role_id: "players" }]);
    expect(await rows(`select id from "user" where name = 'unlucky'`)).toEqual([]);
  });

  test("an Invite admits once and grants its Roles", async () => {
    await createInvite("single-use-invite-from-mod", "mod", ["players"]);
    expect((await joinAs("pat", inviteOf("single-use-invite-from-mod"))).pathname).toBe("/");
    expect(
      await rows(`select mr.role_id from member_role mr join "user" u on u.id = mr.user_id
        where u.name = 'pat'`),
    ).toEqual([{ role_id: "players" }]);
    const again = await joinAs("sam", inviteOf("single-use-invite-from-mod"));
    expect(again.searchParams.get("error")).toBe("INVITE_INVALID");
  });

  test("removing a Member deletes their Invites", async () => {
    await client.exec(`insert into "user" (id, name, email) values ('gone', 'Gone', 'gone@test');
      insert into member_role (user_id, role_id) values ('gone', 'mods')`);
    await createInvite("invite-from-removed-member", "gone", []);
    await client.exec(`delete from "user" where id = 'gone'`);
    const redirect = await joinAs("late", inviteOf("invite-from-removed-member"));
    expect(redirect.searchParams.get("error")).toBe("INVITE_INVALID");
  });

  test("an Invite stops working once its creator could no longer create it", async () => {
    await createInvite("invite-before-demotion", "mod", ["players"]);
    await client.exec(
      `delete from role_permission where role_id = 'mods' and permission = 'member.update'`,
    );
    const redirect = await joinAs("hopeful", inviteOf("invite-before-demotion"));
    expect(redirect.searchParams.get("error")).toBe("INVITE_INVALID");
    expect(await rows(`select id from invite where id = 'invite-before-demotion'`)).toHaveLength(1);
    expect(await rows(`select id from "user" where name = 'hopeful'`)).toEqual([]);
  });
});
