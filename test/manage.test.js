import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { emergencyPage, landingPage, managementPage } from "../lib/render.js";
import worker from "../src/worker.js";
import * as profileCrypto from "../src/browser/crypto.js";
import * as units from "../lib/units.js";
const testKey = profileCrypto.generateKey();

const source = await readFile(
  new URL("../src/static/assets/manage-tag.js", import.meta.url),
  "utf8",
);
const token = "AbCdEfGhIjKlMnOpQrStUw";
const secret = "s".repeat(43);
const profile = {
  name: "Test Rider",
  birthYear: 1990,
  bloodType: "Unknown",
  allergies: ["Unknown"],
  medications: ["None known"],
  conditions: ["Unknown"],
  contacts: [1, 2].map((number) => ({
    name: `Contact ${number}`,
    relationship: "Friend",
    phone: `+44 7700 90000${number}`,
  })),
};

test("public chat previews use a generic icon without medical details or private editor metadata", () => {
  for (const html of [landingPage(), emergencyPage(profile, token)]) {
    const metadata = html.match(
      /<meta (?:property="og:|name="twitter:)[^>]+>/g,
    );
    assert.ok(metadata);
    assert.ok(
      metadata.includes(
        '<meta property="og:image" content="https://crashtap.cc/assets/share-icon.png">',
      ),
    );
    assert.ok(
      metadata.includes('<meta property="og:image:type" content="image/png">'),
    );
    const preview = metadata.join("\n");
    assert.ok(!preview.includes(profile.name));
    assert.ok(!preview.includes(token));
    assert.ok(!preview.includes(profile.contacts[0].phone));
  }
  for (const mode of ["create", "manage"]) {
    assert.ok(!managementPage(mode).includes('property="og:'));
  }
});

test("landing demo links include the decryption key but no management access", () => {
  const html = landingPage();
  assert.ok(
    html.indexOf('<section id="how-it-works"') <
      html.indexOf('<section id="demo"'),
  );
  const demo = html.match(/<section id="demo"[^>]*>([\s\S]*?)<\/section>/)[1];
  assert.deepEqual(
    [...demo.matchAll(/href="([^"]+)"/g)].map(([, href]) => href),
    [
      "https://crashtap.cc/r/7kKx-preAdgp#9hsj-qpxLUFkMEMO_GguQw",
      "https://crashtap.cc/w/7kKx-preAdgp#9hsj-qpxLUFkMEMO_GguQw",
    ],
  );
  assert.doesNotMatch(html, /href="[^"]*\/m\/|[?&]k=/);
});

test("homepage and FAQ work without D1 or JavaScript; only GET and HEAD are accepted", async () => {
  const response = await worker.fetch(new Request("https://ice.example/"), {});
  assert.equal(response.status, 200);
  assert.ok(
    !response.headers.get("content-security-policy").includes("script-src"),
  );
  const html = await response.text();
  assert.ok(html.includes('class="landing-page"'));
  assert.ok(html.includes("Open-source NFC emergency information"));
  assert.ok(
    html.includes(
      '<a href="/assets/crashtap-LICENSE.txt">GNU General Public License version 3</a>',
    ),
  );
  assert.doesNotMatch(html, /PolyForm|Non-commercial/i);
  assert.ok(
    html.includes("End-to-end encryption protects your profile details"),
  );
  assert.ok(html.includes("No location tracking or analytics."));
  assert.ok(html.includes("a free project hosted on Cloudflare"));
  assert.ok(
    html.includes(
      '<a href="https://ko-fi.com/I5K62BOXTQ" rel="noreferrer">Support CrashTap on Ko-fi</a>',
    ),
  );
  assert.ok(
    html.includes("Optional contributions help cover the domain renewal."),
  );
  assert.ok(!html.includes("storage.ko-fi.com"));
  assert.ok(
    html.includes(
      "availability and functionality are not guaranteed, now or forever",
    ),
  );
  assert.ok(html.includes("Check your tags every couple of months."));
  assert.ok(
    html.includes(
      "Scan each of your own tags and confirm that the online service still opens and displays your emergency information correctly.",
    ),
  );
  assert.ok(!html.includes("plain, readable HTML"));
  assert.match(
    html,
    /<header class="site-header">\s*<a class="brand" href="\/" aria-label="CrashTap home"><span class="brand-icon" aria-hidden="true"><\/span><span class="brand-name">CrashTap<\/span><\/a>/,
  );
  assert.ok(html.includes('<section id="faq"'));
  assert.match(html, /<details><summary>[^<]+<\/summary><p>/);
  assert.match(
    html,
    /<summary>Can I read a tag with an iPhone\?<\/summary>\s*<p>[^<]*normal browser\.<\/p>\s*<p>Chrome on Android[^<]*friend with an NFC-enabled Android phone/,
  );
  assert.match(
    html,
    /<summary>Does it work without an internet connection\?<\/summary>\s*<p>No\. You need an internet connection \(mobile data or Wi-Fi\)/,
  );
  assert.ok(!/<script\b|<form\b/.test(html));
  const supportedTags = html.match(
    /<ul class="supported-tags"[^>]*>([\s\S]*?)<\/ul>/,
  )[1];
  assert.deepEqual(
    [
      ...supportedTags.matchAll(
        /<a href="([^"]+)" rel="noreferrer">([^<]+)<\/a>/g,
      ),
    ].map(([, href, label]) => [href, label]),
    ["NTAG213", "NTAG215", "NTAG216"].map((label) => [
      "https://www.amazon.de/dp/B09WTJJL43",
      label,
    ]),
  );
  const footer = html.match(
    /<footer class="landing-footer">([\s\S]*?)<\/footer>/,
  )[1];
  const repositoryLink = footer.match(
    /<a class="repository-link"([^>]*)>([\s\S]*?)<\/a>/,
  );
  assert.ok(repositoryLink);
  assert.ok(
    repositoryLink[1].includes('href="https://github.com/jowlo/crashtap"'),
  );
  assert.ok(repositoryLink[1].includes('aria-label="CrashTap on GitHub"'));
  assert.ok(repositoryLink[1].includes('rel="noreferrer"'));
  assert.match(
    repositoryLink[2],
    /<svg\b[^>]*fill="currentColor"[^>]*aria-hidden="true"/,
  );
  assert.equal(repositoryLink[2].replace(/<[^>]*>/g, "").trim(), "");
  assert.match(
    footer,
    /<div class="landing-footer-links">[\s\S]*class="repository-link"[\s\S]*<a class="ko-fi-link" href="https:\/\/ko-fi\.com\/I5K62BOXTQ" aria-label="Support CrashTap on Ko-fi" rel="noreferrer"><span class="ko-fi-icon" aria-hidden="true"><\/span><\/a>\s*<\/div>/,
  );
  assert.ok(!html.includes(token));
  for (const [, id] of html.matchAll(/href="#([^"]+)"/g)) {
    assert.ok(html.includes(`id="${id}"`), `Missing section for #${id}.`);
  }
  const head = await worker.fetch(
    new Request("https://ice.example/", { method: "HEAD" }),
    {},
  );
  assert.equal(head.status, 200);
  assert.equal(await head.text(), "");
  const post = await worker.fetch(
    new Request("https://ice.example/", { method: "POST" }),
    {},
  );
  assert.equal(post.status, 405);
});

