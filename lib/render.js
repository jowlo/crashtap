import { BLOOD_TYPES } from "./profile.js";
import { Marked } from "marked";
import { formatHeight, formatWeight } from "./units.js";

export function escapeHtml(value) {
  return String(value).replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character],
  );
}

const notesMarkdown = new Marked({
  gfm: false,
  renderer: {
    html({ text }) {
      return escapeHtml(text);
    },
    image({ text }) {
      return escapeHtml(text);
    },
    link({ href, tokens }) {
      const label = this.parser.parseInline(tokens);
      return /^(https?:\/\/|mailto:|tel:)/i.test(href)
        ? `<a href="${escapeHtml(href)}" rel="noreferrer nofollow">${label}</a>`
        : label;
    },
    heading({ depth, tokens }) {
      const level = Math.min(depth + 2, 6);
      return `<h${level}>${this.parser.parseInline(tokens)}</h${level}>\n`;
    },
  },
});

function page(
  title,
  content,
  { script, emergency = false, landing = false, writer = false } = {},
) {
  const scripts = Array.isArray(script) ? script : script ? [script] : [];
  const bodyClass = emergency
    ? "emergency-page"
    : landing
      ? "landing-page"
      : writer
        ? "writer-page"
        : "";
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, nofollow, noarchive, nosnippet">
  <meta name="referrer" content="no-referrer">
  <meta name="color-scheme" content="light dark">
  <title>${escapeHtml(title)}</title>
  ${
    landing || emergency
      ? `<meta property="og:type" content="website">
  <meta property="og:title" content="CrashTap - Essential information. One tap away.">
  <meta property="og:description" content="Emergency information linked to an NFC tag or QR code. In an emergency, call local emergency services first.">
  <meta property="og:image" content="https://crashtap.cc/assets/share-icon.png">
  <meta property="og:image:type" content="image/png">
  <meta property="og:image:width" content="512">
  <meta property="og:image:height" content="512">
  <meta property="og:image:alt" content="CrashTap Star of Life and NFC icon">
  <meta name="twitter:card" content="summary">
  <meta name="twitter:title" content="CrashTap - Essential information. One tap away.">
  <meta name="twitter:image" content="https://crashtap.cc/assets/share-icon.png">`
      : ""
  }
  <link rel="icon" type="image/svg+xml" href="/assets/favicon.svg?v=red" sizes="any">
  <link rel="stylesheet" href="/assets/style.css?v=writer-controls-v11">
  ${scripts.map((file) => `<script src="/assets/${file}" defer></script>`).join("\n  ")}
</head>
<body${bodyClass ? ` class="${bodyClass}"` : ""}>
<!-- CrashTap original code: GPL-3.0-only; https://www.gnu.org/licenses/gpl-3.0.html -->
<main>
  <header class="site-header">
    <a class="brand" href="/" aria-label="CrashTap home"><span class="brand-icon" aria-hidden="true"></span>${emergency ? "" : '<span class="brand-name">CrashTap</span>'}</a>
    ${emergency ? '<p class="eyebrow"><span>Emergency</span> <span>medical information</span></p>' : ""}
  </header>
  ${content}
  <footer${landing ? ' class="landing-footer"' : ""}>
    ${emergency ? "<p>Information supplied by the tag owner; it may be incomplete or out of date. Blood type must be confirmed by medical professionals.</p><p>This tag does not call for help or share a location.</p>" : "<p>One tag. One private management link. No account required.</p>"}
    ${
      landing
        ? `<div class="landing-footer-links">
    <!-- GitHub mark: Octicons (MIT); license: /assets/octicons-LICENSE.txt -->
    <a class="repository-link" href="https://github.com/jowlo/crashtap" aria-label="CrashTap on GitHub" rel="noreferrer">
      <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false"><path d="M10.226 17.284c-2.965-.36-5.054-2.493-5.054-5.256 0-1.123.404-2.336 1.078-3.144-.292-.741-.247-2.314.09-2.965.898-.112 2.111.36 2.83 1.01.853-.269 1.752-.404 2.853-.404 1.1 0 1.999.135 2.807.382.696-.629 1.932-1.1 2.83-.988.315.606.36 2.179.067 2.942.72.854 1.101 2 1.101 3.167 0 2.763-2.089 4.852-5.098 5.234.763.494 1.28 1.572 1.28 2.807v2.336c0 .674.561 1.056 1.235.786 4.066-1.55 7.255-5.615 7.255-10.646C23.5 6.188 18.334 1 11.978 1 5.62 1 .5 6.188.5 12.545c0 4.986 3.167 9.12 7.435 10.669.606.225 1.19-.18 1.19-.786V20.63a2.9 2.9 0 0 1-1.078.224c-1.483 0-2.359-.808-2.987-2.313-.247-.607-.517-.966-1.034-1.033-.27-.023-.359-.135-.359-.27 0-.27.45-.471.898-.471.652 0 1.213.404 1.797 1.235.45.651.921.943 1.483.943.561 0 .92-.202 1.437-.719.382-.381.674-.718.944-.943"/></svg>
    </a>
    <a class="ko-fi-link" href="https://ko-fi.com/I5K62BOXTQ" aria-label="Support CrashTap on Ko-fi" rel="noreferrer"><span class="ko-fi-icon" aria-hidden="true"></span></a>
    </div>`
        : ""
    }
  </footer>
</main>
</body>
</html>`;
}

export function landingPage() {
  return page(
    "CrashTap - Essential information. One tap away.",
    `
    <section class="landing-hero" aria-labelledby="landing-title">
      <p class="eyebrow">Open-source NFC emergency information</p>
      <h1 id="landing-title">A small tag.<br>Essential information.</h1>
      <p class="landing-intro">CrashTap puts a link to your emergency information on an NFC tag. A tap opens the details you choose to share, with up to five emergency contacts.</p>
      <nav class="landing-actions" aria-label="Learn about CrashTap">
        <a class="landing-button" href="#how-it-works">How it works</a>
        <a href="#compatible-tags">Choose a tag</a>
        <a href="#faq">Questions?</a>
      </nav>
      <p class="muted">No app or account needed to read. Chrome on an NFC-enabled Android phone is needed for the built-in tag writer.</p>
    </section>

    <section id="how-it-works" aria-labelledby="how-title">
      <h2 id="how-title">Three steps. Nothing extra.</h2>
      <p class="landing-section-intro">Set it up once. Keep the details current. Leave the tag where it can be found.</p>
      <ol class="landing-grid landing-steps" role="list">
        <li><span class="landing-step" aria-hidden="true">01</span><h3>Create your page</h3><p>Open your invitation link, add the information you want to share, and save your private editing link somewhere safe.</p></li>
        <li><span class="landing-step" aria-hidden="true">02</span><h3>Write your tag</h3><p>Use Chrome on an NFC-enabled Android phone to write the link. Starting on a computer? Scan the writer page's QR code to continue on your phone.</p></li>
        <li><span class="landing-step" aria-hidden="true">03</span><h3>Tap to read</h3><p>An NFC-capable phone opens the emergency page in its browser. Medical details and tap-to-call contacts are readable without an app or login.</p></li>
      </ol>
    </section>

    <section id="demo" aria-labelledby="demo-title">
      <h2 id="demo-title">Try the demo.</h2>
      <p class="landing-section-intro">Explore an example emergency page and try the NFC tag and QR-code tools. This is a public demonstration profile, not information to use in an emergency.</p>
      <nav class="landing-actions" aria-label="Explore the CrashTap demo">
        <a class="landing-button" href="https://crashtap.cc/r/7kKx-preAdgp#9hsj-qpxLUFkMEMO_GguQw">View demo profile</a>
        <a href="https://crashtap.cc/w/7kKx-preAdgp#9hsj-qpxLUFkMEMO_GguQw">Try tag and QR tools</a>
      </nav>
    </section>

    <section aria-labelledby="design-title">
      <h2 id="design-title">Simple on purpose.</h2>
      <p class="landing-section-intro">Fewer moving parts. Fewer things between a tap and useful information.</p>
      <div class="landing-grid">
        <article class="landing-card"><h3>No accounts to manage</h3><p>Each tag has one private editing link instead of a username and password. Anyone holding that link can edit or delete the profile, so keep it private.</p></article>
        <article class="landing-card"><h3>Just a link on the tag</h3><p>Your details live on the page, not on the chip. Update them without rewriting the tag: its public URL stays the same.</p></article>
        <article class="landing-card"><h3>Encrypted on your device</h3><p>Your profile details are encrypted on your device using AES-GCM with a 256-bit key and stored only as encrypted data. Your complete links, NFC tags and QR codes contain the key needed to read them; the server does not receive that key.</p></article>
        <article class="landing-card"><h3>Privacy first</h3><p>End-to-end encryption protects your profile details. JavaScript runs in your browser to decrypt them, not to track you. No location tracking or analytics. No advertising, popups or login prompts.</p></article>
      </div>
      <p class="landing-caption">Your details are encrypted, but anyone holding a complete keyed link, NFC tag or QR code can read and share them. Keep your private management link secure.</p>
    </section>

    <section id="compatible-tags" class="landing-compatibility" aria-labelledby="tags-title">
      <div>
        <h2 id="tags-title">Supported NFC tags.</h2>
        <p>Use a writable, NDEF-compatible tag:</p>
        <ul class="supported-tags" aria-label="Supported NFC tags" role="list">
          <li><a href="https://www.amazon.de/dp/B09WTJJL43" rel="noreferrer">NTAG213</a></li><li><a href="https://www.amazon.de/dp/B09WTJJL43" rel="noreferrer">NTAG215</a></li><li><a href="https://www.amazon.de/dp/B09WTJJL43" rel="noreferrer">NTAG216</a></li>
        </ul>
      </div>
      <div class="landing-card">
        <h3>Write with Android and Chrome.</h3>
        <p>You need an NFC-enabled Android phone with Chrome, NFC switched on, and this site opened over HTTPS. The browser asks for permission before writing.</p>
      </div>
    </section>

    <section aria-labelledby="purpose-title">
      <div class="landing-purpose">
        <p class="eyebrow">Open source. Deliberately simple.</p>
        <h2 id="purpose-title">Useful information. Not another platform.</h2>
        <p>CrashTap is an open-source project focused on making essential information easier to find, without making the process complicated.</p>
        <p>Its original code is licensed under the <a href="/assets/crashtap-LICENSE.txt">GNU General Public License version 3</a>.</p>
        <p>CrashTap is a free project hosted on Cloudflare. I do my best to keep it working, but its availability and functionality are not guaranteed, now or forever.</p>
        <p><a href="https://ko-fi.com/I5K62BOXTQ" rel="noreferrer">Support CrashTap on Ko-fi</a>. Optional contributions help cover the domain renewal. CrashTap remains free to use.</p>
        <p><strong>Check your tags every couple of months.</strong> Scan each of your own tags and confirm that the online service still opens and displays your emergency information correctly.</p>
        <p class="muted">It is not a medical service or an emergency alert system. It does not call for help or share a location. Information is supplied by the tag owner and may be incomplete or out of date. Call local emergency services first, and keep printed contact details as a backup.</p>
      </div>
    </section>

    <section id="faq" class="landing-faq" aria-labelledby="faq-title">
      <h2 id="faq-title">A few good questions.</h2>
      <details><summary>How do I get started?</summary><p>You need an invitation link from the tag administrator. Open it, create your profile, and save the complete private editing link. There is no public profile directory.</p></details>
      <details><summary>What information can I save?</summary>
        <ul>
          <li><strong>Identity:</strong> Full name, birth year (not full date of birth) and self-reported blood type.</li>
          <li><strong>Optional physical traits:</strong> Eye color, height in centimetres and weight in kilograms.</li>
          <li><strong>Medical information:</strong> Allergies, current medications, chronic illnesses or pre-existing conditions, implants (such as a pacemaker) and relevant medical history.</li>
          <li><strong>Emergency contacts:</strong> Up to five people, each with a name, relationship and international phone number. Contacts are optional.</li>
          <li><strong>Optional care information:</strong> Health insurance provider name only, and religious or care preferences relevant to medical treatment. Preferences do not replace a formal advance directive.</li>
          <li><strong>Additional notes:</strong> Free text with Markdown formatting. Notes, medical history and care preferences each support up to 10,000 characters.</li>
        </ul>
        <p>Physical traits have one group switch; medical and care fields and notes can be enabled separately. Empty optional details are not shown. Disabled allergies, medications and conditions display None, so enter Unknown if you are unsure.</p>
        <p>Everything you publish is readable by anyone with the public link. Get contacts' consent before sharing their details. Never include a home address, full date of birth, passport or personal ID number, insurance policy number or location.</p>
      </details>
      <details><summary>Can I read a tag with an iPhone?</summary>
        <p>Yes, on NFC-capable iPhones that support reading web links. The emergency page opens in a normal browser.</p>
        <p>Chrome on Android is needed for CrashTap's built-in writer, not for reading the profile. You only need to write the tag once when setting up each tag; updating your profile does not require rewriting it. If you do not have an Android phone, ask a friend with an NFC-enabled Android phone to help write your tag.</p>
      </details>
      <details><summary>Who can see my information?</summary><p>Anyone with the public tag URL. Only publish details you are comfortable sharing, and get your emergency contacts' consent before adding their phone numbers. Do not include an address, full date of birth, passport or personal ID number, or insurance policy number. An insurance provider's name is optional.</p></details>
      <details><summary>Can I change my details later?</summary><p>Yes. Use your saved complete private editing link; the URL and decryption key stay the same, so routine changes do not require rewriting the tag. An administrator can replace a lost editing credential, but cannot recover a lost decryption key.</p></details>
      <details><summary>How is my information encrypted?</summary><p>All profile details you provide are encrypted on your device and decrypted on any accessing device using AES-GCM with a 256-bit key. The server stores only encrypted profile data, not the decryption key. The complete NFC or QR link contains a random secret. PBKDF2 derives the encryption key from this 128-bit random secret. Only someone holding a complete link, NFC tag, QR code or key backup can read the profile.</p><p>If every copy of your tags, QR codes, complete links and key backups is lost, the encrypted details cannot be recovered or read—not even by the administrator. Keep your complete private editing link and a key backup securely. Anyone who previously received or copied a complete link can still read the details.</p><p>JavaScript, a modern browser and internet access are required. Encryption does not protect against a compromised device or malicious code served by the hosting site. Chat services can see complete links shared in messages, including the secret.</p></details>
      <details><summary>Does it work without an internet connection?</summary>
        <p>No. You need an internet connection (mobile data or Wi-Fi) to open the emergency page. The NFC tag stores only a web link, not your medical information.</p>
        <p>CrashTap does not provide a reliable offline mode. Do not rely on previously cached pages working without internet access. Keep printed emergency contact numbers as a backup.</p>
      </details>
    </section>
  `,
    { landing: true },
  );
}

export function notFoundPage() {
  return page(
    "Not found",
    "<section><h1>Page not found</h1><p>In an emergency, call your local emergency services.</p></section>",
  );
}

export function unavailablePage() {
  return page(
    "Temporarily unavailable",
    "<section><h1>Temporarily unavailable</h1><p>Please try again. In an emergency, call your local emergency services or use the printed contact numbers.</p></section>",
  );
}

function noJavaScriptMessage() {
  return `<noscript><section id="no-js-error" class="notice" aria-labelledby="no-js-title">
    <h2 id="no-js-title">JavaScript is disabled: encrypted information cannot be opened</h2>
    <p>CrashTap uses end-to-end encryption for new and migrated profiles. Their details are encrypted on the owner's device and stored only as encrypted data. Your browser needs JavaScript to decrypt them locally using the secret in the link. The server and administrator do not have that secret and cannot decrypt encrypted information for you.</p>
    <h3>How to fix this</h3>
    <ol>
      <li>Enable JavaScript for CrashTap in your browser settings. If a content blocker or extension blocks scripts, allow scripts from this site.</li>
      <li>If you cannot change that setting, open the complete link in a modern browser such as Safari, Chrome or Firefox with JavaScript enabled.</li>
      <li>Reload the page with internet access. Keep the complete link, or scan the NFC tag or QR code again.</li>
    </ol>
    <p>A missing decryption secret cannot be recovered by the administrator. In an emergency, call local emergency services first and use printed contact details as a backup.</p>
  </section></noscript>`;
}

export function encryptedEmergencyPage() {
  return page(
    "Emergency medical information",
    `<section><h1>Emergency medical information</h1>
    <p class="emergency-notice">In an emergency, call local emergency services first.</p>
    <p id="read-status" role="status" aria-live="polite" hidden>Decrypting emergency information in your browser...</p>
    ${noJavaScriptMessage()}</section>`,
    { emergency: true, script: "read-profile.js?v=unit-toggle-v2" },
  );
}

export function invitationUnavailablePage() {
  return page(
    "Invitation unavailable",
    "<section><h1>Invitation unavailable</h1><p>This invitation has expired, been revoked or already been used. Ask the administrator for a new invitation.</p></section>",
  );
}

function unitToggle(id, { hidden = false, disabled = false } = {}) {
  return `<div class="card-footer unit-footer"${hidden ? " hidden" : ""}><label class="field-toggle unit-toggle"><span>Metric</span><input id="${id}" type="checkbox" role="switch" aria-label="Use imperial height and weight units"${disabled ? " disabled" : ""}><span>Imperial</span></label></div>`;
}

export function emergencyPage(profile, token) {
  const measurements =
    profile.heightCm !== undefined || profile.weightKg !== undefined;
  const list = (items) =>
    items.length
      ? `<ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`
      : "<p>None</p>";
  const card = (title, body, heading = "h2", hint = "", footer = "") =>
    `<section class="info-card"><header class="card-header"><${heading}>${escapeHtml(title)}</${heading}>${hint ? `<p class="card-hint muted">${escapeHtml(hint)}</p>` : ""}</header><div class="card-body">${body}</div>${footer}</section>`;
  const phoneIcon =
    '<svg class="phone-icon" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M7 3 4 5C3 11 12 20 18 19l2-3-5-3-2 2c-2-1-3-2-4-4l2-2-4-6Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const emergencyNotice =
    "In an emergency, call your local emergency services first.";
  return page(
    "Emergency medical information",
    `
    ${card(profile.name, `<dl class="facts"><div><dt>Birth year</dt><dd>${profile.birthYear}</dd></div><div><dt>Blood type</dt><dd>${escapeHtml(profile.bloodType)} <span class="muted">(self-reported)</span></dd></div>${profile.eyeColor ? `<div><dt>Eye color</dt><dd>${escapeHtml(profile.eyeColor)}</dd></div>` : ""}${profile.heightCm !== undefined ? `<div><dt>Height</dt><dd id="profile-height" data-cm="${escapeHtml(profile.heightCm)}">${escapeHtml(formatHeight(profile.heightCm, "metric"))}</dd></div>` : ""}${profile.weightKg !== undefined ? `<div><dt>Weight</dt><dd id="profile-weight" data-kg="${escapeHtml(profile.weightKg)}">${escapeHtml(formatWeight(profile.weightKg, "metric"))}</dd></div>` : ""}</dl>`, "h1", "", measurements ? unitToggle("display-units", { hidden: true }) : "")}
    ${profile.contacts.length ? card("Emergency contacts", `<h3 class="emergency-notice">${emergencyNotice}</h3>` + profile.contacts.map((contact) => `<article class="contact"><div class="contact-line"><h3>${escapeHtml(contact.name)}</h3><a class="phone" href="tel:${contact.phone.replace(/[ ()-]/g, "")}">${phoneIcon}<span>${escapeHtml(contact.phone)}</span></a></div><p class="muted">${escapeHtml(contact.relationship)}</p></article>`).join(""), "h2", "Tap a number to call.") : `<h2 class="emergency-notice">${emergencyNotice}</h2>`}
    ${card("Allergies", list(profile.allergies))}
    ${card("Medications", list(profile.medications))}
    ${card("Medical conditions", list(profile.conditions))}
    ${profile.implants?.length ? card("Implants", list(profile.implants)) : ""}
    ${profile.medicalHistory?.trim() ? card("Medical history", `<div class="markdown-notes">${notesMarkdown.parse(profile.medicalHistory, { async: false })}</div>`) : ""}
    ${profile.insuranceProvider ? card("Insurance provider", `<p>${escapeHtml(profile.insuranceProvider)}</p>`) : ""}
    ${profile.carePreferences?.trim() ? card("Care or religious preferences", `<div class="markdown-notes">${notesMarkdown.parse(profile.carePreferences, { async: false })}</div>`) : ""}
    ${profile.notes?.trim() ? card("Additional notes", `<div class="markdown-notes">${notesMarkdown.parse(profile.notes, { async: false })}</div>`) : ""}
    <nav class="page-links tag-tools" aria-label="Tag tools"><a class="landing-button" href="/w/${token}">Create an NFC tag or QR code linked to this information</a></nav>
  `,
    {
      emergency: true,
      script: measurements ? "display-units.js?v=unit-toggle-v2" : undefined,
    },
  );
}

export function writerPage(name, encrypted = false) {
  const title = `Write an NFC tag for ${name}`;
  const writeStatus =
    '<div id="write-status" role="status" aria-live="polite" aria-atomic="true" hidden>Checking browser NFC support...</div>';
  return page(
    title,
    `
    <section class="writer-intro"><p class="eyebrow">Set up your emergency link</p><h1>${escapeHtml(title)}</h1>
      <p class="lede">Choose an NFC tag, a printed QR code, or both. Each opens the same emergency information.</p>
      <nav class="page-links" aria-label="Choose a setup method"><a href="#nfc-setup">Write an NFC tag</a><a href="#emergency-qr-section">Get a QR code</a></nav>
      <p class="muted">Anyone with your tag, QR code or complete link can read the profile. These tools do not share your private editing credential.</p>
      ${noJavaScriptMessage()}
    </section>
    <section id="nfc-setup" class="writer-card" aria-labelledby="nfc-title">
      <p class="eyebrow">Option 1 · Tap to open</p>
      <h2 id="nfc-title">Write an NFC tag</h2>
      <p>Put your emergency link onto a small tag that a phone can read with a tap.</p>
      <div id="write-controls" hidden>
        <ol class="writer-steps">
          <li><strong>Get ready.</strong> Enable NFC, unlock your phone and keep this page open. Use a writable, NDEF-compatible tag; NTAG215 is recommended. <a href="/#compatible-tags">See supported tags</a>.</li>
          <li><strong>Start writing.</strong> Select Write tag and allow NFC access.</li>
          <li><strong>Hold the tag against your phone.</strong> Keep it still until writing finishes.</li>
        </ol>
        <div class="actions"><button id="write-tag" type="button" aria-describedby="overwrite-warning" disabled>Write tag</button><button id="cancel-write" class="secondary" type="button" hidden>Cancel</button></div>
        <p id="overwrite-warning" class="notice writer-overwrite">Writing replaces existing tag contents. Only hold the tag you want to overwrite against your phone. Anyone with physical access could overwrite the link. Check the mounted tag regularly.</p>
      </div>
      ${writeStatus}
      <div id="phone-handoff" hidden>
        <div id="unsupported-browser" class="notice" hidden>
          <h3>Continue on an Android phone</h3>
          <p>Open <a id="writer-phone-link">this page</a> in <strong>Chrome on an NFC-enabled Android phone</strong> to write your tag.</p>
          <p>Scan this QR code with your phone's camera. It opens this writer page, not the emergency profile. Do not print this setup code for emergency use.</p>
          <div id="writer-qr" class="writer-qr" role="img" aria-label="QR code to open this NFC writer page on your phone"></div>
          <p id="writer-qr-status" class="muted" role="status"></p>
          <p>You can still download a printable QR code pointing to your emergency information below.</p>
        </div>
      </div>
    </section>
    <section id="emergency-qr-section" class="writer-card" aria-labelledby="emergency-qr-title" hidden>
      <p class="eyebrow">Option 2 · Scan to open</p>
      <h2 id="emergency-qr-title">Print an emergency QR code</h2>
      <p>Use this QR code instead of an NFC tag, or add it alongside one. Scanning it opens the same emergency page as the NFC tag, not this writer. Internet access is required.</p>
      <div class="writer-qr-layout"><div>
      <div id="emergency-qr" class="writer-qr" role="img" aria-label="QR code to open this tag's emergency page"></div>
      </div><div class="writer-qr-downloads">
      <h3>Download and print</h3>
      <p>Choose PNG for easy printing or SVG for a scalable design. Keep the white border around the code.</p>
      <p id="emergency-qr-status" class="muted" role="status"></p>
      <div class="actions"><a id="download-emergency-qr-png" class="landing-button" download="crashtap-emergency.png" hidden>Download PNG</a><a id="download-emergency-qr-svg" download="crashtap-emergency.svg" hidden>Download SVG</a></div>
      </div></div>
    </section>
    <section class="writer-card writer-check" aria-labelledby="check-title">
      <p class="eyebrow">Before you rely on it</p>
      <h2 id="check-title">Check your finished tag or QR code</h2>
      <p>Close this writer and scan your tag or printed QR code normally. Confirm it opens the correct emergency information. Test again after mounting, ideally with both Android and iPhone.</p>
      <p><a id="rider-link" class="landing-button" hidden>Preview emergency page</a></p>
      <details class="writer-details"><summary>Your complete emergency link</summary>
        <p>Keep the whole link when copying or saving it: it includes the key needed to read the profile.</p>
        <p><button id="tag-url" class="tag-url secondary" type="button" aria-label="Copy complete emergency link" data-encrypted="${encrypted}" disabled></button></p>
        <p id="copy-link-status" role="status" aria-live="polite"></p>
      </details>
      <p class="muted">Internet access is required. Scan your own tags every couple of months and keep printed emergency contact numbers as a backup.</p>
    </section>
    <section><details class="writer-details"><summary>After writing your tag</summary>
      <p>Close this writer and tap the tag normally to check it opens the correct emergency page. Test after mounting, ideally with both Android and iPhone.</p>
      <p>Profile edits keep the same public URL; no tag rewrite is needed. Leave tags rewritable for corrections or reuse.</p>
      <p>Download the vinyl-cut SVG artwork: <a href="/assets/icon.svg" download="icon.svg">Icon</a> or <a href="/assets/icon-text-path.svg" download="icon-text-path.svg">Icon with text</a>.</p>
    </details></section>
  `,
    {
      script: [
        "profile-crypto.js?v=encryption-v1",
        "qrcode.js?v=2.0.4",
        "write-tag.js?v=writer-controls-v11",
      ],
      writer: true,
    },
  );
}

function field(
  name,
  label,
  { type = "text", attributes = "", required = true } = {},
) {
  return `<label for="${name}">${label}</label><input id="${name}" name="${name}" type="${type}" ${required ? "required" : ""} ${attributes}>`;
}

export function managementPage(mode) {
  const creating = mode === "create";
  const medicalField = (name, label) => {
    const narrative = ["notes", "medicalHistory", "carePreferences"].includes(
      name,
    );
    const helpId = narrative ? `${name}-help` : "medical-fields-help";
    return `<div class="medical-field"><div class="medical-field-heading"><label for="${name}">${label}</label><label class="field-toggle"><input id="${name}-enabled" type="checkbox" role="switch" aria-controls="${name}"><span>Enable<span class="sr-only"> ${label.toLowerCase()}</span></span></label></div>${narrative ? `<p id="${helpId}" class="muted">Markdown formatting and links are supported. HTML and images are not rendered. Maximum 10,000 characters.${name === "carePreferences" ? " These preferences do not replace a formal advance directive." : ""}</p>` : ""}${name === "insuranceProvider" ? `<input id="${name}" name="${name}" type="text" maxlength="500" aria-describedby="${helpId}" readonly>` : `<textarea id="${name}" name="${name}" rows="${narrative ? 5 : 3}" maxlength="${narrative ? 10000 : 16000}" aria-describedby="${helpId}" readonly></textarea>`}</div>`;
  };
  return page(
    creating ? "Create your emergency tag" : "Manage your emergency tag",
    `
    <section><h1>${creating ? "Create your emergency tag" : "Manage your emergency tag"}</h1>
      <p class="lede">${creating ? "Each signup creates one independently editable profile." : "Changes affect only this tag. Its public URL stays the same."}</p>
    </section>
    ${noJavaScriptMessage()}
    ${
      creating
        ? ""
        : `<section id="access-panel" hidden>
      <h2>Save your private edit link</h2><p>This complete link is the only editing credential for this tag. Anyone holding it can edit or delete the profile. Save it before closing this page.</p>
      <label for="edit-link">Private edit link</label><input id="edit-link" class="secret-link" type="url" readonly autocomplete="off" spellcheck="false">
      <div class="actions"><button id="copy-link" class="secondary" type="button">Copy edit link</button><button id="download-link" class="secondary" type="button">Download edit link</button></div>
      <p class="muted">Lost links require an administrator to issue a replacement. The secret is not saved in cookies or local storage.</p>
      <nav class="page-links"><a id="public-link">View emergency page</a><a id="writer-link">Write a tag</a></nav>
    </section>`
    }
    <form id="profile-form" data-mode="${mode}" hidden>
      <fieldset id="profile-fields" disabled><legend class="sr-only">Emergency profile</legend>
      <section class="profile-identity"><h2>Identity</h2>
        <p class="notice">Anyone with a complete working link to your profile can read its emergency information. Never include a home address, full date of birth, passport or personal ID number, insurance policy number or location.</p>
        ${field("name", "Full name", { attributes: 'maxlength="500" autocomplete="name"' })}
        ${field("birthYear", "Birth year (not full date of birth)", { type: "number", attributes: `min="1900" max="${new Date().getUTCFullYear()}" step="1"` })}
        <label for="bloodType">Blood type</label><select id="bloodType" name="bloodType" required>${BLOOD_TYPES.map((type) => `<option>${type}</option>`).join("")}</select>
        <div class="medical-field">
          <div class="medical-field-heading"><h3>Physical traits <span class="muted">(optional)</span></h3><label class="field-toggle"><input id="physical-traits-enabled" type="checkbox" role="switch" aria-controls="physical-traits"><span>Enable physical traits</span></label></div>
          <p id="physical-traits-help" class="muted">These traits are public if you enable them and save. Empty or disabled fields are not shown.</p>
          <div id="physical-traits" role="group" aria-label="Physical traits" aria-describedby="physical-traits-help" hidden>
            ${field("eyeColor", "Eye color", { required: false, attributes: 'maxlength="500" disabled' })}
            <div id="metric-measurements">
              ${field("heightCm", "Height (cm)", { type: "number", required: false, attributes: 'min="0.1" max="300" step="any" disabled' })}
              ${field("weightKg", "Weight (kg)", { type: "number", required: false, attributes: 'min="0.1" max="1000" step="any" disabled' })}
            </div>
            <div id="imperial-measurements" hidden>
              <div class="height-inputs">
                <div>${field("heightFeet", "Height (feet)", { type: "number", required: false, attributes: 'min="0" max="9" step="1" disabled' })}</div>
                <div>${field("heightInches", "Height (inches)", { type: "number", required: false, attributes: 'min="0" max="11" step="1" disabled' })}</div>
              </div>
              ${field("weightPounds", "Weight (lb)", { type: "number", required: false, attributes: 'min="0.1" max="2204.6226218487757" step="any" disabled' })}
            </div>
            ${unitToggle("measurement-units", { disabled: true })}
          </div>
        </div>
      </section>
      <section><h2>Medical information</h2>
        <p id="medical-fields-help" class="muted">Disabled allergies, medications and conditions show None. Only leave them disabled if that is accurate; if unsure, enable the field and enter Unknown. Enter one item per line for lists.</p>
        <p class="muted">The other fields are optional and shown only when enabled and filled. Use only the insurance provider's name; never enter passport, personal ID or insurance policy numbers.</p>
        ${[
          ["allergies", "Allergies"],
          ["medications", "Medications"],
          ["conditions", "Chronic illnesses or pre-existing conditions"],
          ["implants", "Implants (such as a pacemaker)"],
          ["medicalHistory", "Relevant medical history"],
          [
            "insuranceProvider",
            "Health insurance provider (name only, no policy numbers)",
          ],
          [
            "carePreferences",
            "Religious or care preferences relevant to medical treatment",
          ],
        ]
          .map(([name, label]) => medicalField(name, label))
          .join("")}
      </section>
      <section><h2>Emergency contacts <span class="muted">(recommended)</span></h2>
        <p id="contacts-help" class="muted">Add up to five contacts, or remove all contacts to leave this empty. Every added contact needs a name, relationship and international phone number.</p>
        <div id="contacts" aria-describedby="contacts-help"></div>
        <button id="add-contact" class="secondary" type="button">Add another emergency contact</button>
      </section>
      <section aria-label="Additional notes">${medicalField("notes", "Additional notes")}</section>
      ${creating ? '<section><label class="confirmation"><input id="consent" type="checkbox" required> I have consent to publish this emergency information and any supplied emergency contacts\' phone numbers publicly.</label></section>' : ""}
      <section id="encryption-panel" class="key-card" aria-labelledby="encryption-title">
        <h2 id="encryption-title">Keep your decryption key</h2>
        <p>Profile information is encrypted in your browser. Every complete working link to your profile, including the read, tag writer and private management links, contains the encryption key. Anyone holding one of these links can read your information. The private management link also allows editing or deleting it. The server cannot recover a lost key. Keep your complete private management link and key backup securely.</p>
        ${creating ? '<p class="muted">After creating your tag, download a backup containing your decryption key and full private management URL from the management page.</p>' : ""}
        <p id="migration-warning" hidden>Encrypting this legacy profile changes its complete read and edit links. Existing NFC tags and QR codes must be rewritten. Previously saved plaintext copies cannot be recalled.</p>
        <button id="download-key" class="secondary" type="button" disabled>Download decryption-key backup</button>
      </section>
      <div class="actions"><button id="save-profile" type="submit">${creating ? "Create tag" : "Save changes"}</button></div>
      </fieldset>
    </form>
    <p id="form-status" role="status" aria-live="polite" hidden>Loading...</p>
    ${creating ? "" : `<section class="danger-zone"><h2>Remove this tag</h2><p>Removal disables the emergency page and writer. Copies already saved by others cannot be recalled.</p><label class="confirmation"><input id="confirm-delete" type="checkbox"> I want to permanently delete this tag's profile.</label><button id="delete-tag" class="secondary" type="button" disabled>Delete tag</button></section>`}
  `,
    {
      script: [
        "profile-crypto.js?v=encryption-v1",
        "profile-units.js",
        "manage-tag.js?v=encryption-v1",
      ],
    },
  );
}
