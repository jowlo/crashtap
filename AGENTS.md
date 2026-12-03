# Agent instructions

## Project and code map

CrashTap is an invite-only NFC/QR emergency-profile service on Cloudflare
Workers and D1. It uses JavaScript ES modules, npm and Node.js 22 or newer.
Original code is GPL-3.0-only; preserve third-party licenses and notices.
Read `README.md` and `docs/cloudflare-setup.md` before changing architecture or
operations. Treat historical design material as historical where it conflicts
with the current browser-encrypted implementation.

- `src/worker.js`: routing, capability authorization and D1 persistence.
- `lib/profile.js`, `lib/encrypted-profile.js`: shared validation and protocol.
- `lib/render.js`: server-rendered pages and shared emergency markup.
- `src/browser/`: browser cryptography and encrypted-profile reader.
- `src/static/assets/`: editor, writer, styles and self-hosted assets.
- `scripts/build.js`: builds disposable `dist/`; never edit generated output.
- `bin/admin.js`: invitation and administrative CLI.
- `migrations/`: incremental D1 schema migrations.
- `test/`: Node tests, isolated Worker/D1 integration and Chromium checks.

## Privacy and security invariants

- Encrypt and decrypt profile contents only in the browser. The server accepts
  encrypted new writes and validates envelope shape, not medical plaintext.
  Preserve explicit legacy-read support until deliberately migrated.
- Reuse `src/browser/crypto.js`; do not invent cryptography or silently change
  the versioned format. Current encryption is AES-256-GCM via `@noble/ciphers`,
  with Web Crypto PBKDF2-SHA-256 (600,000 iterations), fresh 16-byte salt and
  12-byte IV per save, and authenticated version data.
- The random 16-byte link secret has 128-bit entropy, even though the derived
  AES key is 256 bits. Never replace it with a short password.
- Preserve these complete-link formats:
  `/r/TOKEN#KEY`, `/w/TOKEN#KEY`, `/m/TOKEN?k=EDIT_SECRET#KEY`.
  The encryption secret is the direct fragment, not `key=` or `edit=`.
  Read/NFC/QR links must never contain the management credential.
- New tag IDs are 12 characters; legacy 22-character IDs remain supported.
  The tag ID is a locator, not a decryption credential. Editing requires a
  separate 256-bit capability, checked server-side.
- Anyone holding a complete working link can read the profile. A management
  link also permits editing/deleting. Never promise administrator recovery of
  lost encryption keys, protection from malicious hosted JavaScript, or erasure
  of old plaintext caches/backups.
- Keep no location tracking, analytics, advertising scripts or third-party
  widgets. Self-host fonts, icons, scripts and QR generation. External support
  links are plain links, not embeds.
- Preserve CSP, same-origin mutation checks, no-referrer, crawler exclusion and
  no-store policies for encrypted profiles, APIs and private pages. Keep
  invocation logging disabled: `?k=` reaches the server and may appear in logs.
- Escape profile values, retain safe Markdown rendering and validate decrypted
  profiles. Do not allow raw HTML, remote Markdown images or unsafe link schemes.
- This repository is public. Never commit actual profile data, invitation/edit
  credentials, private URLs, keys, exports, `.env*`, `.dev.vars*` or `.wrangler/`
  state. `data/` is private and ignored. Do not inspect it for ordinary coding
  tasks or print its contents in logs, reviews or screenshots.

## UX conventions

- The landing page stays script-free. Encrypted reader/editor/writer pages need
  JavaScript and must retain helpful static no-JavaScript recovery guidance.
- Keep generic chat-preview metadata free of medical information and keys.
  Public demos must contain fictional data; never publish their management link.
- In profile forms, put the sharing warning directly under the Identity heading.
  Keep the key card immediately before the save action, with visible top padding.
- Creation starts with one expanded, removable emergency contact. Contacts are
  recommended, not mandatory; all can be removed, with at most five allowed.
  Button labels are "Add another emergency contact" and "Remove this contact".
  Do not insert a blank contact into an existing saved profile.
- Clicking an inactive optional medical text field enables its switch. Blurring
  an empty/whitespace-only field switches it off; filled drafts remain enabled.
  Preserve switch-click ordering and never unlock busy, deleted or unauthenticated
  forms. Physical traits remain a separate group switch.
- Disabled optional fields are omitted on save without discarding unsaved drafts.
  Empty allergies, medications and conditions display "None"; preserve the
  guidance to enter "Unknown" when appropriate.
- Do not require a key-backup checkbox. Complete backups include the key and full
  private management URL and become available after creation. Keep download
  actions from replacing form status with a key-download-request message.
- Preserve mobile layouts, keyboard access, accessible icon labels and dark mode.
  Brand reds are `#D45757` in light mode and `#B84242` in dark mode.
  Check selector specificity: `section:first-of-type` can override section padding.

## Validation

- Use `npm run check` for Prettier, `npm run build` for generated assets and
  `npm test` for the full suite. Prefer focused tests for small changes, e.g.
  `node --test test/manage.test.js test/writer.test.js test/crypto.test.js`.
  `test/site.test.js` covers real Worker/D1 and browser behavior.
- Add focused regression cases for changed behavior. Exercise interactive
  browser changes in Chromium, including mobile layout where relevant; mocks
  alone do not catch blur/click ordering or CSS specificity.
- Tests use isolated temporary databases and fictional profiles. Never create or
  alter real profiles merely to validate UI changes.
- Keep `initialize()` as the editor's last executable expression: the VM test
  harness awaits it. Tests running builds in temporary workspaces must copy
  required build inputs, including `LICENSE`.
- Documentation-only edits need no application suite. Format changed Markdown
  and check `git diff --check`.

## Operations and changes

- Make surgical changes and keep protocol, callers, tests and documentation
  consistent. Preserve unrelated work and user artwork; stage explicit paths,
  never `git add .`.
- A code edit does not by itself authorize a production deployment, database
  migration, credential rotation or profile rewrite. Perform those only when
  requested as part of the task.
- Use `npm run dev` locally. Concurrent previews need separate ports and
  `--persist-to` directories; do not share live SQLite state or stop user servers.
- For authorized publication, push the intended branch and deploy with
  `WRANGLER_SEND_METRICS=false npm run deploy`. Verify the live result, not just
  Wrangler's success message. `npm run verify -- --base-url https://crashtap.cc
--tag TOKEN` checks a deployed public route without needing the fragment.
- Keep production D1 configuration intact; do not replace the real database ID
  with the all-zero local preview ID. Use incremental migrations, not schema
  recreation or blanket data replacement.
- If explicitly migrating real profiles, fetch current data in-browser rather
  than using stale local fixtures. Back up new keys and complete links securely
  before writes; verify exact decrypted equivalence without logging plaintext.
  Link/key changes require rewriting affected NFC tags and QR codes.
