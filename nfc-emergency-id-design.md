# CrashTap — Current Design

**Status:** implemented as Cloudflare Workers + D1, with invite-only creation and
per-tag capability-link editing. This section supersedes the archived static-site
design below. Deployment instructions are in `docs/cloudflare-setup.md`.

## Architecture and URLs

One NTAG215 carries one NDEF URI record:
`https://<domain>/r/<tagtoken>#<secret>`. New public identifiers are 72 random bits
encoded as 12 base64url characters; legacy 22-character identifiers remain supported.
The decryption secret is 128 random bits encoded as 22 base64url characters.
These remain stable for routine edits over the lifetime of the tag record.
Medical/contact changes do not rotate them or require rewriting the tag.

| Route | Access and function |
| --- | --- |
| `/` | Public, script-free project explanation, supported tags and FAQ; no profiles or signup directory |
| `/c/<invitetoken>` | Single-use expiring invitation or revocable durable signup link |
| `/r/<tagtoken>#<secret>` | Browser-decrypted emergency information; JavaScript required |
| `/r/<tagtoken>/data` | Ciphertext only, without the decryption secret |
| `/w/<tagtoken>#<secret>` | Web NFC writer and QR tools preserving the decryption secret |
| `/m/<tagtoken>?k=<edittoken>#<secret>` | Manage only that tag, without an account |
| `/m/<tagtoken>/data` | Authenticated GET/PUT/DELETE for the profile |

Each tag has independent data and an independent management credential. Multiple
stickers with the same public URL are copies of one tag, not independently
editable profiles. There is no rider-wide mutable profile, SSO or shared login.

Invitations and edit credentials contain 256 random bits. Only SHA-256 hashes
are stored in D1. Invitation GET/HEAD never consumes a link. A transactional
`DB.batch()` conditionally inserts the profile on valid, consented submission.
Ordinary invitations expire after seven days by default and are consumed
atomically: concurrent submissions have exactly one winner. Consumed invitations
stay consumed even after their tag is deleted. Optional durable invitations are
reusable without expiry until revoked; each submission creates an independent
profile and editing credential. Revocation is checked at submission and blocks
new signups without affecting existing profiles. Administrators list and revoke
invitations using their non-secret hash IDs; raw signup links cannot be recovered.

The decryption secret stays in the fragment and is not sent with HTTP requests.
The editing credential is the management link's `k` query parameter; it reaches
the server on navigation and can appear in proxy logs, so invocation logging
remains disabled. The management script sends that credential as `Authorization: Bearer`
over HTTPS to that tag's API. Mutation requests require the matching Origin;
no cross-origin access is enabled. Responses and capability pages are `no-store`.
There are no cookies, sessions, local-storage credentials or third-party requests.
Owners must save the full management URL. Administrators can replace a lost or
leaked edit credential without changing the public URL; there is no automatic
recovery or routine token rotation. Lost decryption secrets cannot be recovered
by the administrator; replacing an editing credential does not recover data.

## Storage, rendering and operations

`migrations/0001_tags.sql` defines `tags` (public token, edit hash, structured
profile JSON, timestamps) and `invites` (token hash, expiry and consumption).
`migrations/0002_durable_invites.sql` preserves existing rows while allowing
nullable expiry and adding reusability and revocation state.
`migrations/0003_short_tag_tokens.sql` preserves records while allowing shorter
public identifiers. New profile API writes require versioned ciphertext, not
plaintext. AES-256-GCM from `@noble/ciphers` encrypts all profile details on-device;
native Web Crypto PBKDF2-SHA-256 derives the AES key from the 128-bit random secret
using 600,000 iterations. Every save has a fresh 16-byte salt and 12-byte IV.
The stored envelope contains only its version, salt, IV and authenticated ciphertext.
Legacy records require explicit browser migration and new NFC/QR links.
No complete medical HTML is persisted. D1 lookups use primary keys.
`src/worker.js` routes requests; `lib/profile.js` validates fields;
`lib/render.js` supplies generic shells and shared safe semantic rendering;
the browser decrypts and renders encrypted profiles. `bin/admin.js` issues invites,
imports old records, lists metadata, recovers credentials and removes tags.
Commands default to local storage; `--remote` is explicitly required for live D1.