async function page({
  mode = "manage",
  hash = `#${secret}`,
  search = "",
  replies = [{ profile }],
} = {}) {
  const html = managementPage(mode);
  const elements = new Map();
  const downloads = [];
  const blobs = new Map();
  function element(tagName = "div") {
    let id;
    return {
      tagName,
      value: "",
      checked: false,
      disabled: false,
      hidden: false,
      dataset: { mode },
      listeners: {},
      attributes: {},
      children: [],
      get id() {
        return id;
      },
      set id(value) {
        id = value;
        elements.set(value, this);
      },
      addEventListener(event, callback) {
        this.listeners[event] = callback;
      },
      select() {
        this.selected = true;
      },
      append(...children) {
        for (const child of children) {
          child.parentElement = this;
          this.children.push(child);
        }
      },
      remove() {
        this.parentElement.children.splice(
          this.parentElement.children.indexOf(this),
          1,
        );
      },
      setAttribute(name, value) {
        this.attributes[name] = value;
      },
      focus() {
        this.focused = true;
      },
      checkValidity() {
        return true;
      },
      click() {
        downloads.push({ name: this.download, blob: blobs.get(this.href) });
      },
    };
  }
  for (const [, id] of html.matchAll(/\bid="([^"]+)"/g)) {
    const control = element();
    control.id = id;
  }
  const calls = [];
  let navigated;
  let copied;
  const path = mode === "create" ? `/c/${"i".repeat(43)}` : `/m/${token}`;
  await runInNewContext(source, {
    CrashTapCrypto: { ...profileCrypto, generateKey: () => testKey },
    CrashTapUnits: units,
    document: {
      getElementById: (id) => elements.get(id),
      createElement: element,
      body: element("body"),
    },
    window: {
      location: {
        pathname: path,
        origin: "https://ice.example",
        hash,
        search,
        replace(value) {
          navigated = value;
        },
      },
    },
    navigator: {
      clipboard: {
        async writeText(value) {
          copied = value;
        },
      },
    },
    AbortSignal,
    Blob,
    URL: {
      createObjectURL(blob) {
        const url = `blob:test/${downloads.length}`;
        blobs.set(url, blob);
        return url;
      },
      revokeObjectURL(url) {
        blobs.delete(url);
      },
    },
    setTimeout(callback) {
      callback();
    },
    fetch: async (url, options) => {
      const body = options.body ? JSON.parse(options.body) : undefined;
      calls.push({
        url,
        options,
        plaintext: body
          ? {
              ...body,
              profile: await profileCrypto.decryptProfile(
                body.profile,
                testKey,
              ),
            }
          : undefined,
      });
      const reply = replies.shift();
      if (reply instanceof Error) throw reply;
      return new Response(JSON.stringify(reply?.body ?? reply), {
        status: reply?.status ?? 200,
        headers: { "Content-Type": "application/json" },
      });
    },
  });
  return {
    get: (id) => elements.get(id),
    calls,
    navigated: () => navigated,
    copied: () => copied,
    downloads,
    submit: () =>
      elements.get("profile-form").listeners.submit({ preventDefault() {} }),
  };
}

test("creation submits only consented profile fields and retains the returned edit secret in the fragment", async () => {
  const browser = await page({
    mode: "create",
    hash: "",
    replies: [{ tagToken: token, editToken: secret }],
  });
  assert.equal(browser.get("profile-fields").disabled, false);
  for (const name of ["name", "birthYear", "bloodType"])
    browser.get(name).value = String(profile[name]);
  for (const name of ["allergies", "medications", "conditions"]) {
    browser.get(`${name}-enabled`).checked = true;
    browser.get(`${name}-enabled`).listeners.change();
    browser.get(name).value = profile[name].join("\n");
  }
  profile.contacts.forEach((contact, index) => {
    if (index > 0) browser.get("add-contact").listeners.click();
    for (const name of ["name", "relationship", "phone"])
      browser.get(`contact-${index + 1}-${name}`).value = contact[name];
  });
  browser.get("consent").checked = true;
  await browser.submit();
  assert.deepEqual(browser.calls[0].plaintext, {
    profile,
    consent: true,
  });
  assert.equal(browser.calls[0].options.credentials, "omit");
  assert.equal(browser.calls[0].options.headers.Authorization, undefined);
  assert.equal(browser.navigated(), `/m/${token}?k=${secret}#${testKey}`);
});

