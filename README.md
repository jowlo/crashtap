<img src="graphics/icon.svg" alt="CrashTap emergency NFC icon" width="96" height="96">

# CrashTap

**Essential information. One tap away.**

CrashTap is an open-source project that connects a small NFC tag to a readable
emergency information page. A tap can bring up the medical details someone has
chosen to share and phone numbers for their emergency contacts, without an app,
an account or a login prompt.

**Profile details are encrypted on-device using AES-GCM with a 256-bit key and
stored only encrypted for new and migrated profiles.** Only someone with the
complete links given to the owner, an NFC tag or QR code containing the secret,
or a saved key backup can decrypt them. If every copy of those links, tags,
QR codes and backups is lost, the encrypted details cannot be recovered—not
even by the administrator. Anyone who already copied a complete link can still
read the profile. Previously retained plaintext copies of legacy profiles are
not retroactively protected by migration.

[Visit CrashTap](https://crashtap.cc/) |
[Cloudflare setup guide](docs/cloudflare-setup.md)

## License

CrashTap's original code is licensed under
[GNU General Public License version 3](LICENSE) (`GPL-3.0-only`).
Commercial use is permitted. When distributing modified versions, provide
the corresponding source under GPLv3 and preserve the required notices.
When distributing built browser assets, also provide their corresponding
source, build scripts and dependency information. Merely hosting a modified
server does not, by itself, require publishing its source.

Optional donations to support CrashTap do not change the license.
Third-party dependencies, fonts and icons retain their respective licenses;
this code license does not apply to users' profile data.

## How it works

1. **Create your page.** Open an invitation link, choose what to share and save
   your decryption-key backup and complete private editing link.
2. **Write your tag.** Use Chrome on an NFC-enabled Android phone to write the
   public page's URL onto a supported tag.
3. **Tap to read.** An NFC-capable phone opens the emergency page in its browser,
   with readable details and tap-to-call contacts.

The tag stores a web link, not the medical information itself. Editing the
profile keeps that link unchanged, so there is no need to rewrite the tag.
Multiple stickers with the same link share one profile.

## What you can share

A profile contains a name, birth year, self-reported blood type and up to five
optional emergency contacts. Allergies, medications and conditions can each be
enabled separately. Additional notes support Markdown formatting.

The default-off **Physical traits** switch below blood type lets you share eye
color, height and weight. Switch between metric (cm/kg) and imperial
(feet/inches and pounds) when entering measurements. The emergency reader
defaults to the browser's locale (imperial for US, Liberia and Myanmar;
metric elsewhere) and lets readers switch units. Displayed conversions are
rounded; switching units alone preserves the stored metric values.
Implants, medical history,
insurance-provider name and care/religious preferences each have their own switch
after chronic illnesses. Additional notes are the final editable section.
Only enabled, filled optional fields are published; disabling a switch removes
its information when you save while preserving the unsaved draft.
Passport, personal-ID and insurance-policy numbers are not supported fields.

Medical fields start disabled and display **None** on the emergency page. Only
leave them disabled when that is accurate; if unsure, enable the field and enter
**Unknown**. Disabled notes and an empty contacts section are not shown.

Notes, medical history and care preferences support headings, lists, emphasis,
code and links, up to 10,000 characters each.
Raw HTML is escaped and images are not loaded.

## Simple by design

- **No accounts.** Each tag has its own private editing link. Save the complete
  link somewhere secure: anyone holding it can edit or delete that profile.
- **Invite-only creation.** Administrators issue single-use invitations or
  reusable, revocable signup links.
- **Browser-encrypted profiles.** Reading encrypted profiles requires JavaScript,
  internet access and the complete keyed link, but no cookies or login.
  There are no advertising or analytics scripts.
- **Privacy, not tracking.** No location tracking or analytics. Browser scripts
  handle end-to-end encryption and tag tools, not advertising or user tracking.
- **Self-hosted assets.** Fonts, styles, icons and the phone-handoff QR generator
  are served by the site itself, not third-party services.
- **A small stack.** Cloudflare Workers renders the pages; D1 stores profiles
  and hashed invitation/editing credentials. D1 stores ciphertext for encrypted
  profiles; public assets contain no profiles.

The interface uses a restrained design with a red icon and wordmark, readable self-hosted fonts
and automatic system dark mode.

## Tags and phones

Supported writable, NDEF-compatible tags: **NTAG213, NTAG215 and NTAG216**.

The built-in writer requires **Chrome on an NFC-enabled Android phone**, NFC
switched on and an HTTPS connection. Browsers without NFC writing show a
**Continue on an Android phone** card on the writer page. Scan its QR code
to continue on your phone.

The writer also generates a separate **emergency-page QR code**, downloadable
as PNG or SVG. Print it instead of an NFC tag or alongside one: both open the
same public emergency URL. The phone-handoff QR opens the writer, not the
emergency page. Both QR codes are generated locally, without an external service.
Use your final HTTPS domain before printing; internet access is still required.

