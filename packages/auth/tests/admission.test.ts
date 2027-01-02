import type { NodePgDatabase } from "drizzle-orm/node-postgres";

import { createHash } from "node:crypto";
import { drizzle } from "drizzle-orm/pglite";
import { Array, Option } from "effect";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vite-plus/test";

import { Admission } from "@cs-grenade/contracts/auth";
import { relations } from "@cs-grenade/db/relations";
import { migratedPGlite } from "@cs-grenade/db/testing";
import { errorCodeOf } from "@cs-grenade/observability/error-code";

import { createAuth } from "../src/index.ts";
import { authOptions, discordIdOf, discordSignup, mockDiscord } from "./discord-signup.ts";

const client = migratedPGlite();
const database = drizzle({ client, relations });

const reportError = vi.fn();

const auth = createAuth({
  onError: reportError,
  database: database as unknown as NodePgDatabase<typeof relations>,
  ...authOptions,
});

const rows = async (query: string) => (await client.query(query)).rows;

const joinAs = discordSignup(auth);
beforeEach(mockDiscord);

const failAccountInsertFor = (name: string) =>
  client.exec(`
    create or replace function fail_account() returns trigger as $$
    begin raise exception 'account insert failed'; end $$ language plpgsql;
    create trigger fail_account before insert on account
      for each row when (new.account_id = '${discordIdOf(name)}') execute function fail_account();
  `);

afterEach(async () => {
  vi.restoreAllMocks();
  await client.exec(`drop trigger if exists fail_account on account`);
});

afterAll(() => client.close());

const setup = Admission.cases.setup.make({ token: authOptions.ownerSetupToken });
const invalidSetup = Admission.cases.setup.make({ token: "wrong" });

const secretOf = (inviteId: string) => `secret-of-${inviteId}`;
const inviteOf = (secret: string) => Admission.cases.invite.make({ secret });

describe("claiming Ownership", () => {
  test("an incomplete Setup request is not reported as a missing Invite", async () => {
    const redirect = await joinAs("incomplete", { kind: "setup" });
    expect(redirect.searchParams.get("error")).toBe("ADMISSION_INVALID");
    expect(redirect.searchParams.has("error_description")).toBe(false);
    expect(await rows('select * from "user"')).toEqual([]);
  });

  test("an invalid setup token refuses signup before writing anything", async () => {
    const redirect = await joinAs("refused", invalidSetup);
    expect(redirect.searchParams.get("error")).toBe("SETUP_TOKEN_INVALID");
    expect(redirect.searchParams.has("error_description")).toBe(false);
    expect(await rows(`select * from instance`)).toEqual([]);
    expect(await rows(`select * from "user"`)).toEqual([]);
  });

  test("a failed account insert is reported with its cause and leaves Setup unclaimed", async () => {
    await failAccountInsertFor("ghost");
    const redirect = await joinAs("ghost", setup);
    expect(redirect.searchParams.get("error")).toBe("unable_to_create_user");
    const reportedCodes = Array.map(reportError.mock.calls, ([error]) => errorCodeOf(error));
    expect(reportedCodes).toContainEqual(Option.some("P0001"));
    expect(await rows(`select * from instance`)).toEqual([]);
    expect(await rows(`select * from "user"`)).toEqual([]);
  });

  test("signing in never makes anyone a Member, even with a usable setup link", async () => {
    const redirect = await joinAs("stranger", setup, { requestSignUp: false });
    expect(redirect.searchParams.get("error")).toBe("signup_disabled");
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

  const createInvite = async (
    id: string,
    {
      createdById,
      roleIds,
    }: { readonly createdById: string; readonly roleIds: ReadonlyArray<string> },
  ) => {
    await client.query(`insert into invite (id, secret_hash, created_by_id) values ($1, $2, $3)`, [
      id,
      createHash("sha256").update(secretOf(id)).digest("hex"),
      createdById,
    ]);
    for (const roleId of roleIds) {
      await client.query(`insert into invite_role (invite_id, role_id) values ($1, $2)`, [
        id,
        roleId,
      ]);
    }
  };

  test("a malformed Invite link is refused before signup", async () => {
    const redirect = await joinAs("malformed", inviteOf("too-short"));
    expect(redirect.searchParams.get("error")).toBe("INVITE_INVALID");
    expect(await rows(`select id from "user" where name = 'malformed'`)).toEqual([]);
  });

  test("a failed account insert leaves the Invite usable", async () => {
    await createInvite("survives-failed-insert", {
      createdById: await ownerId(),
      roleIds: ["players"],
    });
    await failAccountInsertFor("unlucky");
    const redirect = await joinAs("unlucky", inviteOf(secretOf("survives-failed-insert")));
    expect(redirect.searchParams.get("error")).toBe("unable_to_create_user");
    expect(await rows(`select id from invite where id = 'survives-failed-insert'`)).toHaveLength(1);
    expect(
      await rows(`select role_id from invite_role where invite_id = 'survives-failed-insert'`),
    ).toEqual([{ role_id: "players" }]);
    expect(await rows(`select id from "user" where name = 'unlucky'`)).toEqual([]);
  });

  test("an Invite admits once and grants its Roles", async () => {
    await createInvite("single-use-invite-from-mod", { createdById: "mod", roleIds: ["players"] });
    expect((await joinAs("pat", inviteOf(secretOf("single-use-invite-from-mod")))).pathname).toBe(
      "/",
    );
    expect(
      await rows(`select mr.role_id from member_role mr join "user" u on u.id = mr.user_id
        where u.name = 'pat'`),
    ).toEqual([{ role_id: "players" }]);
    const again = await joinAs("sam", inviteOf(secretOf("single-use-invite-from-mod")));
    expect(again.searchParams.get("error")).toBe("INVITE_INVALID");
  });

  test("the ID shown in the Invites list does not let anyone join", async () => {
    await createInvite("listed-invite-seen-by-members", {
      createdById: "mod",
      roleIds: ["players"],
    });
    const redirect = await joinAs("snoop", inviteOf("listed-invite-seen-by-members"));
    expect(redirect.searchParams.get("error")).toBe("INVITE_INVALID");
    expect(await rows(`select id from "user" where name = 'snoop'`)).toEqual([]);
  });

  test("removing a Member deletes their Invites", async () => {
    await client.exec(`insert into "user" (id, name, email) values ('gone', 'Gone', 'gone@test');
      insert into member_role (user_id, role_id) values ('gone', 'mods')`);
    await createInvite("invite-from-removed-member", { createdById: "gone", roleIds: [] });
    await client.exec(`delete from "user" where id = 'gone'`);
    const redirect = await joinAs("late", inviteOf(secretOf("invite-from-removed-member")));
    expect(redirect.searchParams.get("error")).toBe("INVITE_INVALID");
  });

  test("an Invite stops working once its creator could no longer create it", async () => {
    await createInvite("invite-before-demotion", { createdById: "mod", roleIds: ["players"] });
    await client.exec(
      `delete from role_permission where role_id = 'mods' and permission = 'member.update'`,
    );
    const redirect = await joinAs("hopeful", inviteOf(secretOf("invite-before-demotion")));
    expect(redirect.searchParams.get("error")).toBe("INVITE_INVALID");
    expect(await rows(`select id from invite where id = 'invite-before-demotion'`)).toHaveLength(1);
    expect(await rows(`select id from "user" where name = 'hopeful'`)).toEqual([]);
  });
});