test("signup needs no backup acknowledgment and sends only ciphertext; encrypted editing requires the same key", async () => {
  const creating = await page({
    mode: "create",
    hash: "",
    replies: [{ tagToken: token, editToken: secret }],
  });

  assert.equal(creating.get("key-backup-confirmed"), undefined);
  assert.equal(creating.get("download-key").disabled, true);
  creating.get("contacts").children[0].children.at(-1).listeners.click();
  for (const name of ["name", "birthYear", "bloodType"])
    creating.get(name).value = String(profile[name]);
  creating.get("consent").checked = true;
  await creating.submit();
  assert.equal(creating.calls.length, 1);
  assert.equal(creating.navigated(), `/m/${token}?k=${secret}#${testKey}`);
  const encrypted = await profileCrypto.encryptProfile(profile, testKey);
  const editing = await page({
    hash: `#${testKey}`,
    search: `?k=${secret}`,
    replies: [{ profile: encrypted }, { ok: true }],
  });
  assert.equal(editing.get("profile-fields").disabled, false);
  assert.equal(editing.get("name").value, profile.name);
  assert.equal(editing.get("public-link").href, `/r/${token}#${testKey}`);
  assert.equal(editing.get("writer-link").href, `/w/${token}#${testKey}`);
  await editing.submit();
  const body = editing.calls[1].options.body;
  assert.ok(!body.includes(profile.name));
  assert.ok(!body.includes(testKey));
  assert.deepEqual(editing.calls[1].plaintext.profile, profile);
  for (const credentials of [
    { hash: `#${secret}` },
    { hash: `#${profileCrypto.generateKey()}`, search: `?k=${secret}` },
  ]) {
    const invalid = await page({
      ...credentials,
      replies: [{ profile: encrypted }],
    });
    assert.equal(invalid.get("profile-fields").disabled, true);
    assert.match(
      invalid.get("form-status").textContent,
      /decryption key|decrypted/,
    );
  }
});
test("key backups contain the full private management URL and leave the status unchanged", async () => {
  for (const stored of [
    profile,
    await profileCrypto.encryptProfile(profile, testKey),
  ]) {
    const browser = await page({
      hash: `#${testKey}`,
      search: `?k=${secret}`,
      replies: [{ profile: stored }],
    });
    assert.equal(browser.get("download-key").disabled, false);
    assert.equal(browser.get("encryption-panel").hidden, false);
    const status = browser.get("form-status").textContent;
    browser.get("download-key").listeners.click();
    assert.equal(browser.downloads.length, 1);
    assert.equal(browser.downloads[0].name, "crashtap-decryption-key.txt");
    const backup = await browser.downloads[0].blob.text();
    assert.ok(backup.includes(`CrashTap decryption key: ${testKey}`));
    assert.ok(
      backup.includes(
        `Private management URL: https://ice.example/m/${token}?k=${secret}#${testKey}`,
      ),
    );
    assert.equal(browser.get("form-status").textContent, status);
  }
});

