# CrashTap

App-free emergency information for a cyclist's NFC tag. A phone opens
`https://crashtap.cc/r/<random-token>`: readable medical information and up to five
tap-to-call contacts, without JavaScript, cookies, accounts or third-party requests.
The homepage explains the project, supported tags and frequently asked questions.
Unknown URLs return a generic 404; there is no rider directory or sitemap.

Cloudflare Workers renders profiles from D1 on access. Signup is invite-only;
editing uses a private capability link, not an account or SSO. The interface is
monochrome, follows system dark mode and uses self-hosted Atkinson Hyperlegible
with system-font fallbacks.

**Anyone with the URL can read the page.** Tokens prevent guessing, not sharing,
screenshots or cloning. Collect the rider's and contacts' consent. Never add an
address, full date of birth, insurance number, location or itinerary.

## Get started

Requires Node.js 22 or newer and npm.

```sh
npm ci
npm run db:migrate
npm run dev
```

In another terminal, generate a local invitation:

```sh
npm run users -- add
```

Open the printed `/c/...` link. Complete the profile and consent checkbox; signup
creates one tag and opens `/m/<tagtoken>#<edittoken>`. **Save that entire edit link**,
including the fragment. The page offers copying and downloading it. Opening the
invitation does not consume it; successful submission does, atomically, unless
the invitation was explicitly created as durable.

Local links default to `http://127.0.0.1:8787`. Use `--base-url` if your port or
HTTPS tunnel differs. `/` serves the informational landing page. Local D1 lives in
`.wrangler/state/`; do not delete it to restart development.

**Upgrading from the static version?** Migrate and import your existing
`data/riders.json` before relying on the new server; see below. Building assets
does not import profiles. Local and remote D1 are separate databases.

**[Cloudflare setup and operating guide](docs/cloudflare-setup.md)**

## URLs and administration

| URL                         | Purpose                                                      |
| --------------------------- | ------------------------------------------------------------ |
| `/`                         | Informational landing page and FAQ                           |
| `/c/<invitetoken>`          | Signup invitation; single-use by default, optionally durable |
| `/r/<tagtoken>`             | Public, server-rendered, JavaScript-free emergency profile   |
| `/w/<tagtoken>`             | Browser writer for that public URL                           |
| `/m/<tagtoken>#<edittoken>` | Private management link for only that tag                    |

Two stickers with the same public URL share one profile. Independently editable
tags need separate signups. Editing never rotates the public token.

```sh
export CRASHTAP_BASE_URL=https://crashtap.cc
npm run users -- add --remote
npm run admin -- invite --days 14 --remote
npm run users -- add --durable --remote
npm run admin -- list-invites --remote
npm run admin -- revoke-invite INVITE_ID --yes --remote
npm run admin -- list --remote
npm run admin -- edit-link TAG_TOKEN --yes --remote
npm run admin -- remove TAG_TOKEN --yes --remote
```

**Commands default to local D1. `--remote` changes the production database
immediately, without redeploying.** Remote commands require Cloudflare
authentication. `add` is an alias for `invite`, not a prompt for medical data.
`--base-url https://crashtap.cc` can replace the environment variable.
The former `CYCLESOS_BASE_URL` is still accepted for compatibility;
`CRASHTAP_BASE_URL` takes precedence when both are set.
`list` prints public tag tokens and update times, not medical data or edit secrets.

Ordinary invitations expire after seven days and allow one successful signup.
`--durable` creates a **reusable link with no expiry until revoked**; every
submission creates an independent profile and private edit link. It cannot be
combined with `--days`. Anyone holding the durable link can create profiles and
use database quotas, so share it only with intended users.

Creation prints an **Invitation ID**, also available through `list-invites`.
Use that non-secret ID, not the signup token or full URL, with `revoke-invite`.
Revocation immediately blocks future submissions, including forms already open
in a browser; it does not delete or change existing profiles or their edit links.
Both durable and ordinary invitations can be revoked. `list-invites` shows
active/used/expired/revoked status, but cannot recover the original signup URL.
Keep durable URLs securely if you want to share them again.

After updating an existing installation, run `npm run db:migrate` locally and
`npm run db:migrate -- --remote` before deploying to production.
The durable-invitation migration preserves existing profiles and invitations.

Owners edit or delete through their saved management link. Administrators can use
`edit-link` for a lost/leaked credential: it invalidates previous edit links for
that tag, without changing its public URL or profile. There is no routine token
rotation, login, email recovery or multi-tag management link.

Invite/edit secrets are 256-bit random capabilities; D1 stores their SHA-256
hashes. The browser sends the editing secret in an authorization header, never
the URL path/query. Management responses are `no-store`; no cookies, analytics,
externally hosted scripts or local-storage credentials are used. Whoever holds a full
management link can edit/delete that profile: keep terminal output and downloads
private. Save it in a password manager or another secure place.

## Write a tag from Android

Open the deployed rider page in **Chrome on an NFC-enabled Android phone** and
tap **Write an NFC tag** in its footer. This opens
`/w/<tagtoken>`, specific to that tag. If you opened it on a computer, scan the
**Continue on your phone** QR code and open the link in Chrome on Android.
The QR opens the same writer page, not the emergency profile. It is generated
locally by a self-hosted library; no URL is sent to a QR service. The QR stays
black on white in dark mode, and a writer link is available to copy instead.
Open the desktop page through your HTTPS tunnel or deployed domain, not
`localhost`/`127.0.0.1`, which points to the phone itself when scanned.
Enable NFC, unlock the phone, confirm
that you want to replace the tag's contents, tap **Write tag**, approve NFC access
and hold a writable NTAG215 against the phone until writing finishes. Close the
writer and tap the tag normally to check it opens the correct rider page.

