# CrashTap: Cloudflare setup and operation

## 1. Prepare the account and domain

The production hostname for this project is `crashtap.cc`.
You need a Cloudflare account with Workers enabled and an
**active DNS zone in that account**. If the domain is elsewhere, first add the
zone to Cloudflare, follow its nameserver migration instructions, and wait for
activation. Review existing DNS records before any change; do not overwrite
another site's hostname.

Protect the registrar and Cloudflare accounts with 2FA. Enable domain auto-renew,
registrar lock and renewal reminders. Keep printed emergency numbers on the
equipment: domain expiry, no signal and dead phones remain failure modes.

This project uses a Worker plus one D1 database, both available on the Workers
Free plan within quotas. CSS, JavaScript, SVG and self-hosted fonts are native static assets.
There is no R2 subscription or authentication provider. Use local direct upload
and keep medical data, database exports and capability links out of Git and logs.

## 2. Install and try it locally

Install Node.js 22+ and npm, then in this directory:

```sh
npm ci
npm run db:migrate
npm run dev
```

In another terminal:

```sh
npm run users -- add
```

Open the printed local invitation. It creates one profile and opens a private
`/m/<tagtoken>#<edittoken>` link. Save the **entire** link, including the fragment,
using the page's copy/download buttons. It controls only that tag. The public
emergency URL is `/r/<tagtoken>` and the writer is `/w/<tagtoken>`.
`/` shows the informational landing page and FAQ. Stop development with Ctrl-C when finished.

Emergency contacts are optional. Owners can add or remove them in the form,
with a maximum of five; every supplied contact needs a name, relationship and
international phone number. Leaving the list empty hides the public contacts card.

Commands default to local D1 in `.wrangler/state/`, not production. Do not remove
that directory when restarting: it contains local profiles. No Cloudflare login
is required locally. HTTP is accepted only for local loopback; a phone needs an
HTTPS tunnel or deployment for browser NFC. Pass `--base-url https://YOUR-TUNNEL`
when issuing test invitations through a tunnel. Never write permanent tags with
that temporary hostname.

Only collect information the rider wants publicly readable by anyone who finds
the tag. Obtain emergency contacts' consent to publish their numbers. Use birth
year, not full date of birth; do not include addresses, insurance identifiers,
photos, routes or location. Blood type is self-reported, not safe evidence for
transfusion. The page labels this explicitly.

The [README](../README.md) documents the profile format and CLI. If upgrading,
import existing data **before switching over**:

```sh
npm run admin -- import --file data/riders.json --yes
```

This preserves existing public tag tokens and prints new private edit links.
Save them securely and deliver each only to its owner. The old JSON is untouched;
existing database tags are skipped rather than overwritten. Editing JSON after
import has no effect on D1. Protect local files and encrypted backups; Windows
users should also restrict access using filesystem ACLs.

## 3. Create D1 and configure the custom domain

```sh
./node_modules/.bin/wrangler login
./node_modules/.bin/wrangler whoami
./node_modules/.bin/wrangler d1 create crashtap
```

Confirm the intended Cloudflare account before creating resources. If you have
several accounts, set the correct `account_id` in `wrangler.jsonc`.
Replace the placeholder `database_id` in its existing `d1_databases` entry with
the UUID printed by `d1 create`. Keep `binding: "DB"` and point `database_name`
at the database you created. The all-zero UUID is for local development only.
Do not commit Cloudflare API tokens or medical data.

If you already created a database before the CrashTap rename, reuse its existing
name and UUID instead of creating a replacement. Renaming the app does not rename
Cloudflare resources. Keep the existing binding, database ID and local
`.wrangler/state/` to preserve profiles, invitations and editing credentials.

Edit `wrangler.jsonc`, choosing a unique Worker `name` in your account, and add
this **top-level** property, replacing the example hostname:

```json
"routes": [
  { "pattern": "crashtap.cc", "custom_domain": true }
]
```

Keep these existing settings:

