# CrashTap

**Essential information. One tap away.**

CrashTap is an open-source project that connects a small NFC tag to a readable
emergency information page. A tap can bring up the medical details someone has
chosen to share and phone numbers for their emergency contacts, without an app,
an account or a login prompt.

[Visit CrashTap](https://crashtap.cc/) |
[Cloudflare setup guide](docs/cloudflare-setup.md)

## How it works

1. **Create your page.** Open an invitation link, choose what to share and save
   your private editing link.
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
color, height in centimetres and weight in kilograms. Implants, medical history,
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
- **Plain emergency pages.** Reading requires no JavaScript, cookies or login.
  There are no advertising or analytics scripts.
- **Self-hosted assets.** Fonts, styles, icons and the phone-handoff QR generator
  are served by the site itself, not third-party services.
- **A small stack.** Cloudflare Workers renders the pages; D1 stores profiles
  and hashed invitation/editing credentials. Public assets contain no profiles.

The interface uses a restrained design with a red icon and wordmark, readable self-hosted fonts
and automatic system dark mode.

## Tags and phones

Supported writable, NDEF-compatible tags: **NTAG213, NTAG215 and NTAG216**.

The built-in writer requires **Chrome on an NFC-enabled Android phone**, NFC
switched on and an HTTPS connection. Starting on a computer? Expand
**On your Computer? Continue on your phone!** on the writer page, then scan its
QR code to continue on your phone.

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
The vinyl-cut SVG artwork is included as an [icon](icon.svg) and an
[icon with outlined text](icon-text-path.svg).

## Privacy and limitations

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

Tests use fictional records and isolated temporary databases; they do not
deploy to Cloudflare. Physical NFC writing still needs a phone and tag.

Wrangler watches Worker code during development. Rebuild with `npm run build`
after changing static assets. Profile edits are database updates and need
neither a build nor a restart.