`scripts/build.js` replaces `dist/` with public assets only, preventing stale
static profiles from bypassing D1. Old Nunjucks files are unused. Legacy
`data/riders.json` must be explicitly imported before switching an existing site;
import preserves its public tokens and leaves the source untouched. Local D1
and deployed D1 are separate; repeat the import for each intended environment.
After import the database, not that JSON file, is authoritative.

The interface uses a restrained palette with a red icon and wordmark, automatic system dark mode,
self-hosted Atkinson Hyperlegible regular/bold with system-font fallbacks and a
small top-left Star of Life + NFC SVG. Setup pages show the CrashTap name beside
it; emergency pages use a smaller icon and the emergency medical information label.
The icon and icon with outlined text are downloadable for vinyl cutting; path geometry and
transparent compound cutouts are preserved.

The Worker sets CSP, no-referrer, noindex, nosniff, anti-framing, restricted
permissions and HSTS itself, including on errors. Static `_headers` cannot
protect Worker-generated responses. Encrypted emergency pages allow only
same-origin scripts and API requests and use `no-store`, as do ciphertext APIs,
creation, management and writer pages. Legacy plaintext HTML can remain cached
for ten minutes. Unknown public tokens/routes have identical generic 404 bodies.
The management shell itself reveals no tag data. Database failure returns an
explicit 503, not a misleading 404.

The privacy goal is end-to-end encryption, with no location tracking or analytics.
A no-JavaScript page explains why local decryption requires scripts and how to
enable them or reopen the complete link in a compatible browser. Encryption
cannot retroactively erase plaintext backups and does not protect against
compromised devices or malicious JavaScript delivered by the hosting operator.

The Workers/D1 Free plans suffice within their published quotas. Unlike the old
static model, reading an emergency page now invokes a Worker and D1, so quota
exhaustion can make it unavailable. Native static assets do not invoke the Worker.
No R2 subscription, KV, paid authentication service or per-rider header rules are
required.

## Public data and physical safety

Anyone with the public URL can read/share/copy the emergency profile. Random
tokens prevent enumeration, not disclosure by a tag finder. Publish only consented
name, birth year, self-reported blood type, allergies, medications, conditions,
optional Markdown notes and zero to five international telephone contacts. Every supplied contact must have
a name, relationship and valid phone number. An empty list omits the contacts
card. Medical lists and notes have default-off form switches. Disabled medical
lists are empty arrays and display None, so the form warns to use that only when
accurate; enable the field and enter Unknown when unsure. Existing entries remain
enabled in the editor. Disabled or empty notes are omitted entirely. Notes support
bounded Markdown with raw HTML escaped, no loaded images and only HTTP(S), mailto
and tel links, rendered on the server without browser JavaScript.

No addresses, full birth dates, insurance identifiers, location or itinerary.
Blood type requires medical confirmation. The service neither calls for help
nor tracks location. It has no guaranteed offline mode.

Use the final recognisable HTTPS domain, domain auto-renew/2FA, printed contact
numbers and an optional offline-generated QR. Tags stay rewritable, so check the
mounted tag periodically with Android and iPhone. Browser NFC writing uses Chrome
on Android with the phone unlocked, a user gesture and explicit overwrite consent;
it has cancellation and a 60-second timeout. No lock/password operation is offered.
The writer also generates a QR code locally using self-hosted JavaScript to open
the same `/w/<tagtoken>` URL on a phone. It encodes no editing credential and
contacts no external QR service; NFC still receives only `/r/<tagtoken>`.

Deleting a profile disables fresh emergency/writer requests immediately; browser
caches may retain an earlier page for ten minutes. Screenshots, saved copies and
forwarded public links cannot be recalled. Do not silently restore deleted tags
or revoked credentials from backups. A new profile, if needed, uses a new
invitation and URL rather than routine token rotation.

<details>
<summary>Archived original static-site design (superseded; not setup instructions)</summary>

**Historical status:** the following records the original Eleventy approach.
Its build-time storage, URL rotation and old writer paths no longer apply.

---

## 1. Problem and threat model

A cyclist is unconscious and cannot speak. A stranger or responder finds them and taps a sticker on the helmet.

**Success condition:** a stranger, holding a stranger's phone, with no app installed, sees the medical information within one tap and no more than one prompt.