```json
"workers_dev": false,
"preview_urls": false,
"main": "src/worker.js",
"assets": {
  "directory": "./dist",
  "html_handling": "none",
  "not_found_handling": "none"
},
"d1_databases": [
  {
    "binding": "DB",
    "database_name": "crashtap",
    "database_id": "YOUR-REAL-DATABASE-UUID",
    "preview_database_id": "00000000-0000-0000-0000-000000000000",
    "migrations_dir": "migrations"
  }
],
"observability": {
  "enabled": false
}
```

These are fragments to merge into the existing configuration, not standalone
replacement files. Custom Domain patterns are hostnames without `https://` or
`/*`. Cloudflare creates the DNS record and certificate; an existing CNAME on
the selected hostname must be resolved first. Use a new dedicated hostname
rather than deleting a record used by another service.

Here `preview_database_id` preserves the existing local emulator's storage
identity; it does not create a cloud preview database or deployment.
`npm run dev` and commands without `--remote` use local D1. Production uses
`database_id` and starts independently: deployment never copies local records.
For a fresh production launch, apply remote migrations and skip all imports.
Do not use `wrangler dev --remote` or D1's `--preview` flag with this local-only ID.

`workers_dev: false` disables the alternate public workers.dev hostname.
`preview_urls: false` disables public version URLs (still named `preview_urls`
in Wrangler). Do not enable branch/PR Previews or connect Git automatic
deployments with production records. If you later need previews, use fictional
data or protect the preview hostname with Cloudflare Access. **Never put Access,
a login, a PIN, a JavaScript challenge or an interstitial on the emergency domain.**
Review zone-wide security rules, redirects, analytics, Zaraz and browser script
injection so they do not add resources, logging or prompts to this hostname.

`observability` is disabled to avoid application request logging. This does not
prevent Cloudflare itself from processing request URLs or retaining platform
telemetry; assess your account's analytics/Logpush settings and retention too.

## 4. Migrate, import if needed, and deploy

```sh
npm run db:migrate -- --remote

# Only for an existing static installation; save the private edit-link output:
npm run admin -- import --file data/riders.json --yes --remote --base-url https://crashtap.cc

npm run deploy
```

Skip `import` for a new installation. **Local data is not automatically copied
to production.** A local migration/import does not migrate/import remote D1.
Apply remote migrations and import before switching existing tags to this Worker.
For unattended
deployment, use a narrowly scoped Cloudflare API token and
`CLOUDFLARE_ACCOUNT_ID`/`CLOUDFLARE_API_TOKEN` environment variables, never a global
API key or committed secret.

`npm run deploy` cleans `dist/`, copies public assets and bundles the Worker.
It publishes no medical HTML or local JSON. Old static medical pages are removed
from the asset build so that deleted profiles cannot bypass D1. A failed asset
build clears deployable output. The database is persistent and is not reset by
builds/deployments. Do not deploy stale `dist/` directly.

The CLI uses owner-only temporary SQL files rather than putting medical values
or raw edit secrets in command arguments. Invite/import/recovery output is still
sensitive: do not record/share terminal sessions. Avoid verbose Wrangler tracing
with real data. Imports can partly apply if interrupted; inspect with `list`
and use `edit-link` for any missing management credentials.

Wait for DNS and the custom-domain certificate to become ready. In the dashboard,
check **Workers & Pages → your Worker → Settings → Domains & Routes**: only the
intended Custom Domain should be public; workers.dev and Version URLs must be
disabled. Check that there are no separate old preview deployments serving data.

Then invite the first new owner:

```sh
export CRASHTAP_BASE_URL=https://crashtap.cc
npm run users -- add --remote
# Equivalent, with a different expiry:
npm run admin -- invite --days 14 --remote
# Up to 10 profiles, expiring after 14 days:
npm run users -- add --max-profiles 10 --days 14 --remote
# Up to 10 profiles, with no expiry:
npm run users -- add --max-profiles 10 --no-expiry --remote
# One profile, with no expiry:
npm run users -- add --no-expiry --remote
# Unlimited signups with no expiry until revoked:
npm run users -- add --durable --remote
```

