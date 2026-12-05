import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";
import jsQR from "jsqr";
import worker from "../src/worker.js";
import * as profileCrypto from "../src/browser/crypto.js";

const qrSource = await readFile(
  new URL("../node_modules/qrcode-generator/dist/qrcode.js", import.meta.url),
  "utf8",
);
const source = await readFile(
  new URL("../src/static/assets/write-tag.js", import.meta.url),
  "utf8",
);
const token = "AbCdEfGhIjKlMnOpQrStUw";
const riderUrl = `https://ice.example.com/r/${token}`;

test("writer separates NFC setup, emergency QR downloads and final testing with escaped owner details", async () => {
  const name = '<img src=x onerror="alert(1)"> & Test Rider';
  const profile = {
    name,
    birthYear: 1990,
    bloodType: "Unknown",
    allergies: [],
    medications: [],
    conditions: [],
    contacts: [],
    notes: "Fictional additional medical notes",
  };
  const response = await worker.fetch(
    new Request(riderUrl.replace("/r/", "/w/")),
    {
      DB: {
        prepare() {
          return {
            bind() {
              return {
                async first() {
                  return { profile_json: JSON.stringify(profile) };
                },
              };
            },
          };
        },
      },
    },
  );
  assert.equal(response.status, 200);
  const html = await response.text();
  const title =
    "Write an NFC tag for &lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; Test Rider";
  assert.ok(html.includes(`<title>${title}</title>`));
  assert.ok(html.includes(`<h1>${title}</h1>`));
  assert.equal((html.match(/<img\b/g) ?? []).length, 0);
  for (const file of ["icon.svg", "icon-text-path.svg"]) {
    assert.ok(html.includes(`href="/assets/${file}" download="${file}"`));
  }
  assert.ok(!html.includes(profile.notes));
  assert.ok(html.includes('<div id="write-controls" hidden>'));
  const guidance = html.indexOf('<div id="unsupported-browser"');
  const warning = html.indexOf("Writing replaces existing tag contents.");
  assert.ok(html.indexOf('id="write-tag"') < warning && warning < guidance);
  assert.ok(html.includes('aria-describedby="overwrite-warning"'));
  assert.ok(html.includes('class="notice writer-overwrite"'));
  assert.ok(!html.includes("confirm-write"));
  assert.ok(html.indexOf("Chrome on an NFC-enabled Android phone") > guidance);
  assert.equal(
    (html.match(/Chrome on an NFC-enabled Android phone/g) ?? []).length,
    1,
  );
  const writing = html.indexOf('id="write-tag"');
  const emergency = html.indexOf('id="rider-link"');
  const handoff = html.indexOf('<div id="phone-handoff"');
  assert.ok(handoff < guidance);
  assert.ok(html.includes('Open <a id="writer-phone-link">this page</a> in'));
  assert.ok(!html.includes(">Open this writer page</a>"));
  assert.ok(
    guidance < html.indexOf('id="writer-qr"') &&
      html.indexOf('id="writer-qr"') < html.indexOf("</div>", guidance),
  );
  const qr = html.indexOf('<section id="emergency-qr-section"');
  const after = html.indexOf("<summary>After writing your tag</summary>");
  assert.ok(
    writing >= 0 &&
      writing < handoff &&
      handoff < qr &&
      qr < emergency &&
      emergency < after,
  );
  assert.ok(!html.includes("On your Computer?"));
  const disclosures = [...html.matchAll(/<details\b([^>]*)>/g)];
  assert.equal(disclosures.length, 2);
  assert.ok(html.includes('class="writer-page"'));
  assert.ok(html.includes("/assets/style.css?v=writer-controls-v11"));
  assert.ok(html.includes("/assets/write-tag.js?v=writer-navigation-v12"));
  assert.ok(html.includes('aria-label="Copy complete emergency link"'));
  assert.ok(html.includes('id="nfc-title">Write an NFC tag</h2>'));
  assert.ok(
    html.includes('id="emergency-qr-title">Print an emergency QR code</h2>'),
  );
  assert.ok(
    html.includes('id="check-title">Check your finished tag or QR code</h2>'),
  );
  for (const [, attributes] of disclosures)
    assert.doesNotMatch(attributes, /\bopen\b/);
});