Reading works in a normal browser on phones that support NFC web links,
including compatible iPhones. Chrome on Android is needed for writing, not
reading.

Write real tags using the final HTTPS domain, not a temporary tunnel address.
Tags remain rewritable; test them after mounting and check them periodically.
The vinyl-cut SVG artwork is included as an [icon](graphics/icon.svg) and an
[icon with outlined text](graphics/icon-text-path.svg).
The [editable text version](graphics/icon-text.svg) is also included.

Download the printable sticker sheet as a
[PDF](graphics/sticker-print-example.pdf) or
[editable SVG](graphics/sticker-print-example.svg).

<img src="graphics/sticker-print-example.png" alt="Printable CrashTap sticker sheet with black and red emergency-information icons" width="400">

## Privacy and limitations

### Browser encryption and complete links

New profiles are encrypted using AES-256-GCM from `@noble/ciphers`.
A cryptographically random 16-byte secret becomes a 22-character base64url
fragment on the read and writer links: `/r/TOKEN#KEY` and `/w/TOKEN#KEY`.
Native Web Crypto PBKDF2-SHA-256 derives a 256-bit AES key using 600,000
iterations and a fresh 16-byte salt on every save; the secret still has
**128 bits of entropy**, not 256. Do not replace it with a password.
A fresh 12-byte IV and authenticated version marker protect every save.
The server receives only the version, salt, IV and authenticated ciphertext.

New public tag IDs are 12-character random identifiers (72 bits); legacy
22-character IDs remain supported. This identifier locates the encrypted record
and is not its decryption key. Editing credentials remain 256-bit random secrets.

Private editing links use `/m/TOKEN?k=EDIT_SECRET#KEY`, keeping the
editing credential separate from the decryption secret. Normal HTTP requests
omit URL fragments; the manage credential in `k` is sent during navigation
and can appear in server/proxy logs. Keep invocation logging disabled, HTTPS,
`no-referrer` and `no-store`. Browser history, bookmarks, backups and chat services can
still contain the complete secret-bearing link. There is no key recovery:
an administrator can replace the editing credential but must combine it with
your existing backed-up key. No keys are stored in cookies or local storage.

Legacy plaintext profiles remain readable until explicitly migrated from their
editing page. Save a key backup and the complete private management link;
the editor does not require a backup acknowledgment before saving.
The public token stays unchanged, but **all NFC tags and QR codes must be rewritten**
to include the new fragment. Old stored copies, browser caches and D1 backups may
still contain plaintext; migration cannot retroactively erase them.

Encryption protects stored profile contents, not compromised devices or malicious
JavaScript served by the hosting operator. There is no independent verification
of the code delivered to a reader. Encrypted pages and their data use `no-store`.

**Emergency information is public to anyone with the tag's URL.** Random links
make profiles hard to guess, not private. There is no public profile directory,
but links, screenshots and copies can still be shared.

Publish only information you are comfortable making public, and get contacts'
consent before adding their phone numbers. Do not include an address, full date
of birth, passport/personal-ID number, insurance-policy number, location or itinerary. Keep editing and invitation
links private.

CrashTap is not a medical service or emergency alert system. It does not call
for help or track a location. Information is supplied by the tag owner and may
be incomplete or out of date; medical professionals must confirm blood type.
A first visit needs internet access, and offline availability is not guaranteed.
Keep printed emergency numbers as a backup.

## Run locally

Requires Node.js 22 or newer and npm. No Cloudflare resources are needed for
local development.

```sh
npm ci
npm run db:migrate
npm run dev
```

Open **http://127.0.0.1:8787/**. In another terminal, create an invitation:

```sh
npm run users -- add
```

Open the printed link, complete the profile and save the complete private
editing link, including the part after `#`.

Local D1 data lives in `.wrangler/state/` and is separate from production.
Do not delete it to restart development. Never commit profiles, database
exports, credentials or saved private links.

## Deploy to Cloudflare

Follow the [Cloudflare setup and operating guide](docs/cloudflare-setup.md) for
account setup, D1 configuration, custom domains, deployment, invitations,
backups and administration.

CLI commands use the local database by default; `--remote` targets production.
Do not import local test profiles into production. The application is compatible
with Cloudflare's free tiers, but dynamic requests remain subject to Workers
and D1 quotas.

## Development

```sh
npm test
npm run check
npm run build
```

Browser integration tests use Playwright Chromium; install it with
`npx playwright install chromium` before running the tests.

Tests use fictional records and isolated temporary databases; they do not
deploy to Cloudflare. Physical NFC writing still needs a phone and tag.

GitHub Actions runs the complete test suite, including Chromium integration
tests, for pull requests and pushes to `main`. It can also be started manually.
The workflow does not deploy or require Cloudflare credentials.

Wrangler watches Worker code during development. Rebuild with `npm run build`
after changing static assets. Profile edits are database updates and need
neither a build nor a restart.