**Threat model, stated explicitly:** the tag contents are **public by design**. Physical possession of the tag *is* the credential. Anyone who taps it gets the page — including a thief who finds a dropped helmet. The tag UID is static and clonable, so it is an identifier, not an authentication token.

Therefore the page contains:

- Name, birth **year** (not full DOB)
- Blood type
- Allergies, medications, conditions
- Two `tel:` emergency contacts

And **never**:

- Home address
- NHS / insurance number
- Full date of birth
- Itinerary or location data

This framing is what makes the hosting question a matter of tidiness rather than confidentiality, and it is why the answer below does not depend on a fragile secret staying secret.

**Non-goals:** this does not call anyone, has no GPS, and does not replace a PLB or inReach.

---

## 2. Architecture

**Cloud-URL model**, not on-tag data. One NDEF URI record points at a static HTML page.

```
https://<domain>/r/<token>
```

- `<token>` = 22 base64url characters = **128 bits** from a CSPRNG
- Compresses to **~26 bytes** in NDEF (`https://` is a single prefix byte)
- NTAG215 user memory is 504 bytes — **no byte pressure at all**, so URL length is not optimised for

Rejected alternative: on-tag data (vCard/text). Works offline but is capped by tag capacity and needs a reader that renders it. Kept as an optional fallback, see §9.

Rejected alternative: Twiceme, see §11.

---

## 3. Tag hardware

| Item | Decision |
|---|---|
| Chip | **NTAG215** (504 B), ISO/IEC 14443-A, NFC Forum Type 2 |
| Why not NTAG213 | 144 B is enough for the URL, but 215 leaves room for an on-tag fallback later |
| Writability | **Leave rewritable** for browser writing and token rotation |
| Metal mounting | Ferrite-backed / on-metal variant if it goes on a frame, bars, or a multi-tool |

**Never set lock bits or make tags permanently read-only.** Those operations are irreversible and prevent rotation (§10).
Anyone with physical access can overwrite the tag's link; this is an accepted
trade-off for straightforward browser writing. Check the actual tag regularly
and keep printed emergency numbers as a fallback.

---

## 4. Content and page

Plain semantic HTML. **No JavaScript on emergency pages** — this is a hard requirement, not a preference: JS can be disabled, blocked, or fail, and a script cannot hide data that has already been sent.