Send invitations privately. Invitations default to one profile and seven days.
`--max-profiles X` sets a positive safe-integer limit on successful profile
creations. `--days` accepts 1-365; `--no-expiry` removes expiry without changing
the profile limit. A capped link stops accepting signups when either its limit
or expiry is reached.

`--durable` retains unlimited signups with no expiry by default; add
`--max-profiles X` to cap a durable link. Neither `--durable` nor `--no-expiry`
can be combined with `--days`.

Visiting a link does not consume a use, so ordinary link previews/scanners do
not use it up. Each valid, consented submission atomically creates one tag and
increments the link's usage. Concurrent signups cannot exceed its limit, and
failed creations do not use a slot. Limits count total successful creations:
deleting a profile does not restore a slot.
Every successful submission creates a separate tag and private management link,
including resubmissions. Exhausted/expired/revoked invitations return unavailable.
If signup succeeds but the connection fails before the edit link arrives, do not
assume the link was saved: the administrator can locate the new tag with `list`
and issue a replacement edit credential.

List and revoke invitations with the non-secret Invitation ID printed at creation:

```sh
npm run admin -- list-invites --remote
npm run admin -- revoke-invite INVITE_ID --yes --remote
```

Omit `--remote` for local development and tunnel links. Listing shows IDs, type,
status, expiry and profiles created/limit (`unlimited` when uncapped), never
signup tokens; original signup URLs cannot be recovered
from their hashes. Save invitation links securely. Revocation blocks new submissions
immediately, including forms already open, but leaves all existing profiles and
their management links unchanged. It works for ordinary invitations too.
Anyone holding an active invitation link can create profiles and consume its slots
and service quotas;
keep distribution controlled and revoke it if leaked.

For existing installations, apply the new `0004_invite_profile_limits.sql` migration
using `npm run db:migrate` locally or `npm run db:migrate -- --remote` before
deploying. It preserves profiles, credentials and existing invitation state:
single-use links stay single-use and existing durable links remain unlimited.
Usage counting for existing unlimited links starts at migration; earlier
creations cannot be reconstructed from their records. Deploy the updated Worker
before issuing capped links. Migration and deployment are separate operations;
changing the code does not perform either automatically.

No accounts or Google/Apple login are required. The owner must save the full
management link. The encryption secret is a URL fragment, not part of HTTP
requests. The editing credential is the `k` query parameter on new links;
the management script authenticates API calls with that credential in a bearer header.
Only hashes of invite/edit secrets are stored in D1. Anyone holding a full edit
link can change or delete that one profile; never write it to the NFC tag/QR.

New profiles are encrypted and decrypted only in the browser, using AES-256-GCM
from `@noble/ciphers` and native Web Crypto PBKDF2-SHA-256 (600,000 iterations).
A random 128-bit secret is represented by 22 URL-safe characters; PBKDF2 derives
a 256-bit AES key without increasing its entropy. Each save uses a fresh 16-byte
salt and 12-byte IV. D1 stores a versioned ciphertext envelope, never the key.
New profile API writes reject plaintext. Existing plaintext profiles remain
readable only to allow an explicit browser migration.

Before deploying this version, apply `0003_short_tag_tokens.sql` with
`npm run db:migrate -- --remote` (or omit `--remote` for local development).
It preserves existing profiles, editing hashes and timestamps while accepting
both new 12-character random tag IDs and legacy 22-character IDs. It does not
encrypt any profiles: owners must migrate those through the browser.

Complete read/writer links are `/r/TOKEN#KEY` and `/w/TOKEN#KEY`; private edit
links are `/m/TOKEN?k=EDIT_SECRET#KEY`. The encryption secret stays in the fragment;
the manage credential in the query reaches the server and may appear in proxy
logs. Keep invocation logging disabled and never share a manage link.
Preserve the entire fragment in NFC
and QR records. Download a key backup from the management page after creation;
the file includes the key and full private management URL. Save a backup before
migrating a legacy profile. There is no mandatory backup acknowledgment.
Migrating a legacy profile preserves its token but requires rewriting every tag
and QR with the keyed link. Previously cached pages and backups can retain
plaintext. Lost keys cannot be recovered; administrator credential replacement
does not recover a key. Hosting code and the reading device must still be trusted.
Chat providers can read complete links shared through their services.