function writer({
  Reader,
  path = `/w/${token}`,
  origin = "https://ice.example.com",
  secure = true,
  qrAvailable = true,
  canvasAvailable = true,
  hash = "#unused-fragment",
  encrypted = false,
  clipboardWrite = async () => {},
} = {}) {
  const elements = new Map();
  for (const id of [
    "write-tag",
    "jump-nfc-setup",
    "jump-emergency-qr",
    "nfc-setup",
    "cancel-write",
    "write-controls",
    "unsupported-browser",
    "write-status",
    "rider-link",
    "tag-url",
    "copy-link-status",
    "phone-handoff",
    "writer-qr",
    "writer-phone-link",
    "writer-qr-status",
    "emergency-qr-section",
    "emergency-qr",
    "emergency-qr-status",
    "download-emergency-qr-png",
    "download-emergency-qr-svg",
  ]) {
    elements.set(id, {
      disabled: id === "write-tag",
      hidden: [
        "cancel-write",
        "rider-link",
        "phone-handoff",
        "write-controls",
        "unsupported-browser",
        "emergency-qr-section",
        "download-emergency-qr-png",
        "download-emergency-qr-svg",
      ].includes(id),
      checked: false,
      dataset: { encrypted: String(encrypted) },
      textContent: "",
      innerHTML: "",
      listeners: {},
      append(child) {
        this.textContent += `\n${child.textContent}`;
        this.successDetails = child;
      },
      addEventListener(event, handler) {
        this.listeners[event] = handler;
      },
      scrollIntoView() {
        this.scrolled = true;
      },
      focus() {
        this.focused = true;
      },
    });
  }
  let onTimeout;
  let canvas;
  let pixels;
  const errors = [];
  const ready = runInNewContext(
    qrAvailable ? `${qrSource}\n${source}` : source,
    {
      CrashTapCrypto: profileCrypto,
      document: {
        getElementById: (id) => elements.get(id),
        querySelector: () => ({ textContent: "" }),
        createElement(tag) {
          if (tag === "p") return { tagName: "P", textContent: "" };
          canvas = {
            width: 0,
            height: 0,
            getContext() {
              if (!canvasAvailable) return null;
              pixels = new Uint8ClampedArray(canvas.width * canvas.height * 4);
              return {
                fillStyle: "",
                fillRect(left, top, width, height) {
                  const shade = this.fillStyle === "#fff" ? 255 : 0;
                  for (let y = top; y < top + height; y++) {
                    for (let x = left; x < left + width; x++) {
                      const offset = (y * canvas.width + x) * 4;
                      pixels[offset] =
                        pixels[offset + 1] =
                        pixels[offset + 2] =
                          shade;
                      pixels[offset + 3] = 255;
                    }
                  }
                },
              };
            },
            toDataURL(type) {
              return `data:${type};base64,fixture`;
            },
          };
          return canvas;
        },
      },
      window: {
        location: {
          origin,
          hostname: new URL(origin).hostname,
          pathname: path,
          search: "?unused-query=1",
          hash,
        },
        isSecureContext: secure,
        NDEFReader: Reader,
      },
      AbortController,
      AbortSignal,
      navigator: { clipboard: { writeText: clipboardWrite } },
      fetch: async () =>
        new Response(
          JSON.stringify({
            profile: await profileCrypto.encryptProfile(
              {
                name: "Encrypted writer example",
                birthYear: 1990,
                bloodType: "Unknown",
                allergies: [],
                medications: [],
                conditions: [],
                contacts: [],
              },
              profileCrypto.readKey(hash),
            ),
          }),
          { headers: { "Content-Type": "application/json" } },
        ),
      console: { error: (...args) => errors.push(args) },
      setTimeout(callback) {
        onTimeout = callback;
        return 1;
      },
      clearTimeout() {
        onTimeout = undefined;
      },
    },
  );

  return {
    ready,
    get: (id) => elements.get(id),
    errors,
    pngPixels: () => pixels,
    pngCanvas: () => canvas,
    click: (id) => elements.get(id).listeners.click(),
    timeout: () => onTimeout(),
  };
}