- One page per token, generated at build time
- Inline or single same-origin stylesheet, **zero third-party resources** — no web fonts, no analytics, no external images. A third-party script can always read its own page's URL.
- Large type, high contrast, readable at arm's length in bad light
- `tel:` links for contacts (needs no JS)
- `noindex, nofollow, noarchive, nosnippet` in both HTTP header and `<meta>` (belt and braces, because platform-generated 404s don't always inherit `_headers`)
- A footer link opens the rider-specific `/r/<token>/write` page. Only this
  separate writing page uses a same-origin JavaScript file and Web NFC.
  Emergency information remains readable with JavaScript disabled.

### Browser tag writer

Open the deployed rider page in Chrome on an NFC-enabled Android phone and
follow the footer link. Enable NFC, unlock the phone, confirm replacement,
tap **Write tag**, grant NFC permission and hold the sticker against the phone.
The writer stores one NDEF URI record pointing to `/r/<token>`, never the writer
URL itself. It reports success/failure, supports cancellation and times out after
60 seconds. Close the writer and tap the tag normally to verify the result.

Browser writing requires HTTPS and a supported browser; desktop Chrome, Firefox
and iPhone Safari do not support this workflow. An NFC-writing app is an optional
fallback, not required for Chrome on Android. Reading needs no special app,
although Android commonly requires unlocking the phone before scanning.
No locking operation is offered.

---

## 5. Static site generator

**Eleventy (11ty).** Chosen because it does one page per item from a JSON data file via `pagination`, with no client-side runtime on emergency pages and no framework overhead.

```
wrangler.jsonc
package.json
.eleventy.js
data/riders.json           # private local data, ignored by Git
src/
  _data/riders.js          # build-time validation
  _includes/base.njk
  r/rider.njk              # one page per token
  r/write.njk              # one browser writer per token
  headers.njk              # generates _headers with a shared writer-path rule
  static/
    404.html
    robots.txt
    assets/style.css
    assets/write-tag.js    # used only on writer pages
    assets/emergency-nfc.svg # one-colour vinyl-cut Star of Life + NFC waves
```

Permalink shape: `permalink: "/r/{{ r.token }}.html"`
Writer permalink: `permalink: "/r/{{ r.token }}/write.html"`
Both resolve without the `.html` suffix, with no redirect for the clean URL.

---

## 6. Hosting: Cloudflare Workers with static assets

**Not GitHub Pages.** Pages has **no mechanism for custom response headers** — `_headers` is inert there. That eliminates `Content-Security-Policy: frame-ancestors`, `Referrer-Policy`, `X-Robots-Tag` and HSTS, which are four of the things this design depends on. Also: publishing from a private repo needs **Pro**, and private *visibility* needs **Enterprise Cloud** — both irrelevant anyway since a responder won't log in.

**Not Cloudflare Pages either.** Cloudflare now steers new static projects to Workers, and Workers makes 404 behaviour explicit where Pages guesses.

**The trap this avoids:** if a Pages site has no top-level `404.html`, Pages assumes an SPA and serves the **root `index.html` with status 200** for every unmatched path. On a site whose entire gate is "unknown path must 404", that single misconfiguration silently disables the gate. Workers has no such default.

```jsonc
{
  "name": "ice",
  "compatibility_date": "2026-11-30",
  "assets": {
    "directory": "./dist",
    "html_handling": "drop-trailing-slash",
    "not_found_handling": "404-page"
  }
}
```

- `drop-trailing-slash` → clean **200 at `/r/<token>`, no redirect**, from a flat `r/<token>.html`. One URL per tag.
- `not_found_handling: "404-page"` → generic 404. `"none"` returns a bare 404 with no body and is the more paranoid option.

---

## 7. The gate

There is **no server-side logic**. This is the key simplification versus the earlier Worker+KV design: the gate is simply *"does a file with this exact 128-bit name exist?"*

- Guessing: 2^128, not a concern
- Unknown path → 404 with an identical, content-free body
- **No `index.html` at the root** → the site has no discoverable entry point, nothing to link to, crawl, or list
- **No sitemap** (Eleventy emits none by default — do not add a plugin)
- `robots.txt` with `Disallow: /`

No PIN, no password prompt, no login. Friction kills the entire point.

---

## 8. Headers

`src/headers.njk` generates the shared `_headers` rules:

```
/*
  Referrer-Policy: no-referrer
  X-Robots-Tag: noindex, nofollow, noarchive, nosnippet
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Permissions-Policy: geolocation=(), camera=(), microphone=()
  Strict-Transport-Security: max-age=31536000; includeSubDomains
  Content-Security-Policy: default-src 'none'; style-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'

/r/*
  ! Cache-Control
  Cache-Control: private, max-age=600
```

**The `! Cache-Control` detach is not optional.** Rules apply in file order; if a header is set twice Cloudflare **joins values with a comma**, giving `max-age=0, must-revalidate, private, max-age=600`, and per RFC 9111 a cache takes the first value — so the platform default would silently win.

The generated file also caches the stylesheet for ten minutes and adds one shared
`/r/*/write` rule: detach CSP and replace it with the shared policy plus
`script-src 'self'`; detach Cache-Control and set `no-store`.
The policy differs by page type, not rider. Emergency pages still block scripts.
Unknown writer URLs receive the writer-path policy but remain script-free generic
404s, with no rider information or writer functionality. There are four rules
regardless of rider count, so there is no application-level rider-count cap.
Cloudflare's normal static-asset limits still apply.

`max-age=600` is a deliberate trade: it lets the same phone re-open the page for ten minutes with no signal. Acceptable because the payload is public by design.

---

## 9. Optional on-tag fallback

NTAG215 has room. A second NDEF record with a short plain-text ICE record would render something with **no network at all** — useful when handing a phone to a stranger in a dead spot.

Constraints if implemented:
- **Write the URI record first** — iOS processes only the first record
- Verify both iOS and Android render the text record usefully
- Adds write complexity for a marginal case

**Decision: deferred.** Revisit only if real-world testing shows the page fails to load in plausible conditions.

---

## 10. Operational procedures

### Token generation
```sh
node -e "console.log(require('crypto').randomBytes(16).toString('base64url'))"
```

### Build-time validation — highest-value 15 lines in the project
Makes a weak token a **build failure** rather than a live vulnerability:

```js
// src/_data/riders.js
const TOKEN = /^[A-Za-z0-9_-]{22}$/;
// throws on: bad format, duplicate token
```

### Rotation (document now, not during an incident)
1. Privately note the old URL, then run `npm run users -- rotate RIDER_ID --yes`
   (or `update RIDER_ID` when changing the profile). This replaces the old token.
2. Deploy with `npm run deploy`.
3. Open the new rider page and follow its footer to `/r/<new-token>/write`.
4. Rewrite the tag in Chrome on Android, update any printed QR and test the tag.
5. **Confirm the old emergency URL and old writer URL both 404.**

There is a brief cutover between deployment and rewriting during which the old
tag no longer opens a live page. Keep the rider and helmet available and use
printed emergency numbers as a fallback.

Rotation is required after: a lost helmet, a change of emergency contact, or a leaked URL. Because the token is the credential, this is the only real revocation mechanism.

### Deploy verification — run after every deploy
```sh
base=https://domain.tld
# 1. real token: expect 200, no Location header, headers present
curl -sI "$base/r/$REAL" | grep -iE '^(HTTP|location|referrer-policy|x-robots-tag|content-security-policy)'
# 2. everything else must be 404, not 200
for p in "/r/AAAAAAAAAAAAAAAAAAAAAA" "/r/" "/" "/index.html" "/sitemap.xml"; do
  printf '%-30s -> ' "$p"; curl -s -o /dev/null -w '%{http_code}\n' "$base$p"
done
# 3. 404 body byte-identical for two different wrong tokens
curl -s "$base/r/AAAAAAAAAAAAAAAAAAAAAA" | shasum
curl -s "$base/r/BBBBBBBBBBBBBBBBBBBBBB" | shasum
```

Check 1 is the one people skip: `_headers` rules are documented as applying to **static asset responses**, and a platform-generated 404 is not a static asset. There is a known class of bug where `/*` headers are absent on 404s. Hence the `<meta>` duplication in §4.

### Quarterly
Calendar reminder: real tap, both phones, **starting from the lock screen**,
on the actual helmet. Unlock if the phone requires it, and confirm the tag has
not been overwritten.

---

## 11. Twiceme — evaluated and rejected for our own tags

**Cannot write to our own NTAGs.** Two independent blocks:

1. **Provisioning is per-equipment.** The setup flow requires *selecting a product from their catalogue* to activate. A blank sticker has no equipment record to bind.
2. **Read requires their app.** Their instructions are to open the app and press the Scan button. The payload is in their format, not a URL a stock phone opens.

Point 2 is decisive: our entire architecture exists so a **stranger with a stranger's phone** can read it. A paramedic may have the app; a passer-by on a Welsh B-road will not.

**But:** Twiceme sells an adhesive **Twiceme Tag** for helmets without built-in Twiceme (announced 11 Sept 2026, US distributor Parts Unlimited, price unconfirmed, UK availability unclear). It is worth buying as a **complement on the same helmet**, because the two fail in opposite directions:

| | Twiceme Tag | Our build |
|---|---|---|
| Any phone, no app | ✗ | ✓ |
| Works with no signal | ✓ | ✗ |
| Custom layout | ✗ | ✓ |
| Hosting/enumeration risk | none | ours to solve |
| Vendor survival risk | ✗ | n/a |
| Domain lapse risk | n/a | ✗ |

Two rules if doing this:
- **Do not print the Twiceme symbol on our own tag** — a responder who taps expecting their format and gets a web page learns to distrust the symbol, and it's their trademark.
- **Do not expect Twiceme to read our NDEF URI record** — it won't.

---

## 12. Repository and leak surface

| Vector | Mitigation |
|---|---|
| **Public repo** | Private repo — Cloudflare's Git integration supports private repos on the free plan. If public, the token list *is* the site. |
| **Preview deployments** | Disable branch/preview deployments — each one serves the **entire token set**. Or gate with Cloudflare Access (free to 50 users; useless to a rescuer, which is correct). |
| **`workers.dev` URL** | Disable the route. Otherwise the site is served there too, bypassing the custom domain. |
| **Build logs** | Never log rider data or the token list. Logs are visible to anyone with dashboard access. |
| **Git history** | Never commit `dist/`. `.gitignore` it. |

**Option for zero repo exposure:** build locally and `npx wrangler deploy` (direct upload). The JSON then lives only on your machine. Cost: no CI. For a page that changes twice a year, arguably a feature.

---

## 13. Domain

**Undecided — the one open item.**

Selection criteria that actually matter (not length — there is no byte pressure):

1. **Trust at a glance.** A responder seeing `https://x7k2.icu/r/…` hesitates. Hesitation is the failure mode.
2. **Resolvability on locked-down networks.** Hospital and corporate WiFi filter DNS by TLD. This is the underrated risk: if their phone is on such a network the page doesn't load, and you never find out.

| Avoid | Why |
|---|---|
| `.tk .ml .ga .cf .gq` | Freenom collapsed; registrations pulled wholesale |
| `.zip`, `.mov` | Confused with file extensions; aggressively filtered |
| `.xyz .top .click .link .icu .cam .loan .work` | Spam-associated; widely DNS-blocked |
| `.health`, `.med`, `.doctor` | Restricted — require verified health-entity credentials |
| IDN / non-ASCII TLDs | Encoding and trust problems for no benefit |

| Consider | Note |
|---|---|
| **Subdomain of a domain already owned** — `ice.example.tld` | **Preferred.** No new registry dependency, no new renewal to forget, already aged |
| `.co.uk` / `.uk` | Highest trust with UK responders. `.co.uk` has far better availability |
| `.me` | Best value for shortness; stable registry |
| `.dev` / `.app` | HSTS-preloaded, so HTTPS is *enforced* — a real plus |

**Registration hygiene:** 10 years up front, registrar lock, auto-renew, 2FA, registrant email that will still exist in a decade. Check **renewal** price, not first-year. **Domain lapse is by a wide margin the most likely way this page dies** — more likely than any security concern in this document.

---

## 14. Physical labelling

The technology only works if someone thinks to look.

- **Star of Life** symbol (blue six-pointed star, Rod of Asclepius; public domain, US NHTSA work) + NFC wave icon + "tap phone here"
- Provided artwork: `graphics/icon.svg` and `graphics/icon-text-path.svg`, also downloadable from
  the tag writer. One colour, transparent 30 x 30 mm and 40 x 10 mm canvases,
  filled paths and real compound cutouts, with no font dependencies or strokes. Suitable for vinyl cutting;
  preserve compound paths and use transfer tape. Test-cut before reducing its
  size, and add the "tap phone here" instruction and printed numbers separately.
- **QR code of the same URL alongside** — genuinely worth it: not every phone has NFC on, cases interfere, and QR works with any camera
- **Printed `tel:` numbers in plain text** — if the domain, DNS or host breaks, printed text still works. Costs nothing.
- Do **not** use the Red Cross emblem (protected under the Geneva Conventions) and do not use Twiceme's mark

---

## 15. Residual risk after all of the above

| Vector | Residual |
|---|---|
| Guessing a token | None — 2^128 |
| Search engines / crawlers | Very low — noindex, no inbound links, no root page, no sitemap. Cannot prevent archive.org if a URL is ever submitted to it. |
| Referrer leakage | Eliminated — header + meta, zero third-party resources |
| Someone finds the tag | **By design** |
| Someone overwrites the tag | Accepted: tags remain rewritable. Regular physical tap checks and printed numbers are the fallback. |
| Rescuer's phone retains the URL | **By design** |
| Screenshot / forwarded link | Unavoidable. Mitigation is rotation. |
| Domain lapse / vendor death | **The real risk.** Mitigated by printed fallback. |

---

## 16. Open decisions

1. **Domain / TLD** — not chosen. See §13.
2. **On-tag text fallback** — deferred, see §9.
3. **Hosting account** — whether the zone is already in Cloudflare.
4. **Buy a Twiceme Tag as complement** — yes/no, pending UK availability and price.
5. **Rotation cadence** — annual review, or only on trigger events (§10)?
6. **Photo on the page** — helps identification, but is the most sensitive item. Currently excluded.

</details>
