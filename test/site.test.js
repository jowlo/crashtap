import assert from "node:assert/strict";
import { spawn, execFile as execFileCallback } from "node:child_process";
import { once } from "node:events";
import {
  cp,
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import test from "node:test";
import { verifySite } from "../lib/verify.js";
import { newRider } from "../lib/riders.js";
import { hashSecret, randomToken } from "../lib/profile.js";
import { emergencyPage } from "../lib/render.js";
import { chromium } from "@playwright/test";
import {
  generateKey,
  encryptProfile,
  decryptProfile,
} from "../src/browser/crypto.js";

const execFile = promisify(execFileCallback);
const root = fileURLToPath(new URL("../", import.meta.url));
const fakeProfile = {
  name: '<img src=x onerror="alert(1)"> & Test Rider',
  birthYear: 1990,
  bloodType: "O+",
  allergies: ['<script>alert("allergy")</script>'],
  medications: ["None known"],
  conditions: ["Unknown"],
  contacts: [
    { name: "Contact <One>", relationship: "Friend", phone: "+44 7700 900001" },
    { name: "Contact Two", relationship: "Sibling", phone: "+44 7700 900002" },
  ],
};

test("emergency services heading appears inside contacts, before phone numbers", () => {
  const html = emergencyPage(fakeProfile, "example");
  const notice =
    '<h3 class="emergency-notice">In an emergency, call your local emergency services first.</h3>';
  const contacts = html.match(
    /<section class="info-card"><header class="card-header"><h2>Emergency contacts<\/h2>[\s\S]*?<\/section>/,
  )?.[0];
  assert.ok(contacts);
  assert.ok(contacts.includes(notice));
  assert.ok(
    contacts.indexOf(notice) < contacts.indexOf('<article class="contact">'),
  );
  assert.ok(html.indexOf("<h1>") < html.indexOf(notice));
  assert.equal((html.match(/class="emergency-notice"/g) ?? []).length, 1);
  assert.deepEqual(
    [...html.matchAll(/href="tel:([^"]+)"/g)].map((match) => match[1]),
    ["+447700900001", "+447700900002"],
  );
  assert.ok(!/<script\b/.test(html));
});

test("emergency services heading stays visible without emergency contacts", () => {
  const html = emergencyPage({ ...fakeProfile, contacts: [] }, "example");
  const notice =
    '<h2 class="emergency-notice">In an emergency, call your local emergency services first.</h2>';
  assert.ok(html.includes(notice));
  assert.ok(html.indexOf("<h1>") < html.indexOf(notice));
  assert.ok(html.indexOf(notice) < html.indexOf("<h2>Allergies</h2>"));
  assert.equal((html.match(/class="emergency-notice"/g) ?? []).length, 1);
  assert.ok(!html.includes("<h2>Emergency contacts</h2>"));
});

async function workspace() {
  const directory = await mkdtemp(join(tmpdir(), "crashtap-site-"));
  for (const path of [
    "package.json",
    "LICENSE",
    "wrangler.jsonc",
    "graphics",
    "src",
    "lib",
    "scripts",
    "bin",
    "migrations",
  ]) {
    await cp(join(root, path), join(directory, path), { recursive: true });
  }
  await symlink(
    join(root, "node_modules"),
    join(directory, "node_modules"),
    "dir",
  );
  return directory;
}

function run(directory, script, args = [], env = {}) {
  return execFile(process.execPath, [script, ...args], {
    cwd: directory,
    timeout: 90000,
    env: {
      ...process.env,
      CRASHTAP_BASE_URL: "",
      CYCLESOS_BASE_URL: "",
      ...env,
      WRANGLER_SEND_METRICS: "false",
    },
  });
}

async function sql(directory, command) {
  const result = await run(directory, "node_modules/wrangler/bin/wrangler.js", [
    "d1",
    "execute",
    "DB",
    "--local",
    "--json",
    "--command",
    command,
  ]);
  return JSON.parse(result.stdout).flatMap((entry) => entry.results);
}

test(
  "CLI lifecycle, escaped runtime pages, clean asset builds and fail-closed output",
  { timeout: 180000 },
  async () => {
    const directory = await workspace();
    const data = join(directory, "data", "riders.json");
    try {
      const configFile = join(directory, "wrangler.jsonc");
      const config = await readFile(configFile, "utf8");
      await writeFile(
        configFile,
        config.replaceAll('"crashtap"', '"cyclesos"'),
      );
      await mkdir(join(directory, "data"), { mode: 0o700 });
      const rider = newRider(fakeProfile);
      const source = JSON.stringify([rider]);
      await writeFile(data, source, { mode: 0o600 });
      await rm(join(directory, "migrations", "0002_durable_invites.sql"));
      await run(directory, "bin/admin.js", ["migrate"]);
      const legacyInviteHash = await hashSecret(randomToken(32));
      const legacyExpiry = Math.floor(Date.now() / 1000) + 86400;
      await sql(
        directory,
        `INSERT INTO invites (token_hash, expires_at, consumed_at, tag_token)
        VALUES ('${legacyInviteHash}', ${legacyExpiry}, 123, '${rider.token}')`,
      );
      const importArgs = [
        "import",
        "--file",
        data,
        "--yes",
        "--base-url",
        "https://ice.example.com",
      ];
      const added = await run(directory, "bin/admin.js", importArgs);
      const secret = added.stdout.match(/#([A-Za-z0-9_-]{43})/)[1];
      await writeFile(configFile, config);
      await cp(
        join(root, "migrations", "0002_durable_invites.sql"),
        join(directory, "migrations", "0002_durable_invites.sql"),
      );
      await run(directory, "bin/admin.js", ["migrate"]);
      assert.deepEqual(await sql(directory, "SELECT * FROM invites"), [
        {
          token_hash: legacyInviteHash,
          expires_at: legacyExpiry,
          consumed_at: 123,
          tag_token: rider.token,
          reusable: 0,
          revoked_at: null,
        },
      ]);
      assert.ok(
        added.stdout.includes(`https://ice.example.com/m/${rider.token}#`),
      );
      assert.equal((await stat(data)).mode & 0o777, 0o600);
      assert.equal(await readFile(data, "utf8"), source);
      const [stored] = await sql(
        directory,
        "SELECT token, edit_hash, profile_json FROM tags",
      );
      assert.equal(stored.token, rider.token);
      assert.equal(stored.edit_hash, await hashSecret(secret));
      assert.deepEqual(JSON.parse(stored.profile_json), fakeProfile);
      const envInvite = await run(directory, "bin/admin.js", ["invite"], {
        CRASHTAP_BASE_URL: "https://new.example.com",
        CYCLESOS_BASE_URL: "https://legacy.example.com",
      });
      assert.match(
        envInvite.stdout,
        /Invitation: https:\/\/new\.example\.com\/c\//,
      );
      const legacyEnvInvite = await run(directory, "bin/admin.js", ["invite"], {
        CRASHTAP_BASE_URL: undefined,
        CYCLESOS_BASE_URL: "https://legacy.example.com",
      });
      assert.match(
        legacyEnvInvite.stdout,
        /Invitation: https:\/\/legacy\.example\.com\/c\//,
      );
      const duplicate = await run(directory, "bin/admin.js", importArgs);
      assert.match(duplicate.stdout, /Imported 0 tag/);
      assert.ok(!duplicate.stdout.includes("#"));
      const listed = await run(directory, "bin/admin.js", ["list"]);
      assert.ok(listed.stdout.includes(rider.token));
      assert.ok(!listed.stdout.includes(secret));
      assert.ok(!listed.stdout.includes(rider.contacts[0].phone));
      await assert.rejects(
        run(directory, "bin/admin.js", ["remove", rider.token]),
      );
      await assert.rejects(
        run(directory, "bin/admin.js", ["edit-link", rider.token]),
      );
      await mkdir(join(directory, "dist", "r"), { recursive: true });
      await writeFile(
        join(directory, "dist", "r", "obsolete.html"),
        "Private obsolete content",
      );
      const built = await run(directory, "scripts/build.js");
      assert.ok(
        !`${built.stdout}${built.stderr}`.includes(rider.token),
        "Build must not log token filenames",
      );
      const html = emergencyPage(JSON.parse(stored.profile_json), rider.token);
      assert.ok(html.includes("&lt;img"));
      assert.ok(html.includes("&lt;script&gt;"));
      assert.ok(!/<script\b/.test(html));
      assert.equal((html.match(/<img\b/g) ?? []).length, 0);
      assert.match(
        html,
        /<header class="site-header">\s*<a class="brand" href="\/" aria-label="CrashTap home"><span class="brand-icon" aria-hidden="true"><\/span><\/a>\s*<p class="eyebrow"><span>Emergency<\/span> <span>medical information<\/span><\/p>/,
      );
      assert.ok(!html.includes('class="brand-name"'));
      assert.equal((html.match(/href="tel:/g) ?? []).length, 2);
      assert.ok(html.includes('href="tel:+447700900001"'));
      assert.ok(html.includes('name="referrer" content="no-referrer"'));
      assert.ok(html.includes(`href="/w/${rider.token}"`));
      assert.ok(
        html.includes(
          `<nav class="page-links tag-tools" aria-label="Tag tools"><a class="landing-button" href="/w/${rider.token}">Create an NFC tag or QR code linked to this information</a></nav>`,
        ),
      );
      assert.ok(html.includes("noindex, nofollow, noarchive, nosnippet"));
      assert.ok(!html.includes("<One>"));
      assert.deepEqual((await readdir(join(directory, "dist"))).sort(), [
        "_headers",
        "assets",
        "robots.txt",
      ]);
      const recovered = await run(directory, "bin/admin.js", [
        "edit-link",
        rider.token,
        "--yes",
        "--base-url",
        "https://ice.example.com",
      ]);
      const replacement = recovered.stdout.match(/#([A-Za-z0-9_-]{43})/)[1];
      assert.notEqual(replacement, secret);
      const [changed] = await sql(
        directory,
        "SELECT token, edit_hash FROM tags",
      );
      assert.equal(changed.token, rider.token);
      assert.equal(changed.edit_hash, await hashSecret(replacement));
      await run(directory, "bin/admin.js", ["remove", rider.token, "--yes"]);
      assert.equal(
        (await sql(directory, "SELECT count(*) AS count FROM tags"))[0].count,
        0,
      );
      await run(directory, "scripts/build.js");
      await assert.rejects(stat(join(directory, "dist", "r")));
      await writeFile(data, "{broken private JSON");
      await assert.rejects(
        run(directory, "bin/admin.js", importArgs),
        (error) => {
          assert.ok(
            !`${error.stdout}${error.stderr}`.includes("broken private"),
          );
          return true;
        },
      );
      await run(directory, "scripts/build.js");
      await rm(join(directory, "src", "static", "robots.txt"));
      await assert.rejects(run(directory, "scripts/build.js"), (error) => {
        assert.ok(!`${error.stdout}${error.stderr}`.includes("broken private"));
        return true;
      });
      await assert.rejects(stat(join(directory, "dist")));
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  },
);

test(
  "Workers serves clean URLs, required headers and identical real 404s",
  { timeout: 240000 },
  async () => {
    const directory = await workspace();
    let child;
    let browser;
    try {
      const rider = newRider(fakeProfile);
      const second = newRider({
        ...fakeProfile,
        name: "Second Example",
        heightCm: 182.88,
        weightKg: 90.718474,
      });
      const riders = [
        rider,
        second,
        ...Array.from({ length: 98 }, () => newRider(fakeProfile)),
      ];
      await mkdir(join(directory, "data"));
      await writeFile(
        join(directory, "data", "riders.json"),
        JSON.stringify(riders),
      );
      await run(directory, "scripts/build.js");
      await run(directory, "bin/admin.js", ["migrate"]);
      await run(directory, "bin/admin.js", [
        "import",
        "--file",
        "data/riders.json",
        "--yes",
        "--base-url",
        "https://ice.example.com",
      ]);
      const removedToken = riders.at(-1).token;
      await run(directory, "bin/admin.js", ["remove", removedToken, "--yes"]);
      const headers = await readFile(
        join(directory, "dist", "_headers"),
        "utf8",
      );
      assert.equal((headers.match(/^\/\S*/gm) ?? []).length, 3);
      assert.ok(riders.every((entry) => !headers.includes(entry.token)));
      child = spawn(
        process.execPath,
        [
          join(root, "node_modules", "wrangler", "bin", "wrangler.js"),
          "dev",
          "--ip",
          "127.0.0.1",
          "--port",
          "0",
          "--inspector-port",
          "0",
        ],
        {
          cwd: directory,
          env: {
            ...process.env,
            WRANGLER_SEND_METRICS: "false",
            BROWSER: "none",
            CI: "true",
          },
          stdio: ["ignore", "pipe", "pipe"],
        },
      );
      const base = await new Promise((resolve, reject) => {
        let output = "";
        const timer = setTimeout(
          () => reject(new Error("Local Workers startup timed out.")),
          60000,
        );
        function onData(chunk) {
          output += chunk.toString();
          const match = output.match(/Ready on (http:\/\/127\.0\.0\.1:\d+)/);
          if (match) {
            clearTimeout(timer);
            resolve(match[1]);
          }
        }
        child.stdout.on("data", onData);
        child.stderr.on("data", onData);
        child.once("error", (error) => {
          clearTimeout(timer);
          reject(error);
        });
        child.once("exit", (code) => {
          clearTimeout(timer);
          reject(
            new Error(
              `Local Workers exited before readiness (${code}): ${output}`,
            ),
          );
        });
      });
      const firstHtml = await (await fetch(`${base}/r/${rider.token}`)).text();
      const stylesheet = firstHtml.match(
        /<link rel="stylesheet" href="([^"]+)"/,
      )[1];
      const fontStyles = await (await fetch(`${base}${stylesheet}`)).text();
      assert.match(fontStyles, /font-family:\s*"Atkinson Hyperlegible"/);
      const fontPaths = [
        ...fontStyles.matchAll(/url\("(\/assets\/fonts\/[^"]+\.woff2)"\)/g),
      ].map((match) => match[1]);
      assert.equal(fontPaths.length, 4);
      for (const path of fontPaths) {
        const font = await fetch(`${base}${path}`);
        assert.equal(font.status, 200);
        assert.match(font.headers.get("content-type"), /^font\/woff2/);
        const bytes = Buffer.from(await font.arrayBuffer());
        assert.equal(bytes.toString("ascii", 0, 4), "wOF2");
        assert.equal(bytes.readUInt32BE(8), bytes.length);
      }
      const secondHtml = await (
        await fetch(`${base}/r/${second.token}`)
      ).text();
      assert.ok(firstHtml.includes("&lt;img"));
      assert.ok(firstHtml.includes("&lt;script&gt;"));
      assert.ok(!/<script\b/.test(firstHtml));
      assert.ok(!firstHtml.includes(second.name));
      assert.ok(secondHtml.includes(second.name));
      assert.ok(!secondHtml.includes("&lt;img"));
      const linkKey = generateKey();
      browser = await chromium.launch({ args: ["--no-sandbox"] });
      const reader = await browser.newPage({ locale: "de-DE" });
      async function readHtml(token) {
        await reader.goto("about:blank");
        await reader.goto(`${base}/r/${token}#${linkKey}`);
        await reader.waitForSelector(".info-card");
        return reader.content();
      }
      async function profileData(response) {
        return decryptProfile((await response.json()).profile, linkKey);
      }
      const request = async (
        path,
        method = "GET",
        body,
        secret,
        origin = base,
      ) => {
        const payload = body?.profile
          ? { ...body, profile: await encryptProfile(body.profile, linkKey) }
          : body;
        return fetch(`${base}${path}`, {
          method,
          headers: {
            Origin: origin,
            ...(body ? { "Content-Type": "application/json" } : {}),
            ...(secret ? { Authorization: `Bearer ${secret}` } : {}),
          },
          ...(payload ? { body: JSON.stringify(payload) } : {}),
        });
      };
      const issued = await run(directory, "bin/admin.js", [
        "add",
        "--base-url",
        base,
        "--days",
        "1",
      ]);
      const invite = issued.stdout.match(/\/c\/([A-Za-z0-9_-]{43})/)[1];
      for (const method of ["GET", "HEAD", "GET"])
        assert.equal((await request(`/c/${invite}`, method)).status, 200);
      assert.equal(
        (
          await request(`/c/${invite}`, "POST", {
            profile: fakeProfile,
            consent: false,
          })
        ).status,
        400,
      );
      assert.equal(
        (
          await request(
            `/c/${invite}`,
            "POST",
            { profile: fakeProfile, consent: true },
            undefined,
            "https://other.example",
          )
        ).status,
        403,
      );
      assert.equal((await request(`/c/${invite}`)).status, 200);
      const fiveContacts = Array.from({ length: 5 }, (_, index) => ({
        ...fakeProfile.contacts[0],
        name: `Contact ${index + 1}`,
        phone: `+44 7700 90000${index + 1}`,
      }));
      const tooManyContacts = [...fiveContacts, fakeProfile.contacts[0]];
      await assert.rejects(
        encryptProfile({ ...fakeProfile, contacts: tooManyContacts }, linkKey),
        /zero to five/,
      );
      const createdProfile = {
        ...fakeProfile,
        allergies: [],
        medications: [],
        conditions: [],
        contacts: [],
      };
      const raced = await Promise.all(
        [1, 2].map(() =>
          request(`/c/${invite}`, "POST", {
            profile: createdProfile,
            consent: true,
          }),
        ),
      );
      assert.deepEqual(raced.map((result) => result.status).sort(), [201, 410]);
      const tag = await raced.find((result) => result.status === 201).json();
      assert.match(tag.tagToken, /^[A-Za-z0-9_-]{12}$/);
      assert.equal((await request(`/c/${invite}`)).status, 410);
      assert.equal(
        (await sql(directory, "SELECT count(*) AS count FROM tags"))[0].count,
        100,
      );
      const [stored] = await sql(
        directory,
        `SELECT edit_hash FROM tags WHERE token = '${tag.tagToken}'`,
      );
      assert.equal(stored.edit_hash, await hashSecret(tag.editToken));
      const [storedInvite] = await sql(
        directory,
        "SELECT token_hash FROM invites",
      );
      assert.equal(storedInvite.token_hash, await hashSecret(invite));
      const shell = await request(`/m/${tag.tagToken}`);
      assert.equal(shell.headers.get("cache-control"), "no-store");
      const shellHtml = await shell.text();
      assert.ok(!shellHtml.includes(fakeProfile.contacts[0].phone));
      const editorScriptPath = shellHtml.match(
        /src="(\/assets\/manage-tag\.js[^"]*)"/,
      )?.[1];
      assert.ok(editorScriptPath);
      const editorScript = await request(editorScriptPath);
      assert.equal(editorScript.status, 200);
      assert.equal(
        editorScript.headers.get("cache-control"),
        "private, no-cache",
      );
      await editorScript.arrayBuffer();
      assert.equal((await request(`/m/${tag.tagToken}/data`)).status, 401);
      assert.equal(
        (
          await request(
            `/m/${tag.tagToken}/data`,
            "GET",
            undefined,
            randomToken(32),
          )
        ).status,
        401,
      );
      const own = await request(
        `/m/${tag.tagToken}/data`,
        "GET",
        undefined,
        tag.editToken,
      );
      assert.equal(own.headers.get("cache-control"), "no-store");
      assert.deepEqual(await profileData(own), createdProfile);
      assert.ok(
        !(await (await request(`/r/${tag.tagToken}`)).text()).includes(
          tag.editToken,
        ),
      );
      const defaultHtml = await readHtml(tag.tagToken);
      assert.equal(
        (defaultHtml.match(/<div class="card-body"><p>None<\/p><\/div>/g) ?? [])
          .length,
        3,
      );
      assert.ok(!defaultHtml.includes("<h2>Additional notes</h2>"));
      for (const method of ["GET", "PUT", "DELETE"]) {
        assert.equal(
          (
            await request(
              `/m/${rider.token}/data`,
              method,
              method === "PUT" ? { profile: fakeProfile } : undefined,
              tag.editToken,
            )
          ).status,
          401,
        );
      }
      const updated = {
        ...fakeProfile,
        name: "Changed without rewriting NFC",
        eyeColor: "Brown",
        heightCm: 175.5,
        weightKg: 70.25,
        implants: ["Pacemaker"],
        medicalHistory: "**Previous surgery**",
        insuranceProvider: "Example health fund",
        carePreferences: "**Discuss preferences**",
        notes:
          "## Instructions\n\n**Call** an emergency contact.\n\n- Stay nearby.",
      };
      assert.equal(
        (
          await request(
            `/m/${tag.tagToken}/data`,
            "PUT",
            { profile: updated },
            tag.editToken,
          )
        ).status,
        200,
      );
      const updatedHtml = await readHtml(tag.tagToken);
      assert.ok(updatedHtml.includes(updated.name));
      assert.ok(updatedHtml.includes("<h2>Additional notes</h2>"));
      assert.ok(updatedHtml.includes("<strong>Call</strong>"));
      assert.equal(
        await reader.locator("#profile-height").textContent(),
        "175.5 cm",
      );
      assert.equal(
        await reader.locator("#profile-weight").textContent(),
        "70.3 kg",
      );
      assert.equal(await reader.locator("#display-units").isChecked(), false);
      await reader.locator("#display-units").focus();
      await reader.locator("#display-units").press("Space");
      assert.equal(
        await reader.locator("#profile-height").textContent(),
        "5 ft 9 in",
      );
      assert.equal(
        await reader.locator("#profile-weight").textContent(),
        "155 lb",
      );
      const usReader = await browser.newPage({
        locale: "en-US",
        viewport: { width: 375, height: 812 },
      });
      for (const route of [
        `/r/${tag.tagToken}#${linkKey}`,
        `/r/${second.token}`,
      ]) {
        await usReader.goto(`${base}${route}`);
        await usReader.waitForFunction(
          () => document.getElementById("display-units")?.checked,
        );
        assert.match(
          await usReader.locator("#profile-height").textContent(),
          /ft \d+ in$/,
        );
        const footer = usReader.locator(".info-card > .unit-footer");
        assert.equal(await footer.count(), 1);
        assert.equal(
          await footer.evaluate(
            (element) => element.previousElementSibling.className,
          ),
          "card-body",
        );
        assert.equal(
          await footer.locator(".unit-toggle").evaluate((element) => {
            const box = element.getBoundingClientRect();
            return (
              box.width < 220 &&
              box.height >= 44 &&
              Number.parseFloat(getComputedStyle(element).fontSize) <
                Number.parseFloat(
                  getComputedStyle(document.documentElement).fontSize,
                )
            );
          }),
          true,
        );
        await usReader.locator("#display-units").uncheck();
        assert.match(
          await usReader.locator("#profile-weight").textContent(),
          /kg$/,
        );
        assert.equal(
          await usReader.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth,
          ),
          true,
        );
      }
      const unitEditor = await browser.newPage({
        viewport: { width: 375, height: 812 },
      });
      await unitEditor.goto(
        `${base}/m/${tag.tagToken}?k=${tag.editToken}#${linkKey}`,
      );
      await unitEditor.waitForFunction(
        () => !document.getElementById("profile-fields").disabled,
      );
      const editorFooter = unitEditor.locator(
        "#physical-traits > .unit-footer",
      );
      assert.equal(await editorFooter.count(), 1);
      assert.equal(
        await editorFooter.evaluate(
          (element) => element.previousElementSibling.id,
        ),
        "imperial-measurements",
      );
      await unitEditor
        .getByRole("switch", {
          name: "Use imperial height and weight units",
        })
        .check();
      assert.equal(await unitEditor.locator("#heightFeet").inputValue(), "5");
      assert.equal(await unitEditor.locator("#heightInches").inputValue(), "9");
      assert.equal(
        await unitEditor.locator("#weightPounds").inputValue(),
        "154.9",
      );
      assert.equal(await unitEditor.locator("#heightCm").isDisabled(), true);
      assert.equal(
        await unitEditor.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
        true,
      );
      await unitEditor.locator("#heightInches").fill("12");
      await unitEditor.locator("#measurement-units").focus();
      await unitEditor.locator("#measurement-units").press("Space");
      assert.equal(
        await unitEditor.locator("#measurement-units").isChecked(),
        true,
      );
      await unitEditor.locator("#heightInches").fill("9");
      await unitEditor.locator("#measurement-units").uncheck();
      await unitEditor.locator("#measurement-units").check();
      await unitEditor.locator("#save-profile").click();
      await unitEditor.waitForFunction(() =>
        document
          .getElementById("form-status")
          .textContent.includes("Encrypted changes saved"),
      );
      await unitEditor.locator("#heightFeet").fill("6");
      await unitEditor.locator("#heightInches").fill("0");
      await unitEditor.locator("#weightPounds").fill("200");
      await unitEditor.locator("#save-profile").click();
      await unitEditor.waitForFunction(
        () => !document.getElementById("profile-fields").disabled,
      );
      assert.deepEqual(
        await profileData(
          await request(
            `/m/${tag.tagToken}/data`,
            "GET",
            undefined,
            tag.editToken,
          ),
        ),
        { ...updated, heightCm: 182.88, weightKg: 90.718474 },
      );
      assert.equal(
        (
          await request(
            `/m/${tag.tagToken}/data`,
            "PUT",
            { profile: updated },
            tag.editToken,
          )
        ).status,
        200,
      );
      await unitEditor.close();
      await usReader.close();
      assert.ok(updatedHtml.includes("<h2>Implants</h2>"));
      assert.ok(updatedHtml.includes("<strong>Previous surgery</strong>"));
      assert.ok(updatedHtml.includes("Example health fund"));
      assert.ok(updatedHtml.includes("<strong>Discuss preferences</strong>"));
      assert.deepEqual(
        await profileData(
          await request(
            `/m/${tag.tagToken}/data`,
            "GET",
            undefined,
            tag.editToken,
          ),
        ),
        updated,
      );
      assert.equal(await reader.locator("script").count(), 1);
      const saved = await request(
        `/m/${tag.tagToken}/data`,
        "GET",
        undefined,
        tag.editToken,
      );
      assert.deepEqual(await profileData(saved), updated);
      assert.equal(
        (
          await request(
            `/m/${tag.tagToken}/data`,
            "PUT",
            { profile: createdProfile },
            tag.editToken,
          )
        ).status,
        200,
      );
      const disabledHtml = await readHtml(tag.tagToken);
      assert.ok(!disabledHtml.includes("<h2>Additional notes</h2>"));
      assert.ok(!disabledHtml.includes("<strong>Call</strong>"));
      for (const contacts of [[], fiveContacts]) {
        assert.equal(
          (
            await request(
              `/m/${tag.tagToken}/data`,
              "PUT",
              {
                profile: { ...updated, contacts },
              },
              tag.editToken,
            )
          ).status,
          200,
        );
        const saved = await request(
          `/m/${tag.tagToken}/data`,
          "GET",
          undefined,
          tag.editToken,
        );
        assert.deepEqual((await profileData(saved)).contacts, contacts);
        const publicHtml = await readHtml(tag.tagToken);
        assert.equal(
          (publicHtml.match(/href="tel:/g) ?? []).length,
          contacts.length,
        );
      }
      await assert.rejects(
        encryptProfile({ ...updated, contacts: tooManyContacts }, linkKey),
        /zero to five/,
      );
      assert.equal(
        (
          await profileData(
            await request(
              `/m/${tag.tagToken}/data`,
              "GET",
              undefined,
              tag.editToken,
            ),
          )
        ).contacts.length,
        5,
      );
      assert.equal(
        (
          await request(
            `/m/${tag.tagToken}/data`,
            "PUT",
            { profile: updated },
            tag.editToken,
            "https://other.example",
          )
        ).status,
        403,
      );
      await assert.rejects(
        encryptProfile({ ...updated, homeAddress: "Never publish" }, linkKey),
        /unsupported fields/,
      );
      const large = await fetch(`${base}/c/${randomToken(32)}`, {
        method: "POST",
        headers: { Origin: base, "Content-Type": "application/json" },
        body: "x".repeat(131073),
      });
      assert.equal(large.status, 413);
      const expired = randomToken(32);
      await sql(
        directory,
        `INSERT INTO invites (token_hash, expires_at) VALUES ('${await hashSecret(expired)}', 1)`,
      );
      assert.equal((await request(`/c/${expired}`)).status, 410);
      assert.equal(
        (
          await request(`/c/${expired}`, "POST", {
            profile: fakeProfile,
            consent: true,
          })
        ).status,
        410,
      );
      const recovery = await run(directory, "bin/admin.js", [
        "edit-link",
        tag.tagToken,
        "--yes",
        "--base-url",
        base,
      ]);
      const replacement = recovery.stdout.match(/#([A-Za-z0-9_-]{43})/)[1];
      assert.equal(
        (
          await request(
            `/m/${tag.tagToken}/data`,
            "GET",
            undefined,
            tag.editToken,
          )
        ).status,
        401,
      );
      assert.equal(
        (
          await request(
            `/m/${tag.tagToken}/data`,
            "GET",
            undefined,
            replacement,
          )
        ).status,
        200,
      );
      assert.equal((await request(`/r/${tag.tagToken}`)).status, 200);
      assert.equal(
        (
          await request(
            `/m/${tag.tagToken}/data`,
            "DELETE",
            undefined,
            replacement,
          )
        ).status,
        200,
      );
      assert.equal(
        (
          await request(
            `/m/${tag.tagToken}/data`,
            "GET",
            undefined,
            replacement,
          )
        ).status,
        401,
      );
      assert.equal(
        (
          await request(`/c/${invite}`, "POST", {
            profile: fakeProfile,
            consent: true,
          })
        ).status,
        410,
      );
      await assert.rejects(
        run(directory, "bin/admin.js", ["add", "--durable", "--days", "1"]),
      );
      const durableIssued = await run(directory, "bin/admin.js", [
        "add",
        "--durable",
        "--base-url",
        base,
      ]);
      const durableToken = durableIssued.stdout.match(
        /\/c\/([A-Za-z0-9_-]{43})/,
      )[1];
      const durableId = durableIssued.stdout.match(
        /Invitation ID: ([a-f0-9]{64})/,
      )[1];
      assert.equal(durableId, await hashSecret(durableToken));
      assert.deepEqual(
        await sql(
          directory,
          `SELECT expires_at, reusable, consumed_at, revoked_at FROM invites WHERE token_hash = '${durableId}'`,
        ),
        [
          {
            expires_at: null,
            reusable: 1,
            consumed_at: null,
            revoked_at: null,
          },
        ],
      );
      for (const method of ["GET", "HEAD"]) {
        const available = await request(`/c/${durableToken}`, method);
        assert.equal(available.status, 200);
        assert.equal(available.headers.get("cache-control"), "no-store");
      }
      assert.equal(
        (
          await request(`/c/${durableToken}`, "POST", {
            profile: fakeProfile,
            consent: false,
          })
        ).status,
        400,
      );
      const durableResponses = await Promise.all(
        [1, 2].map(() =>
          request(`/c/${durableToken}`, "POST", {
            profile: createdProfile,
            consent: true,
          }),
        ),
      );
      assert.deepEqual(
        durableResponses.map((result) => result.status),
        [201, 201],
      );
      const durableTags = await Promise.all(
        durableResponses.map((result) => result.json()),
      );
      assert.notEqual(durableTags[0].tagToken, durableTags[1].tagToken);
      assert.notEqual(durableTags[0].editToken, durableTags[1].editToken);
      assert.equal((await request(`/c/${durableToken}`)).status, 200);
      const inviteList = await run(directory, "bin/admin.js", ["list-invites"]);
      assert.ok(
        inviteList.stdout.includes(
          `${durableId}\tdurable\tactive\texpires never`,
        ),
      );
      assert.ok(!inviteList.stdout.includes(durableToken));
      assert.ok(
        durableTags.every(
          (entry) => !inviteList.stdout.includes(entry.editToken),
        ),
      );
      await assert.rejects(
        run(directory, "bin/admin.js", ["revoke-invite", durableId]),
      );
      await assert.rejects(
        run(directory, "bin/admin.js", [
          "revoke-invite",
          durableToken,
          "--yes",
        ]),
      );
      await assert.rejects(
        run(directory, "bin/admin.js", [
          "revoke-invite",
          await hashSecret(randomToken(32)),
          "--yes",
        ]),
      );
      const beforeRevocation = await sql(
        directory,
        "SELECT * FROM tags ORDER BY token",
      );
      await run(directory, "bin/admin.js", [
        "revoke-invite",
        durableId,
        "--yes",
      ]);
      // A form opened before revocation must not be able to submit afterward.
      for (const method of ["GET", "HEAD", "POST"]) {
        const revoked = await request(
          `/c/${durableToken}`,
          method,
          method === "POST"
            ? { profile: createdProfile, consent: true }
            : undefined,
        );
        assert.equal(revoked.status, 410);
        assert.equal(revoked.headers.get("cache-control"), "no-store");
      }
      assert.deepEqual(
        await sql(directory, "SELECT * FROM tags ORDER BY token"),
        beforeRevocation,
      );
      for (const durableTag of durableTags) {
        assert.equal((await request(`/r/${durableTag.tagToken}`)).status, 200);
        assert.equal((await request(`/w/${durableTag.tagToken}`)).status, 200);
        const editable = await request(
          `/m/${durableTag.tagToken}/data`,
          "GET",
          undefined,
          durableTag.editToken,
        );
        assert.equal(editable.status, 200);
        assert.deepEqual(await profileData(editable), createdProfile);
      }
      assert.equal(
        (
          await request(
            `/m/${durableTags[0].tagToken}/data`,
            "GET",
            undefined,
            durableTags[1].editToken,
          )
        ).status,
        401,
      );
      assert.equal(
        (
          await request(
            `/m/${durableTags[0].tagToken}/data`,
            "PUT",
            { profile: updated },
            durableTags[0].editToken,
          )
        ).status,
        200,
      );
      const revokedList = await run(directory, "bin/admin.js", [
        "list-invites",
      ]);
      assert.ok(
        revokedList.stdout.includes(`${durableId}\tdurable\trevoked\t`),
      );
      const unusedIssued = await run(directory, "bin/admin.js", [
        "invite",
        "--base-url",
        base,
      ]);
      const unusedToken = unusedIssued.stdout.match(
        /\/c\/([A-Za-z0-9_-]{43})/,
      )[1];
      await run(directory, "bin/admin.js", [
        "revoke-invite",
        await hashSecret(unusedToken),
        "--yes",
      ]);
      assert.equal(
        (
          await request(`/c/${unusedToken}`, "POST", {
            profile: createdProfile,
            consent: true,
          })
        ).status,
        410,
      );
      await verifySite(base, rider.token, { removedToken: tag.tagToken });
      const verified = await run(
        directory,
        "scripts/verify.js",
        ["--local", "--tag", second.token, "--removed-tag", removedToken],
        {
          CRASHTAP_BASE_URL: base,
          CYCLESOS_BASE_URL: "https://legacy.example.com",
        },
      );
      assert.match(verified.stdout, /Verified:/);
      const legacyVerified = await run(
        directory,
        "scripts/verify.js",
        ["--local", "--tag", second.token],
        { CRASHTAP_BASE_URL: undefined, CYCLESOS_BASE_URL: base },
      );
      assert.match(legacyVerified.stdout, /Verified:/);
      const css = await (await fetch(`${base}/assets/style.css`)).text();
      assert.match(css, /prefers-color-scheme: dark/);
      assert.match(
        await (await fetch(base)).text(),
        /rel="icon" type="image\/svg\+xml" href="\/assets\/favicon\.svg\?v=red"/,
      );
      const favicon = await fetch(`${base}/assets/favicon.svg?v=red`);
      assert.equal(favicon.status, 200);
      assert.match(favicon.headers.get("content-type"), /^image\/svg\+xml/);
      assert.equal(
        await favicon.text(),
        (await readFile(join(root, "graphics", "icon.svg"), "utf8")).replace(
          "<svg ",
          '<svg fill="#d45757" ',
        ),
      );
      for (const file of ["icon.svg", "icon-text-path.svg"]) {
        const image = await fetch(`${base}/assets/${file}`);
        assert.equal(image.status, 200);
        assert.match(image.headers.get("content-type"), /^image\/svg\+xml/);
        const svg = await image.text();
        assert.equal(svg, await readFile(join(root, "graphics", file), "utf8"));
        assert.ok(svg.includes("<path"));
        assert.ok(
          !/<(?:text|image|rect|mask|script)\b|\bstroke\s*=|\bfilter\s*=|inkscape:|sodipodi:/.test(
            svg,
          ),
        );
      }
      const signup = await browser.newPage();
      const liveInvite = await run(directory, "bin/admin.js", [
        "add",
        "--base-url",
        base,
      ]);
      const signupSecret = liveInvite.stdout.match(
        /\/c\/([A-Za-z0-9_-]{43})/,
      )[1];
      await signup.goto(`${base}/c/${signupSecret}`);
      await signup.waitForFunction(
        () => !document.getElementById("profile-fields").disabled,
      );
      await signup.locator("#name").fill("Browser-only fictional signup");
      await signup.locator("#birthYear").fill("1991");
      assert.equal(await signup.locator("#download-key").isDisabled(), true);
      assert.equal(await signup.locator("#key-backup-confirmed").count(), 0);
      assert.equal(await signup.locator("#contact-1-name").isVisible(), true);
      assert.equal(
        await signup.locator("#add-contact").innerText(),
        "Add another emergency contact",
      );
      await signup
        .locator("#contacts")
        .getByRole("button", {
          name: "Remove this contact: emergency contact 1",
          exact: true,
        })
        .click();
      assert.equal(
        await signup.locator("#contacts .contact-fields").count(),
        0,
      );
      assert.equal(
        await signup.locator("#allergies").getAttribute("readonly"),
        "",
      );
      await signup.locator("#allergies").click();
      assert.equal(
        await signup.locator("#allergies-enabled").isChecked(),
        true,
      );
      assert.equal(
        await signup.locator("#allergies").getAttribute("readonly"),
        null,
      );
      await signup.locator("#birthYear").focus();
      assert.equal(
        await signup.locator("#allergies-enabled").isChecked(),
        false,
      );
      assert.notEqual(
        await signup.locator("#allergies").getAttribute("readonly"),
        null,
      );
      await signup.locator("#allergies").click();
      await signup.locator("#allergies-enabled").uncheck();
      assert.equal(
        await signup.locator("#allergies-enabled").isChecked(),
        false,
      );
      await signup.locator("#insuranceProvider").click();
      await signup.locator("#insuranceProvider").fill("Example provider");
      await signup.locator("#birthYear").focus();
      assert.equal(
        await signup.locator("#insuranceProvider-enabled").isChecked(),
        true,
      );
      await signup.locator("#insuranceProvider-enabled").uncheck();
      const cardLayout = await signup.evaluate(() => {
        const card = document.getElementById("encryption-panel");
        const heading = document.getElementById("encryption-title");
        return {
          beforeSave: card.nextElementSibling.contains(
            document.getElementById("save-profile"),
          ),
          topSpacing:
            heading.getBoundingClientRect().top -
            card.getBoundingClientRect().top,
          belowIdentity:
            document.querySelector("p.notice").previousElementSibling
              .textContent === "Identity",
          identitySpacing:
            document
              .querySelector(".profile-identity h2")
              .getBoundingClientRect().top -
            document.querySelector(".profile-identity").getBoundingClientRect()
              .top,
        };
      });
      assert.equal(cardLayout.beforeSave, true);
      assert.equal(cardLayout.belowIdentity, true);
      assert.ok(cardLayout.topSpacing >= 30);
      assert.ok(cardLayout.identitySpacing >= 45);
      await signup.locator("#consent").check();
      await signup.locator("#save-profile").click();
      await signup.waitForURL(/\/m\/[A-Za-z0-9_-]{12}\?k=/);
      await signup.waitForFunction(() =>
        document
          .getElementById("form-status")
          .textContent.includes("Profile loaded"),
      );
      const fullEditLink = await signup.locator("#edit-link").inputValue();
      const statusBeforeBackup = await signup
        .locator("#form-status")
        .innerText();
      const backup = signup.waitForEvent("download");
      await signup.locator("#download-key").click();
      const downloadedBackup = await backup;
      const backupText = await readFile(await downloadedBackup.path(), "utf8");
      assert.ok(backupText.includes(fullEditLink));
      assert.equal(
        await signup.locator("#form-status").innerText(),
        statusBeforeBackup,
      );
      const editUrl = new URL(fullEditLink);
      const credentials = editUrl.searchParams;
      const signupKey = editUrl.hash.slice(1);
      assert.ok(backupText.includes(`CrashTap decryption key: ${signupKey}`));
      const newToken = editUrl.pathname.split("/").at(-1);
      const newRead = await signup.locator("#public-link").getAttribute("href");
      assert.equal(newRead, `/r/${newToken}#${signupKey}`);
      const newData = await fetch(`${base}/r/${newToken}/data`);
      const envelope = (await newData.json()).profile;
      assert.ok(
        !JSON.stringify(envelope).includes("Browser-only fictional signup"),
      );
      assert.equal(
        (await decryptProfile(envelope, signupKey)).name,
        "Browser-only fictional signup",
      );
      const browserReader = await browser.newPage();
      const noJsContext = await browser.newContext({
        javaScriptEnabled: false,
      });
      const noJsPage = await noJsContext.newPage();
      await noJsPage.goto(`${base}/r/${second.token}`);
      assert.equal(
        await noJsPage.locator("#profile-height").textContent(),
        "182.9 cm",
      );
      assert.equal(
        await noJsPage.locator("#profile-weight").textContent(),
        "90.7 kg",
      );
      assert.equal(await noJsPage.locator("#display-units").isVisible(), false);
      await noJsPage.goto(`${base}${newRead}`);
      assert.equal(await noJsPage.locator("#no-js-error").isVisible(), true);
      const noJsText = await noJsPage.locator("#no-js-error").textContent();
      assert.ok(noJsText.includes("end-to-end encryption"));
      assert.ok(noJsText.includes("browser settings"));
      assert.ok(noJsText.includes("complete link"));
      assert.ok(noJsText.includes("emergency services"));
      assert.equal(await noJsPage.locator("#read-status").isVisible(), false);
      assert.equal(await noJsPage.locator(".info-card").count(), 0);
      await noJsPage.goto(fullEditLink);
      assert.equal(await noJsPage.locator("#no-js-error").isVisible(), true);
      assert.equal(await noJsPage.locator("#profile-form").isVisible(), false);
      await noJsContext.close();
      await browserReader.goto(`${base}${newRead}`);
      await browserReader.waitForSelector(".info-card");
      assert.equal(
        await browserReader.locator(".info-card h1").textContent(),
        "Browser-only fictional signup",
      );
      await browserReader.goto(`${base}/w/${newToken}#${signupKey}`);
      await browserReader.waitForFunction(
        () => !document.getElementById("emergency-qr-section").hidden,
      );
      assert.ok(
        (await browserReader.locator("h1").textContent()).includes(
          "Browser-only fictional signup",
        ),
      );
      assert.equal(
        await browserReader.locator("#rider-link").getAttribute("href"),
        `${base}${newRead}`,
      );
      await browserReader.goto(`${base}/r/${newToken}`);
      await browserReader.waitForFunction(() =>
        document
          .getElementById("read-status")
          .textContent.includes("complete link"),
      );
      assert.equal(await browserReader.locator(".info-card").count(), 0);
      await browserReader.goto(`${base}/r/${newToken}#${generateKey()}`);
      await browserReader.waitForFunction(() =>
        document
          .getElementById("read-status")
          .textContent.includes("could not be decrypted"),
      );
      assert.equal(await browserReader.locator(".info-card").count(), 0);
      const plaintextWrite = await fetch(`${base}/m/${newToken}/data`, {
        method: "PUT",
        headers: {
          Origin: base,
          "Content-Type": "application/json",
          Authorization: `Bearer ${credentials.get("k")}`,
        },
        body: JSON.stringify({ profile: fakeProfile }),
      });
      assert.equal(plaintextWrite.status, 400);
      await verifySite(base, newToken);
      const legacySecretOutput = await run(directory, "bin/admin.js", [
        "edit-link",
        rider.token,
        "--yes",
        "--base-url",
        base,
      ]);
      const legacySecret =
        legacySecretOutput.stdout.match(/#([A-Za-z0-9_-]{43})/)[1];
      const migrating = await browser.newPage();
      await migrating.goto(`${base}/m/${rider.token}#${legacySecret}`);
      await migrating.waitForFunction(() =>
        document
          .getElementById("form-status")
          .textContent.includes("Profile loaded"),
      );
      assert.equal(
        await migrating.locator("#migration-warning").isVisible(),
        true,
      );
      const migrationBackup = migrating.waitForEvent("download");
      await migrating.locator("#download-key").click();
      await migrationBackup;
      await migrating.locator("#save-profile").click();
      await migrating.waitForFunction(() =>
        document
          .getElementById("form-status")
          .textContent.includes("Profile encrypted"),
      );
      const migratedEdit = new URL(
        await migrating.locator("#edit-link").inputValue(),
      );
      const migratedKey = migratedEdit.hash.slice(1);
      assert.equal(migratedEdit.pathname, `/m/${rider.token}`);
      const migratedData = await fetch(`${base}/r/${rider.token}/data`);
      const migratedEnvelope = (await migratedData.json()).profile;
      assert.deepEqual(
        await decryptProfile(migratedEnvelope, migratedKey),
        fakeProfile,
      );
      const storedMigrated = await sql(
        directory,
        `SELECT profile_json FROM tags WHERE token = '${rider.token}'`,
      );
      assert.ok(!storedMigrated[0].profile_json.includes(fakeProfile.name));
      assert.equal(JSON.parse(storedMigrated[0].profile_json).version, 1);
    } finally {
      await browser?.close();
      if (child && child.exitCode === null) {
        child.kill("SIGTERM");
        await once(child, "exit");
      }
      await rm(directory, { recursive: true, force: true });
    }
  },
);