test("profile forms put the key card before saving and the sharing warning directly under Identity", () => {
  for (const mode of ["create", "manage"]) {
    const html = managementPage(mode);
    assert.match(
      html,
      /<section id="encryption-panel" class="key-card" aria-labelledby="encryption-title">/,
    );
    assert.match(
      html,
      /id="encryption-panel"[\s\S]*?<\/section>\s*<div class="actions"><button id="save-profile"/,
    );
    assert.match(
      html,
      /<section class="profile-identity"><h2>Identity<\/h2>\s*<p class="notice">Anyone with a complete working link/,
    );
    assert.ok(html.includes(">Add another emergency contact</button>"));
    assert.ok(html.includes("Every complete working link"));
    assert.ok(html.includes("Anyone holding one of these links can read"));
    assert.ok(
      html.indexOf("<h2>Identity</h2>") < html.indexOf('<p class="notice">'),
    );
    assert.ok(
      html.indexOf('<p class="notice">') <
        html.indexOf("<h2>Medical information</h2>"),
    );
    assert.match(
      html,
      /Emergency contacts <span class="muted">\(recommended\)<\/span>/,
    );
    assert.doesNotMatch(html, /key-backup-confirmed|after #/);
  }
});
test("medical switches default off and disabled drafts are excluded from signup", async () => {
  const browser = await page({
    mode: "create",
    hash: "",
    replies: [{ tagToken: token, editToken: secret }],
  });
  for (const name of ["allergies", "medications", "conditions", "notes"]) {
    assert.equal(browser.get(`${name}-enabled`).checked, false);
    assert.equal(browser.get(`${name}-enabled`).disabled, false);
    assert.equal(browser.get(name).disabled, false);
    assert.equal(browser.get(name).readOnly, true);
    assert.equal(browser.get(name).required, false);
    browser.get(name).value = "Disabled draft must not be published";
  }
  assert.equal(browser.get("physical-traits-enabled").checked, false);
  assert.equal(browser.get("physical-traits").hidden, true);
  for (const name of [
    "implants",
    "medicalHistory",
    "insuranceProvider",
    "carePreferences",
  ]) {
    assert.equal(browser.get(`${name}-enabled`).checked, false);
    assert.equal(browser.get(`${name}-enabled`).disabled, false);
  }
  for (const name of [
    "eyeColor",
    "heightCm",
    "weightKg",
    "implants",
    "medicalHistory",
    "insuranceProvider",
    "carePreferences",
  ]) {
    assert.equal(
      browser.get(name).disabled,
      ["eyeColor", "heightCm", "weightKg"].includes(name),
    );
    assert.equal(browser.get(name).required, false);
    browser.get(name).value = "Disabled draft must not be published";
  }
  for (const name of ["name", "birthYear", "bloodType"])
    browser.get(name).value = String(profile[name]);
  browser.get("consent").checked = true;
  browser.get("contacts").children[0].children.at(-1).listeners.click();
  await browser.submit();
  const submitted = browser.calls[0].plaintext.profile;
  assert.deepEqual(submitted, {
    ...profile,
    allergies: [],
    medications: [],
    conditions: [],
    contacts: [],
  });
});

test("physical traits restore as one group without disabling independent medical details", async () => {
  const details = {
    eyeColor: "Brown",
    heightCm: 175.5,
    weightKg: 70.25,
    implants: ["Pacemaker", "Hip replacement"],
    medicalHistory: "Previous cardiac surgery.",
    insuranceProvider: "Example health fund",
    carePreferences: "Contact my family about religious preferences.",
  };
  const browser = await page({
    replies: [
      { profile: { ...profile, ...details } },
      { ok: true },
      { ok: true },
      { ok: true },
    ],
  });
  assert.equal(browser.get("physical-traits-enabled").checked, true);
  assert.equal(browser.get("physical-traits").hidden, false);
  for (const name of Object.keys(details))
    assert.equal(browser.get(name).disabled, false);
  assert.equal(browser.get("implants").value, "Pacemaker\nHip replacement");
  await browser.submit();
  assert.deepEqual(browser.calls[1].plaintext.profile, {
    ...profile,
    ...details,
  });
  browser.get("physical-traits-enabled").checked = false;
  browser.get("physical-traits-enabled").listeners.change();
  assert.equal(browser.get("physical-traits").hidden, true);
  assert.equal(browser.get("heightCm").disabled, true);
  assert.equal(browser.get("heightCm").value, "175.5");
  assert.equal(browser.get("implants").disabled, false);
  assert.equal(browser.get("medicalHistory-enabled").checked, true);
  await browser.submit();
  const { eyeColor, heightCm, weightKg, ...medicalDetails } = details;
  assert.deepEqual(browser.calls[2].plaintext.profile, {
    ...profile,
    ...medicalDetails,
  });
  browser.get("physical-traits-enabled").checked = true;
  browser.get("physical-traits-enabled").listeners.change();
  browser.get("heightCm").value = "";
  await browser.submit();
  const { heightCm: omittedHeight, ...remaining } = details;
  assert.deepEqual(browser.calls[3].plaintext.profile, {
    ...profile,
    ...remaining,
  });
});

test("unit defaults and display rounding handle locales and feet/inches carry", () => {
  for (const locale of ["en-US", "es-US", "my-MM", "en-LR"])
    assert.equal(units.localeUnits(locale), "imperial");
  for (const locale of ["de-DE", "en-GB", "en-CA", "fr", undefined])
    assert.equal(units.localeUnits(locale), "metric");
  assert.equal(units.formatHeight(182.8, "imperial"), "6 ft 0 in");
  assert.equal(units.formatHeight(175.54, "metric"), "175.5 cm");
  assert.equal(units.formatWeight(70.25, "metric"), "70.3 kg");
  assert.equal(units.formatWeight(70.25, "imperial"), "155 lb");
});

test("unit switches sit in compact footers after measurements in the reader and editor", () => {
  const reader = emergencyPage({ ...profile, heightCm: 175 }, token);
  assert.match(
    reader,
    /<\/dl><\/div><div class="card-footer unit-footer" hidden><label class="field-toggle unit-toggle"><span>Metric<\/span><input id="display-units" type="checkbox" role="switch" aria-label="Use imperial height and weight units"><span>Imperial<\/span><\/label><\/div><\/section>/,
  );
  assert.ok(!emergencyPage(profile, token).includes('id="display-units"'));
  for (const mode of ["create", "manage"]) {
    const editor = managementPage(mode);
    assert.ok(
      editor.indexOf('id="measurement-units"') >
        editor.indexOf('id="weightPounds"'),
    );
    assert.match(
      editor,
      /<div class="card-footer unit-footer"><label class="field-toggle unit-toggle"><span>Metric<\/span><input id="measurement-units" type="checkbox" role="switch" aria-label="Use imperial height and weight units" disabled>/,
    );
    assert.doesNotMatch(editor, /<select id="measurement-units"/);
  }
});

test("switching units preserves exact measurements while imperial edits convert to metric", async () => {
  const measured = { ...profile, heightCm: 175.54, weightKg: 70.256 };
  const browser = await page({
    replies: [{ profile: measured }, { ok: true }, { ok: true }, { ok: true }],
  });
  const switchUnits = (value) => {
    browser.get("measurement-units").checked = value === "imperial";
    browser.get("measurement-units").listeners.change();
  };
  for (let count = 0; count < 3; count++) {
    switchUnits("imperial");
    assert.equal(browser.get("heightFeet").value, "5");
    assert.equal(browser.get("heightInches").value, "9");
    assert.equal(browser.get("weightPounds").value, "154.9");
    assert.equal(browser.get("heightCm").disabled, true);
    assert.equal(browser.get("heightFeet").disabled, false);
    switchUnits("metric");
  }
  await browser.submit();
  assert.deepEqual(browser.calls[1].plaintext.profile, measured);
  switchUnits("imperial");
  browser.get("weightPounds").value = "180";
  await browser.submit();
  assert.deepEqual(browser.calls[2].plaintext.profile, {
    ...measured,
    weightKg: 180 * units.KG_PER_POUND,
  });
  browser.get("heightFeet").value = "6";
  browser.get("heightInches").value = "";
  browser.get("weightPounds").value = "";
  await browser.submit();
  const { weightKg, ...withoutWeight } = measured;
  assert.deepEqual(browser.calls[3].plaintext.profile, {
    ...withoutWeight,
    heightCm: 182.88,
  });
});

test("imperial drafts respect the physical-traits switch and reject out-of-range converted values", async () => {
  const browser = await page({
    replies: [
      { profile: { ...profile, heightCm: 175 } },
      { ok: true },
      { ok: true },
    ],
  });
  browser.get("measurement-units").checked = true;
  browser.get("measurement-units").listeners.change();
  browser.get("heightFeet").value = "";
  browser.get("heightInches").value = "10";
  browser.get("weightPounds").value = "100";
  browser.get("physical-traits-enabled").checked = false;
  browser.get("physical-traits-enabled").listeners.change();
  assert.equal(browser.get("measurement-units").disabled, true);
  assert.equal(browser.get("heightInches").disabled, true);
  await browser.submit();
  assert.deepEqual(browser.calls[1].plaintext.profile, profile);
  browser.get("physical-traits-enabled").checked = true;
  browser.get("physical-traits-enabled").listeners.change();
  await browser.submit();
  assert.deepEqual(browser.calls[2].plaintext.profile, {
    ...profile,
    heightCm: 25.4,
    weightKg: 100 * units.KG_PER_POUND,
  });
  browser.get("heightFeet").value = "9";
  browser.get("heightInches").value = "11";
  await browser.submit();
  assert.equal(browser.calls.length, 3);
  assert.match(browser.get("form-status").textContent, /Error: Height/);
});

test("each additional medical switch removes only its own field and preserves its draft", async () => {
  const details = {
    eyeColor: "Brown",
    heightCm: 175.5,
    implants: ["Pacemaker"],
    medicalHistory: "Previous cardiac surgery.",
    insuranceProvider: "Example health fund",
    carePreferences: "Contact my family about religious preferences.",
  };
  for (const name of [
    "implants",
    "medicalHistory",
    "insuranceProvider",
    "carePreferences",
  ]) {
    const browser = await page({
      replies: [
        { profile: { ...profile, ...details } },
        { ok: true },
        { ok: true },
      ],
    });
    const draft = browser.get(name).value;
    assert.equal(browser.get(`${name}-enabled`).checked, true);
    browser.get(`${name}-enabled`).checked = false;
    browser.get(`${name}-enabled`).listeners.change();
    assert.equal(browser.get(name).disabled, false);
    assert.equal(browser.get(name).readOnly, true);
    assert.equal(browser.get(name).value, draft);
    await browser.submit();
    const remaining = Object.fromEntries(
      Object.entries(details).filter(([field]) => field !== name),
    );
    assert.deepEqual(browser.calls[1].plaintext.profile, {
      ...profile,
      ...remaining,
    });
    browser.get(`${name}-enabled`).checked = true;
    browser.get(`${name}-enabled`).listeners.change();
    assert.equal(browser.get(name).disabled, false);
    assert.equal(browser.get(name).value, draft);
    await browser.submit();
    assert.deepEqual(browser.calls[2].plaintext.profile, {
      ...profile,
      ...details,
    });
  }
});

test("editing puts physical traits below blood type, extra medical fields after conditions, and notes last", () => {
  for (const mode of ["create", "manage"]) {
    const html = managementPage(mode);
    const order = [
      "bloodType",
      "physical-traits-enabled",
      "eyeColor",
      "heightCm",
      "weightKg",
      "allergies",
      "medications",
      "conditions",
      "implants",
      "medicalHistory",
      "insuranceProvider",
      "carePreferences",
      "add-contact",
      "notes",
    ].map((name) => html.indexOf(`id="${name}"`));
    assert.ok(
      order.every(
        (position, index) =>
          position >= 0 && (index === 0 || position > order[index - 1]),
      ),
    );
    for (const name of [
      "implants",
      "medicalHistory",
      "insuranceProvider",
      "carePreferences",
    ]) {
      assert.ok(
        html.includes(
          `id="${name}-enabled" type="checkbox" role="switch" aria-controls="${name}"`,
        ),
      );
    }
    assert.ok(!html.includes('id="additional-details-enabled"'));
  }
});

test("additional details render safely while ICE contacts still precede medical cards", () => {
  const html = emergencyPage(
    {
      ...profile,
      eyeColor: "<img src=x>",
      heightCm: 175.5,
      weightKg: 70.25,
      implants: ["Pacemaker <script>"],
      medicalHistory: "**Previous surgery**",
      insuranceProvider: "Provider <img>",
      carePreferences: "**Discuss preferences**",
    },
    token,
  );
  assert.ok(html.includes('data-cm="175.5">175.5 cm</dd>'));
  assert.ok(html.includes('data-kg="70.25">70.3 kg</dd>'));
  assert.ok(html.includes("&lt;img src=x&gt;"));
  assert.ok(html.includes("Pacemaker &lt;script&gt;"));
  assert.ok(html.includes("Provider &lt;img&gt;"));
  assert.ok(html.includes("<strong>Previous surgery</strong>"));
  assert.ok(html.includes("<strong>Discuss preferences</strong>"));
  assert.ok(
    html.indexOf("<h2>Emergency contacts</h2>") <
      html.indexOf("<h2>Implants</h2>"),
  );
  assert.doesNotMatch(html, /<img\b/);
  assert.match(
    html,
    /<script src="\/assets\/display-units.js\?v=unit-toggle-v2" defer><\/script>/,
  );
  const legacy = emergencyPage(profile, token);
  for (const title of [
    "Implants",
    "Medical history",
    "Insurance provider",
    "Care or religious preferences",
  ]) {
    assert.ok(!legacy.includes(`<h2>${title}</h2>`));
  }
});

test("editing restores enabled medical fields and notes; disabling excludes data but preserves the unsaved draft", async () => {
  const notes = "## Important\n\n**Call** the supplied emergency contact.";
  const existing = { ...profile, allergies: [], conditions: [], notes };
  const browser = await page({
    replies: [{ profile: existing }, { ok: true }, { ok: true }],
  });
  for (const name of ["allergies", "conditions"]) {
    assert.equal(browser.get(`${name}-enabled`).checked, false);
    assert.equal(browser.get(name).disabled, false);
    assert.equal(browser.get(name).readOnly, true);
  }
  for (const name of ["medications", "notes"]) {
    assert.equal(browser.get(`${name}-enabled`).checked, true);
    assert.equal(browser.get(name).disabled, false);
    assert.equal(browser.get(name).required, true);
    browser.get(`${name}-enabled`).checked = false;
    browser.get(`${name}-enabled`).listeners.change();
    assert.equal(browser.get(name).disabled, false);
    assert.equal(browser.get(name).readOnly, true);
    assert.equal(browser.get(name).required, false);
  }
  assert.equal(browser.get("notes").value, notes);
  assert.equal(
    browser.get("medications").value,
    profile.medications.join("\n"),
  );
  browser.get("allergies-enabled").checked = true;
  browser.get("allergies-enabled").listeners.change();
  assert.equal(browser.get("allergies").disabled, false);
  assert.equal(browser.get("allergies").focused, true);
  browser.get("allergies").value = "Penicillin";
  await browser.submit();
  const submitted = browser.calls[1].plaintext.profile;
  assert.deepEqual(submitted, {
    ...profile,
    allergies: ["Penicillin"],
    medications: [],
    conditions: [],
  });
  browser.get("notes-enabled").checked = true;
  browser.get("notes-enabled").listeners.change();
  assert.equal(browser.get("notes").disabled, false);
  assert.equal(browser.get("notes").value, notes);
  await browser.submit();
  assert.deepEqual(browser.calls[2].plaintext.profile, {
    ...submitted,
    notes,
  });
});

test("contacts can be added up to five, removed without mixing fields, and saved as an empty list", async () => {
  const browser = await page({
    replies: [{ profile }, { ok: true }, { ok: true }],
  });
  assert.equal(browser.get("contacts").children.length, 2);
  for (let index = 3; index <= 5; index++) {
    browser.get("add-contact").listeners.click();
    browser.get(`contact-${index}-name`).value = `Contact ${index}`;
    browser.get(`contact-${index}-relationship`).value = "Friend";
    browser.get(`contact-${index}-phone`).value = `+44 7700 90000${index}`;
  }
  assert.equal(browser.get("add-contact").disabled, true);
  browser.get("add-contact").listeners.click();
  assert.equal(browser.get("contacts").children.length, 5);
  await browser.submit();
  const saved = browser.calls[1].plaintext.profile.contacts;
  assert.equal(saved.length, 5);
  assert.deepEqual(saved.slice(0, 2), profile.contacts);
  const first = browser.get("contacts").children[0];
  first.children.at(-1).listeners.click();
  assert.equal(browser.get("add-contact").disabled, false);
  assert.equal(
    browser.get("contacts").children[0].children[0].textContent,
    "Emergency contact 1",
  );
  assert.equal(browser.get("contact-2-name").value, profile.contacts[1].name);
  for (const group of [...browser.get("contacts").children])
    group.children.at(-1).listeners.click();
  assert.equal(browser.get("contacts").children.length, 0);
  await browser.submit();
  assert.deepEqual(browser.calls[2].plaintext.profile.contacts, []);
});

test("clicking an inactive medical text field enables only that field and retains its draft", async () => {
  const browser = await page();
  for (const name of [
    "allergies",
    "medications",
    "conditions",
    "implants",
    "medicalHistory",
    "insuranceProvider",
    "carePreferences",
    "notes",
  ]) {
    const toggle = browser.get(`${name}-enabled`);
    toggle.checked = false;
    toggle.listeners.change();
    const field = browser.get(name);
    field.value = "Saved draft";
    assert.equal(field.readOnly, true);
    const before = browser.get("insuranceProvider-enabled").checked;
    field.listeners.click();
    assert.equal(toggle.checked, true);
    assert.equal(field.readOnly, false);
    assert.equal(field.value, "Saved draft");
    field.listeners.blur();
    assert.equal(toggle.checked, true);
    if (name !== "insuranceProvider")
      assert.equal(browser.get("insuranceProvider-enabled").checked, before);
  }
});

test("empty and whitespace-only optional fields switch off on blur without affecting other entries", async () => {
  const browser = await page();
  for (const [name, value] of [
    ["allergies", ""],
    ["notes", " \n\t "],
    ["insuranceProvider", "   "],
  ]) {
    const field = browser.get(name);
    field.listeners.click();
    field.value = value;
    const other = browser.get("medications-enabled").checked;
    field.listeners.blur();
    assert.equal(browser.get(`${name}-enabled`).checked, false);
    assert.equal(field.readOnly, true);
    assert.equal(field.required, false);
    assert.equal(browser.get("medications-enabled").checked, other);
  }
});

test("clicks cannot enable medical fields while saving or before authentication", async () => {
  const browser = await page({ replies: [{ profile }, { ok: true }] });
  browser.get("medications").value = "";
  const saving = browser.submit();
  assert.equal(browser.get("profile-fields").disabled, true);
  browser.get("insuranceProvider").listeners.click();
  assert.equal(browser.get("insuranceProvider-enabled").checked, false);
  browser.get("medications").listeners.blur();
  assert.equal(browser.get("medications-enabled").checked, true);
  await saving;
  const missing = await page({ hash: "" });
  missing.get("notes").listeners.click();
  assert.equal(missing.get("notes-enabled").checked, false);
  assert.equal(missing.get("notes").disabled, true);
});

test("new profiles start with an expanded removable contact and can be submitted with none", async () => {
  const browser = await page({
    mode: "create",
    hash: "",
    replies: [{ tagToken: token, editToken: secret }],
  });
  assert.equal(browser.get("contacts").children.length, 1);
  for (const name of ["name", "relationship", "phone"]) {
    assert.equal(browser.get(`contact-1-${name}`).disabled, false);
    assert.equal(browser.get(`contact-1-${name}`).required, true);
  }
  const remove = browser.get("contacts").children[0].children.at(-1);
  assert.equal(remove.textContent, "Remove this contact");
  remove.listeners.click();
  assert.equal(browser.get("contacts").children.length, 0);
  for (const name of ["name", "birthYear", "bloodType"])
    browser.get(name).value = String(profile[name]);
  for (const name of ["allergies", "medications", "conditions"])
    browser.get(name).value = profile[name].join("\n");
  browser.get("consent").checked = true;
  await browser.submit();
  assert.deepEqual(browser.calls[0].plaintext.profile.contacts, []);
  assert.equal(browser.navigated(), `/m/${token}?k=${secret}#${testKey}`);
});

test("emergency contacts follow identity before medical details, with heading bars and phone icons", () => {
  for (const count of [0, 5]) {
    const contacts = Array.from({ length: count }, (_, index) => ({
      ...profile.contacts[0],
      name: `Contact ${index + 1}`,
    }));
    const html = emergencyPage({ ...profile, contacts }, token);
    const headings = [
      ...html.matchAll(/<header class="card-header"><h[12]>([^<]*)/g),
    ].map((match) => match[1]);
    assert.deepEqual(headings, [
      profile.name,
      ...(count ? ["Emergency contacts"] : []),
      "Allergies",
      "Medications",
      "Medical conditions",
    ]);
    assert.equal(
      (html.match(/class="card-header"/g) ?? []).length,
      count ? 5 : 4,
    );
    assert.equal(
      (html.match(/class="card-body"/g) ?? []).length,
      count ? 5 : 4,
    );
    assert.equal((html.match(/href="tel:/g) ?? []).length, count);
    assert.equal(
      (
        html.match(
          /<div class="contact-line"><h3>[^<]*<\/h3><a class="phone"[^>]*>[\s\S]*?<\/a><\/div><p class="muted">/g,
        ) ?? []
      ).length,
      count,
    );
    assert.equal(
      (html.match(/class="phone-icon"[^>]*aria-hidden="true"/g) ?? []).length,
      count,
    );
    assert.equal(html.includes("<h2>Emergency contacts</h2>"), count > 0);
    assert.equal(
      (
        html.match(
          /<header class="card-header"><h2>Emergency contacts<\/h2><p class="card-hint muted">Tap a number to call\.<\/p><\/header>/g,
        ) ?? []
      ).length,
      count ? 1 : 0,
    );
    assert.ok(!/<div class="card-body"><p[^>]*>Tap a number/.test(html));
    assert.ok(!/<script\b/.test(html));
    assert.ok(!html.includes("https://github.com/jowlo/crashtap"));
  }
});

test("empty medical sections show None; absent or empty notes have no emergency card", () => {
  for (const notes of [undefined, "", " \n "]) {
    const html = emergencyPage(
      { ...profile, allergies: [], medications: [], conditions: [], notes },
      token,
    );
    assert.equal(
      (html.match(/<div class="card-body"><p>None<\/p><\/div>/g) ?? []).length,
      3,
    );
    assert.ok(!html.includes("<h2>Additional notes</h2>"));
    assert.ok(!html.includes('class="markdown-notes"'));
  }
});

test("additional notes render Markdown as script-free content without HTML, unsafe links or remote images", () => {
  const notes = `# Important

**Bold**, *emphasis* and \`inline code\`.

- First instruction
- [Call](tel:+447700900001)

[More information](https://clinic.example/?a=1&b=2)

> Quoted instruction

\`\`\`
<code sample>
\`\`\``;
  const html = emergencyPage({ ...profile, notes }, token);
  assert.ok(html.includes("<h2>Additional notes</h2>"));
  assert.ok(html.includes("<h3>Important</h3>"));
  assert.ok(html.includes("<strong>Bold</strong>"));
  assert.ok(html.includes("<em>emphasis</em>"));
  assert.ok(html.includes("<code>inline code</code>"));
  assert.match(html, /<ul>\s*<li>First instruction<\/li>/);
  assert.ok(
    html.includes('href="tel:+447700900001" rel="noreferrer nofollow"'),
  );
  assert.ok(
    html.includes(
      'href="https://clinic.example/?a=1&amp;b=2" rel="noreferrer nofollow"',
    ),
  );
  assert.match(html, /<blockquote>\s*<p>Quoted instruction<\/p>/);
  assert.ok(html.includes("<pre><code>&lt;code sample&gt;"));
  assert.ok(!/<script\b/.test(html));
  for (const malicious of [
    '<script src="https://tracking.example/script.js"></script>',
    '</div><img src="https://tracking.example/pixel" onerror="alert(1)">',
    '<svg onload="alert(1)"><script>alert(1)</script></svg>',
    "<style>body{display:none}</style>",
    "[Click](javascript:alert(1))",
    "[Click](java&#x73;cript:alert(1))",
    "[Click](data:text/html,evil)",
    "[Click](vbscript:msgbox(1))",
    '[Click](https://clinic.example/"onmouseover="alert(1))',
    "![External image](https://tracking.example/pixel)",
    "![Reference image][image]\n\n[image]: https://tracking.example/pixel",
    "![![Nested image](https://tracking.example/inner)](https://tracking.example/outer)",
    "[![Click](javascript:alert(1))](javascript:alert(1))",
  ]) {
    for (const field of ["notes", "medicalHistory", "carePreferences"]) {
      const output = emergencyPage({ ...profile, [field]: malicious }, token);
      const body = output.match(
        /<div class="markdown-notes">([\s\S]*?)<\/div>/,
      )[1];
      assert.doesNotMatch(
        body,
        /<(?:script|img|svg|style|iframe|object|embed|form|input)\b/i,
      );
      assert.doesNotMatch(body, /<[^>]*\s(?:on\w+|style|src)\s*=/i);
      assert.doesNotMatch(body, /href="(?:javascript|data|vbscript):/i);
      assert.equal((output.match(/<img\b/g) ?? []).length, 0);
    }
  }
});

test("management loads/saves/deletes only its tag using the authorization header; copying keeps the full fragment", async () => {
  const browser = await page({
    replies: [{ profile }, { ok: true }, { ok: true }],
  });
  assert.equal(browser.get("name").value, profile.name);
  assert.equal(browser.get("profile-fields").disabled, false);
  assert.equal(browser.get("notes-enabled").checked, false);
  assert.equal(browser.get("notes").disabled, false);
  assert.equal(browser.get("notes").readOnly, true);
  assert.equal(browser.get("medications-enabled").checked, true);
  browser.get("name").value = "Changed Rider";
  await browser.submit();
  assert.match(browser.get("form-status").textContent, /Profile encrypted/);
  assert.equal(browser.calls[1].plaintext.profile.name, "Changed Rider");
  await browser.get("copy-link").listeners.click();
  assert.equal(
    browser.copied(),
    `https://ice.example/m/${token}?k=${secret}#${testKey}`,
  );
  await browser.get("delete-tag").listeners.click();
  assert.equal(browser.calls.length, 2);
  browser.get("confirm-delete").checked = true;
  browser.get("confirm-delete").listeners.change();
  await browser.get("delete-tag").listeners.click();
  assert.equal(browser.get("profile-fields").disabled, true);
  assert.equal(browser.get("profile-form").hidden, true);
  assert.equal(browser.get("access-panel").hidden, true);
  for (const call of browser.calls) {
    assert.equal(call.url, `/m/${token}/data`);
    assert.ok(!call.url.includes(secret));
    assert.equal(call.options.headers.Authorization, `Bearer ${secret}`);
  }
  assert.deepEqual(
    browser.calls.map((call) => call.options.method),
    ["GET", "PUT", "DELETE"],
  );
});

test("incomplete credentials and failed loads cannot enable editing; failed saves remain retryable", async () => {
  const missing = await page({ hash: "" });
  assert.equal(missing.calls.length, 0);
  assert.equal(missing.get("profile-fields").disabled, true);
  for (const name of ["allergies", "medications", "conditions", "notes"]) {
    assert.equal(missing.get(`${name}-enabled`).disabled, true);
    assert.equal(missing.get(name).disabled, true);
  }
  assert.match(
    missing.get("form-status").textContent,
    /complete private edit link/,
  );
  const invalid = await page({
    replies: [{ status: 401, body: { error: "Invalid edit link." } }],
  });
  assert.equal(invalid.get("profile-fields").disabled, true);
  assert.match(invalid.get("form-status").textContent, /Invalid edit link/);
  const failure = await page({
    replies: [{ profile }, new Error("offline"), { ok: true }],
  });
  await failure.submit();
  assert.match(
    failure.get("form-status").textContent,
    /Error: Could not reach/,
  );
  assert.equal(failure.get("profile-fields").disabled, false);
  await failure.submit();
  assert.match(failure.get("form-status").textContent, /Profile encrypted/);
});

test("D1 failures are explicit 503s, not success-shaped missing profiles", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  const result = await worker.fetch(
    new Request(`https://ice.example/r/${token}`),
    {
      DB: {
        prepare() {
          throw new Error("PRIVATE DATABASE DETAIL");
        },
      },
    },
  );
  assert.equal(result.status, 503);
  assert.equal(result.headers.get("cache-control"), "no-store");
  assert.ok(!(await result.text()).includes("PRIVATE DATABASE DETAIL"));
  assert.equal(log.mock.calls.length, 1);
});