test("setup navigation scrolls and focuses sections without changing keyed links", async () => {
  const hash = `#${profileCrypto.generateKey()}`;
  const page = writer({ hash, encrypted: true });
  await page.ready;
  for (const [button, section] of [
    ["jump-nfc-setup", "nfc-setup"],
    ["jump-emergency-qr", "emergency-qr-section"],
  ]) {
    assert.equal(page.get(button).disabled, false);
    await page.click(button);
    assert.equal(page.get(section).scrolled, true);
    assert.equal(page.get(section).focused, true);
    assert.equal(page.get("rider-link").href, `${riderUrl}${hash}`);
    assert.equal(page.get("emergency-qr-section").hidden, false);
  }
});

test("clicking the emergency URL copies its complete key-bearing link and reports clipboard failures", async () => {
  const hash = `#${profileCrypto.generateKey()}`;
  let copied;
  const page = writer({
    hash,
    clipboardWrite: async (value) => {
      copied = value;
    },
  });
  await page.click("tag-url");
  assert.equal(copied, `${riderUrl}${hash}`);
  assert.match(page.get("copy-link-status").textContent, /copied/);

  const failed = writer({
    clipboardWrite: async () => {
      throw new Error("Permission denied");
    },
  });
  await failed.click("tag-url");
  assert.match(
    failed.get("copy-link-status").textContent,
    /Clipboard access failed.*manually/,
  );
});

test("encrypted NFC and both QR links retain only the decryption key; missing keys cannot produce unusable tags", async () => {
  const key = profileCrypto.generateKey();
  let record;
  class Reader {
    async write(value) {
      record = value;
    }
  }
  const browser = writer({ Reader, hash: `#${key}`, encrypted: true });
  await browser.ready;
  assert.equal(browser.get("rider-link").href, `${riderUrl}#${key}`);
  assert.equal(
    decodeSvg(browser.get("emergency-qr").innerHTML),
    `${riderUrl}#${key}`,
  );
  assert.equal(
    decodeSvg(browser.get("writer-qr").innerHTML),
    `${riderUrl.replace("/r/", "/w/")}#${key}`,
  );
  await browser.click("write-tag");
  assert.deepEqual(JSON.parse(JSON.stringify(record)), {
    records: [{ recordType: "url", data: `${riderUrl}#${key}` }],
  });
  const missing = writer({ Reader, hash: "", encrypted: true });
  assert.equal(missing.get("write-controls").hidden, true);
  assert.equal(missing.get("emergency-qr-section").hidden, true);
  assert.match(missing.get("write-status").textContent, /decryption key/);
});

function decodeSvg(svg) {
  const size = Number(svg.match(/viewBox="0 0 (\d+) \d+"/)[1]);
  const pixels = new Uint8ClampedArray(size * size * 4).fill(255);
  for (const rect of svg.matchAll(/M(\d+),(\d+)l(\d+),0 0,(\d+)/g)) {
    const [left, top, width, height] = rect.slice(1).map(Number);
    for (let y = top; y < top + height; y++) {
      for (let x = left; x < left + width; x++) {
        const offset = (y * size + x) * 4;
        pixels[offset] = pixels[offset + 1] = pixels[offset + 2] = 0;
      }
    }
  }
  const decoded = jsQR(pixels, size, size);
  assert.ok(decoded, "The rendered QR SVG must decode successfully.");
  return decoded.data;
}

test("desktop QR handoff opens the same writer on a phone, without copying query strings or fragments", () => {
  for (const origin of [
    "https://ice.example.com",
    "https://longer-hostname-for-the-phone-handoff.example.com",
  ]) {
    const page = writer({ origin });
    const writerUrl = `${origin}/w/${token}`;
    assert.equal(page.get("phone-handoff").hidden, false);
    assert.equal(page.get("writer-phone-link").href, writerUrl);
    assert.equal(decodeSvg(page.get("writer-qr").innerHTML), writerUrl);
    assert.equal(page.get("writer-qr-status").textContent, "");
    assert.equal(page.errors.length, 0);
    assert.equal(page.get("write-tag").disabled, true);
  }
  const invalid = writer({ path: "/w/invalid" });
  assert.equal(invalid.get("phone-handoff").hidden, true);
  assert.equal(invalid.get("writer-qr").innerHTML, "");
});

