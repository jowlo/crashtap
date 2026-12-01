#!/usr/bin/env node
import { execFile as execFileCallback } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs, promisify } from "node:util";
import { origin, readRiders } from "../lib/riders.js";
import { hashSecret, randomToken, TAG_TOKEN } from "../lib/profile.js";

const execFile = promisify(execFileCallback);
const root = fileURLToPath(new URL("../", import.meta.url));
const HELP = `CrashTap D1 administration (local by default; --remote changes production)

  npm run admin -- migrate [--remote]
  npm run users -- add [--days 7] [--base-url URL] [--remote]
  npm run admin -- invite [--days 7] [--base-url URL] [--remote]
  npm run users -- add --durable [--base-url URL] [--remote]
  npm run admin -- list-invites [--remote]
  npm run admin -- revoke-invite INVITE_ID --yes [--remote]
  npm run admin -- list [--remote]
  npm run admin -- edit-link TAG_TOKEN --yes [--base-url URL] [--remote]
  npm run admin -- remove TAG_TOKEN --yes [--remote]
  npm run admin -- import --file data/riders.json --yes [--base-url URL] [--remote]

Set CRASHTAP_BASE_URL instead of --base-url. Local links default to
http://127.0.0.1:8787; remote links require your final HTTPS origin.
CYCLESOS_BASE_URL remains supported for existing installations.
Invitation/edit-link output contains credentials. Do not share terminal logs.
edit-link replaces only the editing credential, never the public tag URL.
import preserves legacy public tokens and skips existing tags without changes.
--durable makes signup reusable with no expiry until revoked; it cannot use --days.
list-invites shows non-secret IDs, never signup links. Revocation only stops new signups.
`;