No separate app is needed in a supported browser. The writer is a separate page
with same-origin JavaScript files; emergency pages remain JavaScript-free.
Browser writing requires HTTPS (loopback is also suitable for local development);
it is not supported in desktop Chrome, Firefox or iPhone Safari. Unsupported
browsers show the rider URL so an NFC-writing app can write it as one URL/URI
record instead.

Tags are deliberately left **rewritable**. Anyone with physical access could
overwrite the link, so check the mounted tag periodically. Do not make it
permanently read-only. Normal profile edits need no rewrite. Deleting the profile
disables both its emergency page and writer. **Only write real tags from your final
HTTPS domain**, not a temporary tunnel hostname.

### Vinyl-cut artwork

[Download the SVG](src/static/assets/emergency-nfc.svg), also served as
`/assets/emergency-nfc.svg`, displayed at the top of each emergency page and linked
from the tag writer. It combines the
Star of Life with generic NFC/contactless waves in one colour. The default canvas
is **70 x 40 mm**, with a transparent background, closed filled paths and real
compound-path cutouts. There are no fonts, strokes, embedded images or external
resources to convert before cutting.

Import it into your cutter software as vector cut artwork, preserve its aspect
ratio and compound paths, and use transfer tape to retain the separate pieces.
Test-cut before shrinking it: the medical symbol has small internal detail.
Use contrasting vinyl and add "tap phone here", printed emergency numbers and
the rider's QR separately; this generic artwork contains no rider information.

## Profile fields and legacy migration

Allergies, medications, conditions and additional notes have default-off switches
in the signup form. Enable a switch to enter text. Disabled medical lists are
stored as empty arrays and display **None**; only leave them disabled when that is
accurate. If unsure, enable the field and enter **Unknown**. Existing profiles
with medical entries keep those fields enabled when opened for editing.

Additional notes are optional Markdown, up to 10,000 characters, and are omitted
from the emergency page when disabled or empty. Formatting, lists, headings,
code and HTTP(S), `mailto:` and `tel:` links are supported. Raw HTML is escaped,
images do not load, and links do not send a referrer. Notes remain public.

Each tag has this profile structure (fictional data). New owners enter it through
their invitation form:

```json
{
  "name": "Alex Example",
  "birthYear": 1985,
  "bloodType": "Unknown",
  "allergies": ["Unknown"],
  "medications": ["None known"],
  "conditions": ["Unknown"],
  "contacts": [
    {
      "name": "Sam Example",
      "relationship": "Partner",
      "phone": "+44 7700 900001"
    },
    {
      "name": "Robin Example",
      "relationship": "Friend",
      "phone": "+44 7700 900002"
    }
  ]
}
```

Emergency contacts are optional: `contacts` may be an empty array or contain up
to five entries. Use **Add emergency contact** and **Remove contact** in the form.
Every added contact requires a name, relationship and international phone number.
With no contacts, the emergency page omits that card. Existing two-contact
profiles continue to work without a database migration.

The old static application's `data/riders.json` is an array of records with
these fields plus the existing `id` and `token`. Import that file to preserve
existing NFC URLs; do not strip those identifiers or use the profile-only example
above as a legacy import:

```sh
# Local development:
npm run db:migrate
npm run admin -- import --file data/riders.json --yes

# Production, after creating/configuring D1:
npm run db:migrate -- --remote
npm run admin -- import --file data/riders.json --yes --remote
```

Import prints a private management link for each newly imported tag. Save these
securely and deliver each only to its owner. Existing tags are skipped, not
overwritten; the source JSON is untouched. An interrupted import can partially
apply: inspect `list` and use `edit-link` to recover missing credentials.
After migration D1 is authoritative; changing the old JSON no longer updates
profiles. The clean build publishes no medical HTML or JSON.

Supported blood types:
`A+`, `A-`, `B+`, `B-`, `AB+`, `AB-`, `O+`, `O-`, `Unknown`. Numbers must begin
with `+` and country code; spaces, parentheses and hyphens are accepted. Unknown
fields are rejected to reduce accidental publication of unrelated personal data.
Keep sensitive values out of shell arguments, Git, screenshots and shared logs.

## Development

```sh
npm test
npm run check
npm run build
```

Tests use fictional records in isolated temporary databases and exercise validation,
legacy imports, invitation migration/races/expiry/revocation, per-tag authorization, stable edits,
credential recovery, deletion, browser-form interactions, mocked Web NFC, QR decoding,
escaping, stale-page removal, build failures and real local Workers responses.
Actual NFC writing still needs a physical phone/tag test.
No tests deploy to Cloudflare. `npm run dev` binds to
loopback, not the shared network. Wrangler watches Worker code; rebuild with
`npm run build` after editing files in `src/static/`. Profile changes are database
writes and need neither a build nor a restart.

Emergency pages receive only HTML, a same-origin stylesheet, self-hosted WOFF2
fonts and the shared SVG. Regular and bold Atkinson Hyperlegible fonts include
Latin and extended Latin characters; other characters fall back to system fonts.
`font-display: swap` keeps text readable while fonts load. The bundled
[SIL Open Font License](src/static/assets/fonts/OFL.txt) permits redistribution.
The Worker applies security headers to every dynamic response, including errors.
Only creation, management and writer pages permit same-origin scripts; creation
and management use same-origin API requests. Static headers live in
`src/static/_headers`. Old Nunjucks templates are unused and not deployed.

**Free-tier compatible, not unlimited:** dynamic access uses Workers and D1
quotas; static CSS/JS/SVG/fonts are served as native assets. See the setup guide for
current allowances, backups and deployment verification. No cloud resources have
to be created for local development.