test("printable SVG and PNG QR codes open the emergency page, not the writer or a private fragment", () => {
  for (const origin of [
    "https://ice.example.com",
    "https://another.example.com",
  ]) {
    const page = writer({ origin });
    const url = `${origin}/r/${token}`;
    assert.equal(page.get("emergency-qr-section").hidden, false);
    assert.equal(decodeSvg(page.get("emergency-qr").innerHTML), url);
    assert.equal(page.get("download-emergency-qr-svg").hidden, false);
    const svg = decodeURIComponent(
      page.get("download-emergency-qr-svg").href.split(",")[1],
    );
    assert.equal(decodeSvg(svg), url);
    assert.equal(page.get("download-emergency-qr-png").hidden, false);
    assert.match(
      page.get("download-emergency-qr-png").href,
      /^data:image\/png;base64,/,
    );
    const canvas = page.pngCanvas();
    assert.equal(
      jsQR(page.pngPixels(), canvas.width, canvas.height)?.data,
      url,
    );
    assert.equal(page.errors.length, 0);
  }
  const invalid = writer({ path: "/w/invalid" });
  assert.equal(invalid.get("emergency-qr-section").hidden, true);
  assert.equal(invalid.get("download-emergency-qr-svg").hidden, true);
});

test("PNG export failure retains the emergency SVG and reports the unavailable download", () => {
  const page = writer({ canvasAvailable: false });
  assert.equal(page.get("download-emergency-qr-svg").hidden, false);
  assert.equal(page.get("download-emergency-qr-png").hidden, true);
  assert.equal(decodeSvg(page.get("emergency-qr").innerHTML), riderUrl);
  assert.match(
    page.get("emergency-qr-status").textContent,
    /PNG download could not be generated/,
  );
  assert.equal(page.errors.length, 1);
});

test("missing QR generation shows an explicit link fallback without preventing NFC writing", async () => {
  let written;
  class Reader {
    write(message) {
      written = message;
      return Promise.resolve();
    }
  }
  const page = writer({ Reader, qrAvailable: false });
  assert.equal(
    page.get("writer-phone-link").href,
    `https://ice.example.com/w/${token}`,
  );
  assert.match(
    page.get("writer-qr-status").textContent,
    /could not be generated/,
  );
  assert.equal(page.get("writer-qr").hidden, true);
  assert.equal(page.errors.length, 2);
  assert.match(
    page.get("emergency-qr-status").textContent,
    /could not be generated/,
  );
  assert.equal(page.get("download-emergency-qr-png").hidden, true);
  assert.equal(page.get("download-emergency-qr-svg").hidden, true);
  await page.click("write-tag");
  assert.equal(written.records[0].data, riderUrl);
  assert.match(page.get("write-status").textContent, /Tag written/);
});

test("local-only QR links explain how to open the writer from another device", () => {
  for (const origin of [
    "http://127.0.0.1:8787",
    "http://localhost:8787",
    "http://[::1]:8787",
  ]) {
    const page = writer({ origin });
    assert.match(page.get("writer-qr-status").textContent, /local-only link/);
    assert.equal(
      decodeSvg(page.get("writer-qr").innerHTML),
      `${origin}/w/${token}`,
    );
  }
});

test("writer is unavailable on invalid URLs and insecure contexts without misleading browser guidance", async () => {
  let writes = 0;
  class Reader {
    write() {
      writes++;
      return Promise.resolve();
    }
  }
  for (const options of [
    { Reader, path: "/write" },
    { Reader, path: "/w/short" },
    { Reader, path: `/w/${token}/extra` },
    { Reader, path: `/r/${token}/write` },
    { Reader, secure: false },
  ]) {
    const page = writer(options);
    assert.equal(page.get("write-tag").disabled, true);
    assert.equal(page.get("write-controls").hidden, true);
    assert.equal(
      page.get("unsupported-browser").hidden,
      options.secure !== false,
    );
    assert.equal(page.get("write-status").hidden, false);
    assert.notEqual(page.get("write-status").textContent, "");
    await page.click("write-tag");
  }
  assert.equal(writes, 0);
});