The `/w/<tagtoken>` writer includes a collapsed
**On your Computer? Continue on your phone!** section for desktop users. Expand
it, scan the QR code and open the same writer URL in Chrome on an NFC-enabled
Android phone. QR generation runs locally using a self-hosted JavaScript library,
not an external QR service. The code contains only the public writer URL, never
the private edit credential. A copyable writer link is also available.

The writer also has an **emergency-page QR code** with PNG and SVG downloads.
This contains the same `/r/<tagtoken>` URL as the NFC tag, so it can replace an
NFC sticker or be printed alongside one. It does not open the writer or include
an edit credential. Generation and downloads happen locally in the browser.
Use the final HTTPS domain before printing and test the printed QR with a phone.
Opening its emergency page still requires internet access.

The create/edit form's default-off **Physical traits** switch below blood type
enables optional eye color, height (cm) and weight (kg) together. Implants,
medical history, insurance-provider name and care/religious preferences each
have an independent switch after chronic illnesses. Additional notes are last.
Empty optional fields are omitted. Disabled details are removed when saving
without discarding the unsaved draft; old profiles without these fields
remain compatible and need no database migration. History and preferences use
the same safe Markdown renderer as notes. Everything entered is public:
passport, personal-ID and insurance-policy numbers are deliberately excluded.

## 5. Verify every deployment

```sh
export CRASHTAP_BASE_URL=https://crashtap.cc
npm run admin -- list --remote
npm run verify -- --tag TAG_TOKEN
```

`TAG_TOKEN` is the final component of the public emergency URL, not an old rider
UUID or edit secret. Verification checks:

- The clean rider URL returns **200 with no redirect**, not a challenge or login.
- The homepage returns **200**, with informational content and no profile directory.
- Security headers and `Cache-Control: private, max-age=600` are present.
- The same-origin stylesheet works, and the HTML has no script elements.
- The rider footer links to `/w/<tagtoken>`, which loads its same-origin
  writer and QR generator scripts.
- Random unknown tokens, `/r/`, `/index.html`, `/sitemap.xml`, data-file
  paths and `/_headers` return **404**, with identical generic bodies.
- Unknown/removed tag writer URLs, and old `/r/<tagtoken>/write` paths, also 404.
- HTTP robots directives and HTML metadata discourage indexing, and `robots.txt`
  disallows crawling.

Unknown pages must not redirect to a homepage or fall back to status 200.
There is deliberately no `index.html`, sitemap or directory of riders.

The Worker renders `/r/<tagtoken>` on access and applies CSP, no-referrer,
noindex, nosniff, anti-framing, restricted permissions and HSTS to dynamic
responses, including errors. `src/static/_headers` protects static assets;
static header rules do not apply to Worker-generated responses.
Creation, management, writer and encrypted emergency pages permit same-origin scripts.
Atkinson Hyperlegible regular/bold fonts are served from the same origin under
the bundled SIL Open Font License, with system-font fallback and non-blocking
font loading. CSP permits only same-origin fonts; no requests to Google are made.
Creation/management/encrypted readers also permit same-origin API requests; those pages and APIs
are `no-store`. Unknown public routes return identical script-free 404s.
The management shell itself is generic and includes no profile data until the
edit secret has authenticated an API request.

Encrypted emergency HTML and ciphertext APIs use `no-store`. Legacy plaintext
rider HTML and most assets can be reused by a browser for ten minutes.
Stylesheets and the profile editor script use versioned URLs and
`private, no-cache`, allowing storage but requiring revalidation so interface
updates appear on reload. Previously loaded
HTML may be readable without signal, **but there is no guaranteed offline mode**;
a first tap always requires connectivity. Browser or Cloudflare behaviour can
vary, so run verification on the real deployment.

