import { randomBytes } from "node:crypto";
import { TAG_TOKEN as TOKEN } from "./profile.js";

const ROBOTS = ["noindex", "nofollow", "noarchive", "nosnippet"];

function check(condition, message) {
  if (!condition) throw new Error(message);
}

export async function verifySite(
  base,
  token,
  { removedToken: revokedToken } = {},
) {
  check(TOKEN.test(token), "Invalid live token.");
  if (revokedToken) {
    check(
      TOKEN.test(revokedToken) && revokedToken !== token,
      "Invalid revoked token, or it is still the live token.",
    );
  }
  async function request(path) {
    try {
      return await fetch(`${base}${path}`, {
        redirect: "manual",
        headers: { "Cache-Control": "no-cache" },
        signal: AbortSignal.timeout(15000),
      });
    } catch {
      throw new Error(
        "Could not reach site (network, DNS, TLS or timeout error).",
      );
    }
  }
  function security(response, { writer = false } = {}) {
    const headers = response.headers;
    check(
      headers.get("referrer-policy") === "no-referrer",
      "Missing or incorrect Referrer-Policy.",
    );
    check(
      ROBOTS.every((directive) =>
        headers.get("x-robots-tag")?.split(/,\s*/).includes(directive),
      ),
      "Missing robots response directives.",
    );
    check(
      headers.get("x-content-type-options") === "nosniff",
      "Missing nosniff.",
    );
    check(
      headers.get("x-frame-options") === "DENY",
      "Missing frame protection.",
    );
    check(
      headers.get("permissions-policy") ===
        "geolocation=(), camera=(), microphone=()",
      "Missing Permissions-Policy.",
    );
    check(
      headers.get("strict-transport-security") ===
        "max-age=31536000; includeSubDomains",
      "Missing HSTS.",
    );
    const csp = headers.get("content-security-policy") ?? "";
    for (const directive of [
      "default-src 'none'",
      "style-src 'self'",
      "font-src 'self'",
      "img-src 'self'",
      "base-uri 'none'",
      "form-action 'none'",
      "frame-ancestors 'none'",
    ]) {
      check(
        csp.split(/;\s*/).includes(directive),
        "Missing Content-Security-Policy directive.",
      );
    }
    check(
      writer
        ? csp.split(/;\s*/).includes("script-src 'self'")
        : !csp.includes("script-src"),
      "Unexpected script policy for this page type.",
    );
  }
  const home = await request("/");
  check(
    home.status === 200 && !home.headers.has("location"),
    "Homepage must return 200 without a redirect.",
  );
  security(home);
  const homeHtml = await home.text();
  check(
    homeHtml.includes('class="landing-page"') &&
      !/<script\b/i.test(homeHtml) &&
      !homeHtml.includes(token),
    "Homepage must be informational, script-free and contain no live profile links.",
  );
  const live = await request(`/r/${token}`);
  check(
    live.status === 200 && !live.headers.has("location"),
    "Live tag must return 200 without a redirect.",
  );
  const html = await live.text();
  const encrypted = html.includes('id="read-status"');
  const unitControls = html.includes('id="display-units"');
  security(live, { writer: encrypted || unitControls });
  check(
    live.headers.get("cache-control") ===
      (encrypted ? "no-store" : "private, max-age=600"),
    "Unexpected emergency-page cache policy.",
  );
  if (encrypted) {
    const readerPath = html.match(
      /src="(\/assets\/read-profile\.js[^"]*)"/,
    )?.[1];
    check(readerPath, "Missing encrypted reader script.");
    const script = await request(readerPath);
    check(
      script.status === 200 &&
        /javascript/.test(script.headers.get("content-type") ?? ""),
      "Encrypted reader script is unavailable.",
    );
    await script.arrayBuffer();
    const data = await request(`/r/${token}/data`);
    check(
      data.status === 200 && data.headers.get("cache-control") === "no-store",
      "Encrypted data must be available without caching.",
    );
    const { profile } = await data.json();
    check(
      profile?.version === 1 &&
        typeof profile.ciphertext === "string" &&
        !Object.hasOwn(profile, "name"),
      "Public API must return ciphertext, not medical details.",
    );
  } else {
    const unitScript =
      '<script src="/assets/display-units.js?v=unit-toggle-v2" defer></script>';
    check(
      unitControls
        ? html.includes(unitScript) &&
            !/<script\b/i.test(html.replace(unitScript, ""))
        : !/<script\b/i.test(html),
      "Legacy live page may only load the local measurement-unit script.",
    );
    if (unitControls) {
      const script = await request("/assets/display-units.js?v=unit-toggle-v2");
      check(
        script.status === 200 &&
          /javascript/.test(script.headers.get("content-type") ?? ""),
        "Measurement-unit script is unavailable.",
      );
      await script.arrayBuffer();
    }
  }
  check(
    ROBOTS.every((directive) => html.includes(directive)),
    "Missing robots meta directives.",
  );
  check(
    html.includes('name="referrer" content="no-referrer"'),
    "Missing referrer meta directive.",
  );
  check(
    encrypted || html.includes(`href="/w/${token}"`),
    "Missing rider-specific tag writer footer link.",
  );
  const writer = await request(`/w/${token}`);
  check(
    writer.status === 200 && !writer.headers.has("location"),
    "Tag writer must return 200 without a redirect.",
  );
  security(writer, { writer: true });
  check(
    writer.headers.get("cache-control") === "no-store",
    "Tag writer must not be cached.",
  );
  const writerHtml = await writer.text();
  const writerScriptPath = writerHtml.match(
    /src="(\/assets\/write-tag\.js(?:\?[^"]*)?)"/,
  )?.[1];
  const qrScriptPath = writerHtml.match(
    /src="(\/assets\/qrcode\.js(?:\?[^"]*)?)"/,
  )?.[1];
  check(
    writerScriptPath &&
      qrScriptPath &&
      writerHtml.includes('id="writer-qr"') &&
      writerHtml.indexOf(qrScriptPath) < writerHtml.indexOf(writerScriptPath) &&
      !writerHtml.includes(token),
    "Tag writer must load its local QR generator before its writer script without embedding the tag token.",
  );
  for (const path of [qrScriptPath, writerScriptPath]) {
    const writerScript = await request(path);
    check(
      writerScript.status === 200 &&
        /(?:java|ecma)script/.test(
          writerScript.headers.get("content-type") ?? "",
        ),
      "Tag writer scripts must be available as JavaScript.",
    );
    await writerScript.arrayBuffer();
  }
  const stylesheet = html.match(/<link rel="stylesheet" href="([^"]+)"/)?.[1];
  check(
    /^\/assets\/style\.css(?:\?[^"]*)?$/.test(stylesheet ?? ""),
    "Missing same-origin stylesheet link.",
  );
  const style = await request(stylesheet);
  check(
    style.status === 200 &&
      style.headers.get("content-type")?.includes("text/css"),
    "Stylesheet must be available.",
  );
  check(
    style.headers.get("cache-control") === "private, no-cache",
    "Stylesheets must revalidate so styling changes do not remain stale.",
  );
  await style.arrayBuffer();
  const wrong = new Set([token]);
  function unknownToken() {
    let value;
    do {
      value = randomBytes(16).toString("base64url");
    } while (wrong.has(value));
    wrong.add(value);
    return value;
  }
  let missingBody;
  const paths = [
    `/r/${unknownToken()}`,
    `/r/${unknownToken()}`,
    "/r/",
    "/index.html",
    "/sitemap.xml",
    "/_data/riders.json",
    "/data/riders.json",
    "/_headers",
    "/write",
    `/r/${token}/write-not`,
    `/r/${token}/write/extra`,
  ];
  if (revokedToken) {
    paths.push(`/r/${revokedToken}`, `/w/${revokedToken}`);
  }
  paths.push(`/w/${unknownToken()}`);
  for (const path of paths) {
    const response = await request(path);
    check(
      response.status === 404 && !response.headers.has("location"),
      "An unknown or revoked path did not return 404.",
    );
    security(response);
    const body = await response.text();
    check(!/<script\b/i.test(body), "404 pages must not include JavaScript.");
    check(
      body.includes('name="robots"') &&
        ROBOTS.every((directive) => body.includes(directive)),
      "404 page is missing robots metadata.",
    );
    check(!body.includes(token), "404 page exposes the live token.");
    if (missingBody === undefined) missingBody = body;
    else
      check(
        body === missingBody,
        "Unknown paths must have byte-identical 404 bodies.",
      );
  }
  const robots = await request("/robots.txt");
  check(
    robots.status === 200 &&
      /User-agent: \*\s+Disallow: \//.test(await robots.text()),
    "robots.txt must disallow all crawling.",
  );
}