test("unsupported browsers see guidance instead of writing controls, while links and phone handoff remain available", async () => {
  for (const Reader of [undefined, class ReadOnlyNfcReader {}]) {
    const page = writer({ Reader });
    assert.equal(page.get("write-controls").hidden, true);
    assert.equal(page.get("unsupported-browser").hidden, false);
    assert.equal(page.get("write-status").hidden, true);
    assert.equal(page.get("write-tag").disabled, true);
    assert.equal(page.get("rider-link").hidden, false);
    assert.equal(page.get("rider-link").href, riderUrl);
    assert.equal(page.get("phone-handoff").hidden, false);
    assert.equal(
      decodeSvg(page.get("writer-qr").innerHTML),
      `https://ice.example.com/w/${token}`,
    );
    await page.click("write-tag");
    assert.equal(page.get("write-tag").disabled, true);
  }
});

test("writes only on a user click, prevents concurrent writes and allows writing another tag after success", async () => {
  let message;
  let options;
  let finish;
  let writes = 0;
  class Reader {
    write(data, settings) {
      writes++;
      message = data;
      options = settings;
      return new Promise((resolve) => {
        finish = resolve;
      });
    }
  }
  const page = writer({ Reader });
  assert.equal(page.get("write-controls").hidden, false);
  assert.equal(page.get("unsupported-browser").hidden, true);
  assert.equal(page.get("write-status").hidden, true);
  assert.equal(page.get("write-status").textContent, "");
  assert.equal(page.get("tag-url").textContent, riderUrl);
  assert.equal(page.get("rider-link").href, riderUrl);
  assert.equal(writes, 0);
  assert.equal(page.get("write-tag").disabled, false);
  assert.equal(page.get("phone-handoff").hidden, true);
  const writing = page.click("write-tag");
  assert.equal(page.get("write-status").hidden, true);
  assert.equal(page.get("write-status").textContent, "");
  assert.equal(page.get("write-status").dataset.state, "writing");
  assert.equal(page.get("cancel-write").hidden, false);
  assert.equal(page.get("write-tag").hidden, true);
  assert.equal(page.get("write-tag").disabled, true);
  await page.click("write-tag");
  assert.equal(writes, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(message)), {
    records: [{ recordType: "url", data: riderUrl }],
  });
  assert.equal(options.overwrite, true);
  assert.equal(options.signal.aborted, false);
  finish();
  await writing;
  assert.match(
    page.get("write-status").textContent,
    /Tag written[\s\S]*verify/,
  );
  assert.equal(page.get("write-status").successDetails.tagName, "P");
  assert.equal(page.get("write-status").dataset.state, "success");
  assert.equal(page.get("write-status").hidden, false);
  assert.equal(page.get("write-tag").hidden, false);
  assert.equal(page.get("write-tag").disabled, false);
  assert.equal(page.get("cancel-write").hidden, true);
});

test("permission, hardware and write failures are explicit and retryable", async () => {
  for (const [name, expected] of [
    ["NotAllowedError", /permission was denied/],
    ["NotSupportedError", /unavailable/],
    ["NotReadableError", /Could not access NFC/],
    ["NetworkError", /could not be written/],
    ["AbortError", /interrupted/],
    ["UnexpectedError", /Writing failed/],
  ]) {
    class Reader {
      write() {
        return Promise.reject({ name });
      }
    }
    const page = writer({ Reader });
    await page.click("write-tag");
    assert.match(page.get("write-status").textContent, expected);
    assert.equal(page.get("write-status").dataset.state, "error");
    assert.equal(page.get("write-status").hidden, false);
    assert.equal(page.get("write-tag").hidden, false);
    assert.equal(page.get("write-tag").disabled, false);
  }
});

test("cancel and timeout abort the NFC operation without reporting success", async () => {
  for (const reason of ["cancel", "timeout"]) {
    let signal;
    class Reader {
      write(_message, options) {
        signal = options.signal;
        return new Promise((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(signal.reason));
        });
      }
    }
    const page = writer({ Reader });
    const writing = page.click("write-tag");
    if (reason === "cancel") page.click("cancel-write");
    else page.timeout();
    await writing;
    assert.equal(signal.aborted, true);
    assert.match(
      page.get("write-status").textContent,
      reason === "cancel" ? /cancelled/ : /Timed out/,
    );
    assert.equal(page.get("cancel-write").hidden, true);
    assert.equal(page.get("write-status").hidden, false);
    assert.equal(page.get("write-tag").hidden, false);
    assert.equal(page.get("write-tag").disabled, false);
  }
});