Database errors return 503, not a false 404. Cloudflare-generated errors, quota
failures and zone-level challenges may bypass Worker headers. Investigate failed
verification rather than accepting a 200 fallback or weakening its checks.

Finally test from ordinary iOS and Android phones, with no Cloudflare session,
including on mobile data and relevant Wi-Fi. Test starting from the lock screen;
Android commonly needs unlocking before it scans a URL tag. Confirm there is
no application login or prompt beyond the phone/browser's normal handling.
Do not publish the real
tag URL in a public uptime monitor, URL scanner or QR-generation website.

## 6. Write and label the tag

1. Use an NTAG215 NFC Forum Type 2 sticker. Use ferrite-backed/on-metal hardware
   for metal mounting.
2. Obtain the public URL from the owner's saved management page. Open the deployed rider
   page in **Chrome on an NFC-enabled Android phone**, then use the footer's
   **Write an NFC tag** link. The writer URL is
   `/w/<tagtoken>`; it writes `/r/<tagtoken>`, not itself or a management link.
3. Enable NFC and unlock the phone. On the writer page, confirm replacement,
   tap **Write tag**, allow NFC permission and hold the sticker against the NFC
   antenna until success is reported. Keep the page visible. It writes exactly
   **one NDEF URI record**, with no medical data stored directly on the tag.
   The operation can be cancelled and times out after 60 seconds. Leave the tag
   rewritable; never use "make permanently read-only" or set irreversible lock
   bits. Anyone with physical access could overwrite the link, an accepted risk.
4. Tap the actual mounted tag with both phone types and verify that it opens the
   clean URL. Never rely only on a test of the URL in a desktop browser.
5. Add an NFC symbol and "Emergency medical information — tap phone here", an
   offline-generated QR of the same URL, and printed emergency contact numbers.

Use the provided **[icon](../graphics/icon.svg)** or
**[icon with outlined text](../graphics/icon-text-path.svg)** for the NFC symbol and
Star of Life. The tag writer links to `/assets/icon.svg` and
`/assets/icon-text-path.svg`. They use transparent **30 x 30 mm** and
**40 x 10 mm** canvases respectively, with filled paths, compound-path cutouts,
no font dependencies and no strokes.
Import it as vector cut artwork, preserve compound paths and aspect ratio, and
use transfer tape to position the separate pieces. Test-cut at the intended size
before applying it; shrinking can make the NFC cutouts and lettering hard to weed.
Choose vinyl that contrasts with the mounting surface. Add the human-readable
instruction, printed phone numbers and rider-specific QR separately.

The browser writer and encrypted emergency reader require JavaScript. The writer
requires HTTPS and Web NFC support, available in Chrome on
Android, not desktop Chrome, Firefox or iPhone Safari. If unsupported, use an
NFC-writing app (for example NFC Tools by Wakdev or NXP TagWriter) and write the
same URL as a single URL/URI record. No app is needed to read the finished tag.
If writing fails, check NFC permissions, antenna alignment and tag writability;
try without a thick/metal phone case. A cancelled or failed write may have begun
changing the tag, so read it back before relying on it.

The CLI provisions site records, not QR artwork. Use the writer's emergency-page
QR downloads or another trusted offline QR tool; sending this URL to an online
generator discloses the page.
Do not use the protected Red Cross emblem or Twiceme's mark. Plain-text secondary
NDEF records, photos and Twiceme integration remain deferred as in the design.

## 7. Editing, lost links and removal

The owner opens their full `/m/<tagtoken>?k=<edittoken>#<key>` link and saves changes.
The public token stays stable, even when medical/contact data changes.
No NFC rewrite or deployment is needed. There is no routine public-token rotation.
Two physical stickers using this same URL share its profile; separate editable
tags need separate invitations.

To replace a lost or leaked editing credential administratively:

```sh
npm run admin -- list --remote
npm run admin -- edit-link TAG_TOKEN --yes --remote
```