const literal = (value) => `'${String(value).replaceAll("'", "''")}'`;

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      "base-url": { type: "string" },
      days: { type: "string" },
      durable: { type: "boolean" },
      file: { type: "string" },
      remote: { type: "boolean" },
      local: { type: "boolean" },
      yes: { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help || !positionals.length) {
    console.log(HELP);
    return;
  }
  const [command, token] = positionals;
  const allowed = {
    migrate: [],
    invite: ["days", "durable", "base-url"],
    add: ["days", "durable", "base-url"],
    "list-invites": [],
    "revoke-invite": ["yes"],
    list: [],
    "edit-link": ["yes", "base-url"],
    remove: ["yes"],
    import: ["yes", "file", "base-url"],
  };
  if (!Object.hasOwn(allowed, command))
    throw new Error("Unknown command. Use --help.");
  if (
    Object.keys(values).some(
      (key) => !["local", "remote", ...allowed[command]].includes(key),
    )
  )
    throw new Error("Unsupported option. Use --help.");
  if (values.local && values.remote)
    throw new Error("Choose either --local or --remote.");
  const needsTag = ["edit-link", "remove"].includes(command);
  const needsInvite = command === "revoke-invite";
  if (
    positionals.length !== (needsTag || needsInvite ? 2 : 1) ||
    (needsTag && !TAG_TOKEN.test(token)) ||
    (needsInvite && !/^[a-f0-9]{64}$/.test(token))
  )
    throw new Error("Unexpected or invalid arguments. Use --help.");
  if (
    ["edit-link", "remove", "import", "revoke-invite"].includes(command) &&
    !values.yes
  )
    throw new Error("Re-run with --yes to confirm this database change.");

  const target = values.remote ? "--remote" : "--local";
  const needsBase = ["invite", "add", "edit-link", "import"].includes(command);
  const base = needsBase
    ? origin(
        values["base-url"] ??
          process.env.CRASHTAP_BASE_URL ??
          process.env.CYCLESOS_BASE_URL ??
          (values.remote ? undefined : "http://127.0.0.1:8787"),
        { local: !values.remote },
      )
    : undefined;

  async function wrangler(args, sql) {
    const directory = await mkdtemp(join(tmpdir(), "crashtap-admin-"));
    try {
      if (sql)
        await writeFile(join(directory, "command.sql"), sql, { mode: 0o600 });
      const { stdout } = await execFile(
        process.execPath,
        [
          join(root, "node_modules/wrangler/bin/wrangler.js"),
          ...args,
          target,
          ...(sql ? ["--file", join(directory, "command.sql")] : []),
        ],
        {
          cwd: root,
          timeout: 180000,
          maxBuffer: 16 * 1024 * 1024,
          env: {
            ...process.env,
            WRANGLER_SEND_METRICS: "false",
            WRANGLER_LOG_PATH: join(directory, "wrangler.log"),
          },
        },
      );
      return stdout;
    } catch (error) {
      throw new Error(
        `D1 command failed (exit ${error.code ?? "unknown"}). Check the DB binding, migrations and Cloudflare credentials. Changes may have partly applied; inspect with list. Reproduce with fictional data for diagnostics.`,
      );
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }
  const write = (sql) =>
    wrangler(["d1", "execute", "DB", "--json", "--yes"], sql);
  async function query(sql) {
    const result = JSON.parse(
      await wrangler(["d1", "execute", "DB", "--json", "--command", sql]),
    );
    return result.flatMap((statement) => statement.results);
  }
  console.log(
    `Database: ${values.remote ? "REMOTE (changes are live immediately)" : "LOCAL ONLY (not deployed)"}`,
  );
  if (command === "migrate") {
    await wrangler(["d1", "migrations", "apply", "DB", "--force"]);
    console.log("Migrations applied.");
  } else if (command === "invite" || command === "add") {
    if (values.durable && values.days !== undefined)
      throw new Error("--durable cannot be combined with --days.");
    const days = Number(values.days ?? 7);
    if (!Number.isInteger(days) || days < 1 || days > 365)
      throw new Error("--days must be an integer from 1 to 365.");
    const invite = randomToken(32);
    const id = await hashSecret(invite);
    const expires = values.durable
      ? null
      : Math.floor(Date.now() / 1000) + days * 86400;
    await write(
      `INSERT INTO invites (token_hash, expires_at, reusable) VALUES (${literal(id)}, ${expires ?? "NULL"}, ${values.durable ? 1 : 0});`,
    );
    console.log(`Invitation: ${base}/c/${invite}`);
    console.log(`Invitation ID: ${id}`);
    console.log(
      values.durable
        ? "Reusable; no expiry until revoked. Anyone with this link can create new profiles. Share only with intended users."
        : `Single use; expires ${new Date(expires * 1000).toISOString()}. Send privately to the new tag owner.`,
    );
  } else if (command === "list-invites") {
    const invites = await query(
      "SELECT token_hash, expires_at, consumed_at, reusable, revoked_at FROM invites ORDER BY token_hash",
    );
    const now = Math.floor(Date.now() / 1000);
    for (const invite of invites) {
      const status =
        invite.revoked_at !== null
          ? "revoked"
          : invite.consumed_at !== null
            ? "used"
            : invite.expires_at !== null && invite.expires_at <= now
              ? "expired"
              : "active";
      console.log(
        `${invite.token_hash}\t${invite.reusable ? "durable" : "single-use"}\t${status}\texpires ${invite.expires_at === null ? "never" : new Date(invite.expires_at * 1000).toISOString()}`,
      );
    }
    console.log(
      `${invites.length} invitation(s). Non-secret IDs only; signup tokens cannot be recovered.`,
    );
  } else if (command === "revoke-invite") {
    if (
      !(
        await query(
          `SELECT token_hash FROM invites WHERE token_hash = ${literal(token)}`,
        )
      ).length
    )
      throw new Error("Invitation not found.");
    await write(
      `UPDATE invites SET revoked_at = COALESCE(revoked_at, ${Math.floor(Date.now() / 1000)}) WHERE token_hash = ${literal(token)};`,
    );
    console.log(
      "Invitation revoked. New signups are blocked; existing profiles and their edit links are unchanged.",
    );
  } else if (command === "list") {
    const tags = await query(
      "SELECT token, updated_at FROM tags ORDER BY created_at, token",
    );
    for (const tag of tags)
      console.log(
        `${tag.token}\tupdated ${new Date(tag.updated_at * 1000).toISOString()}`,
      );
    console.log(
      `${tags.length} tag(s). Medical information and edit credentials omitted.`,
    );
  } else if (command === "edit-link") {
    const secret = randomToken(32);
    const hash = await hashSecret(secret);
    await write(
      `UPDATE tags SET edit_hash = ${literal(hash)} WHERE token = ${literal(token)};`,
    );
    if (
      !(
        await query(
          `SELECT token FROM tags WHERE token = ${literal(token)} AND edit_hash = ${literal(hash)}`,
        )
      ).length
    )
      throw new Error("Tag not found; no edit link issued.");
    console.log(`Private edit link: ${base}/m/${token}#${secret}`);
    console.log(
      "Previous edit links no longer work. The public URL is unchanged. Save this complete link securely.",
    );
  } else if (command === "remove") {
    if (
      !(await query(`SELECT token FROM tags WHERE token = ${literal(token)}`))
        .length
    )
      throw new Error("Tag not found.");
    await write(`DELETE FROM tags WHERE token = ${literal(token)};`);
    console.log(
      "Tag removed. Previously opened emergency pages may remain cached for ten minutes; saved copies cannot be recalled.",
    );
  } else {
    if (!values.file)
      throw new Error("Supply --file data/riders.json for the legacy import.");
    const riders = await readRiders(values.file);
    const existing = new Set(
      (await query("SELECT token FROM tags")).map((tag) => tag.token),
    );
    const additions = [];
    for (const { id, token: legacyToken, ...profile } of riders) {
      if (existing.has(legacyToken)) continue;
      const secret = randomToken(32);
      additions.push({
        token: legacyToken,
        profile,
        secret,
        hash: await hashSecret(secret),
      });
    }
    const now = Math.floor(Date.now() / 1000);
    if (additions.length) {
      await write(
        additions
          .map(
            (tag) =>
              `INSERT INTO tags (token, edit_hash, profile_json, created_at, updated_at) VALUES (${literal(tag.token)}, ${literal(tag.hash)}, ${literal(JSON.stringify(tag.profile))}, ${now}, ${now}) ON CONFLICT(token) DO NOTHING;`,
          )
          .join("\n"),
      );
    }
    const stored = new Map(
      (await query("SELECT token, edit_hash FROM tags")).map((tag) => [
        tag.token,
        tag.edit_hash,
      ]),
    );
    let imported = 0;
    for (const tag of additions) {
      if (stored.get(tag.token) !== tag.hash) continue;
      console.log(`Private edit link: ${base}/m/${tag.token}#${tag.secret}`);
      imported++;
    }
    console.log(
      `Imported ${imported} tag(s); skipped ${riders.length - imported} existing tag(s). Legacy public URLs are unchanged. Save the private edit links; the source JSON was not modified.`,
    );
  }
}

main().catch((error) => {
  console.error(`Error: ${error.message}`);
  process.exitCode = 1;
});