Save and privately deliver the new full edit link after checking the recipient.
The CLI can replace only the editing credential. Combine the replacement secret
with the owner's existing decryption key using the fragment format above.
Without a key backup or a complete read link, encrypted information is unrecoverable.
Previous edit links stop authenticating immediately; the public URL is unchanged.
There is no automatic email/account recovery. Public tokens, edit links and invite
links have different purposes: public URLs cannot grant editing access.

Owners can confirm deletion in their management page. Administrators can use:

```sh
npm run admin -- remove TAG_TOKEN --yes --remote
```

Deletion changes D1 immediately; do not redeploy just to apply a data change.
Fresh emergency and writer requests must return 404. With another live tag:

```sh
npm run verify -- --tag LIVE_TAG_TOKEN --removed-tag REMOVED_TAG_TOKEN
```

If no tags remain, check the removed `/r/...` and `/w/...` directly; the regular
verifier requires a live tag. A previously opened phone
may retain the old page for **up to ten minutes** under the configured browser
cache policy; downloaded copies, screenshots and forwarded information cannot
be revoked. If a public link is leaked, assume others may retain it; removal is
the way to stop future service access, not an assurance of confidentiality.

## 8. Ongoing care

Quarterly, physically tap the helmet with both phone types, starting from the lock
screen and unlocking if necessary. Confirm the tag has not been overwritten,
check call links and contact details, check domain renewal and rerun verification.
Review medical information with the rider at least annually and after changes.
Keep encrypted database backups separate from the public site. D1 Free currently
includes seven days of Time Travel; this is not a substitute for an independent
backup. For a private export on POSIX:

```sh
umask 077
mkdir -p data
./node_modules/.bin/wrangler d1 export DB --remote --output data/backup.sql
```

Encrypt and move that export into your backup system. It contains medical
profiles, public tokens, credential hashes and invitation state. Never publish it.
Do not casually restore an old snapshot: it can resurrect deleted profiles,
old editing credentials or unused invitations. Review restored data, reapply
deletions/revocations and discard old invitations before putting it into service.
Worker rollback does not roll back D1; keep code/schema migrations compatible.

## 9. Free-tier limits and availability

Checked against Cloudflare documentation in December 2026:

| Resource                | Workers Free allowance                 |
| ----------------------- | -------------------------------------- |
| Dynamic Worker requests | 100,000/day; 10 ms CPU per invocation  |
| D1 rows read            | 5 million/day                          |
| D1 rows written         | 100,000/day                            |
| D1 storage              | 5 GB/account; 500 MB per free database |
| D1 databases            | 10/account; this service uses one      |
| Native static assets    | Free and unlimited requests            |

This application fits the Free plans for modest usage; no paid add-on is needed.
Domain registration is separate. Each fresh emergency read invokes a Worker
and a primary-key D1 lookup. Invitation/management requests also consume quotas;
indexed writes can count more than one physical row. Assets are served before
Worker routing and do not invoke it. Do not enable a shared cache for medical or
management responses just to reduce quota usage.

Limits are account-wide and subject to change. Exceeding Free limits causes
requests/queries to fail, not unlimited availability. D1 quota failures handled
by the application produce 503; platform limits may produce Cloudflare errors.
Monitor usage without sending real tag URLs to external analytics/uptime tools.
Printed numbers remain essential for dead phones, no coverage and service outages.

## References

- [Workers Static Assets headers](https://developers.cloudflare.com/workers/static-assets/headers/)
- [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/)
- [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/)
- [D1 limits](https://developers.cloudflare.com/d1/platform/limits/)
- [D1 migrations](https://developers.cloudflare.com/d1/reference/migrations/)
- [HTML handling](https://developers.cloudflare.com/workers/static-assets/routing/advanced/html-handling/)
- [Custom Domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)
- [Version URLs and disabling previews](https://developers.cloudflare.com/workers/versions-and-deployments/version-urls/)
- [Chrome Web NFC writing and browser requirements](https://developer.chrome.com/docs/capabilities/nfc)
- [Original design](../nfc-emergency-id-design.md)
