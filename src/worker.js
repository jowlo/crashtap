import { hashSecret, randomToken } from "../lib/profile.js";
import {
  isEncryptedProfile,
  validateEncryptedProfile,
} from "../lib/encrypted-profile.js";
import {
  emergencyPage,
  encryptedEmergencyPage,
  invitationUnavailablePage,
  landingPage,
  managementPage,
  notFoundPage,
  unavailablePage,
  writerPage,
} from "../lib/render.js";

const CSP =
  "default-src 'none'; style-src 'self'; font-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const MAX_BODY_BYTES = 131072;
const AVAILABLE_INVITE =
  "revoked_at IS NULL AND consumed_at IS NULL AND (expires_at IS NULL OR expires_at > ?) AND (max_profiles IS NULL OR profiles_created < max_profiles)";

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function response(
  body,
  { status = 200, json = false, scripts = false, cache = "no-store" } = {},
) {
  return new Response(json ? JSON.stringify(body) : body, {
    status,
    headers: {
      "Content-Type": json
        ? "application/json; charset=utf-8"
        : "text/html; charset=utf-8",
      "Cache-Control": cache,
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": "noindex, nofollow, noarchive, nosnippet",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Permissions-Policy": "geolocation=(), camera=(), microphone=()",
      "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
      "Content-Security-Policy": `${CSP}${scripts ? "; script-src 'self'; connect-src 'self'" : ""}`,
    },
  });
}

function notFound() {
  return response(notFoundPage(), { status: 404 });
}

function requireOrigin(request) {
  if (request.headers.get("Origin") !== new URL(request.url).origin) {
    throw new HttpError(403, "Use this site's form to make changes.");
  }
}

async function jsonBody(request) {
  if (
    request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
    "application/json"
  ) {
    throw new HttpError(415, "Content-Type must be application/json.");
  }
  if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) {
    throw new HttpError(413, "Profile is too large.");
  }
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400, "A JSON body is required.");
  const chunks = [];
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > MAX_BODY_BYTES) {
      await reader.cancel();
      throw new HttpError(413, "Profile is too large.");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new HttpError(400, "Body must be valid JSON.");
  }
}

function profileFrom(body, creating = false) {
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    Object.keys(body).some(
      (key) => !["profile", ...(creating ? ["consent"] : [])].includes(key),
    )
  ) {
    throw new HttpError(
      400,
      "Only the documented profile fields are accepted.",
    );
  }
  if (creating && body.consent !== true)
    throw new HttpError(400, "Consent is required before publishing.");
  try {
    return validateEncryptedProfile(body.profile);
  } catch (error) {
    throw new HttpError(400, error.message);
  }
}

async function editorHash(request) {
  const secret = request.headers
    .get("authorization")
    ?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
  if (!secret)
    throw new HttpError(401, "The complete private edit link is required.");
  return hashSecret(secret);
}

async function route(request, env) {
  const { pathname } = new URL(request.url);
  const read = request.method === "GET" || request.method === "HEAD";
  if (pathname === "/") {
    if (!read) throw new HttpError(405, "Method not allowed.");
    return response(landingPage(), { cache: "private, max-age=600" });
  }
  const publicRoute = pathname.match(
    /^\/([rw])\/((?:[A-Za-z0-9_-]{12}|[A-Za-z0-9_-]{22}))(\/data)?$/,
  );
  if (publicRoute) {
    if (!read) throw new HttpError(405, "Method not allowed.");
    const [, action, token, data] = publicRoute;
    if (data && action !== "r") return notFound();
    const tag = await env.DB.prepare(
      "SELECT profile_json FROM tags WHERE token = ?",
    )
      .bind(token)
      .first();
    if (!tag) return notFound();
    const profile = JSON.parse(tag.profile_json);
    const encrypted = isEncryptedProfile(profile);
    if (data) {
      if (!encrypted) return notFound();
      return response(
        { profile: validateEncryptedProfile(profile) },
        { json: true },
      );
    }
    return action === "r"
      ? response(
          encrypted ? encryptedEmergencyPage() : emergencyPage(profile, token),
          {
            cache: encrypted ? "no-store" : "private, max-age=600",
            scripts: encrypted,
          },
        )
      : response(
          writerPage(
            encrypted ? "Encrypted emergency profile" : profile.name,
            encrypted,
          ),
          { scripts: true },
        );
  }

  const inviteRoute = pathname.match(/^\/c\/([A-Za-z0-9_-]{43})$/);
  if (inviteRoute) {
    const tokenHash = await hashSecret(inviteRoute[1]);
    const now = Math.floor(Date.now() / 1000);
    if (read) {
      const invite = await env.DB.prepare(
        `SELECT token_hash FROM invites WHERE token_hash = ? AND ${AVAILABLE_INVITE}`,
      )
        .bind(tokenHash, now)
        .first();
      return invite
        ? response(managementPage("create"), { scripts: true })
        : response(invitationUnavailablePage(), { status: 410 });
    }
    if (request.method !== "POST")
      throw new HttpError(405, "Method not allowed.");
    requireOrigin(request);
    const profile = profileFrom(await jsonBody(request), true);
    const tagToken = randomToken(9);
    const editToken = randomToken(32);
    const editHash = await hashSecret(editToken);
    // Create the profile and count its invitation use in the same transaction.
    const result = await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO tags (token, edit_hash, profile_json, created_at, updated_at)
        SELECT ?, ?, ?, ?, ? FROM invites
        WHERE token_hash = ? AND ${AVAILABLE_INVITE}`,
      ).bind(
        tagToken,
        editHash,
        JSON.stringify(profile),
        now,
        now,
        tokenHash,
        now,
      ),
      env.DB.prepare(
        `UPDATE invites SET profiles_created = profiles_created + 1,
        consumed_at = CASE WHEN profiles_created + 1 >= max_profiles THEN ? ELSE consumed_at END,
        tag_token = CASE WHEN max_profiles = 1 THEN ? ELSE tag_token END
        WHERE token_hash = ? AND ${AVAILABLE_INVITE}
        AND EXISTS (SELECT 1 FROM tags WHERE token = ?)`,
      ).bind(now, tagToken, tokenHash, now, tagToken),
    ]);
    if (result[0].meta.changes !== 1) {
      throw new HttpError(
        410,
        "This invitation has expired, been revoked or reached its profile limit.",
      );
    }
    return response({ tagToken, editToken }, { status: 201, json: true });
  }

  const manageRoute = pathname.match(
    /^\/m\/((?:[A-Za-z0-9_-]{12}|[A-Za-z0-9_-]{22}))(\/data)?$/,
  );
  if (manageRoute) {
    const [, token, data] = manageRoute;
    if (!data) {
      return read
        ? response(managementPage("manage"), { scripts: true })
        : response(
            { error: "Method not allowed." },
            { status: 405, json: true },
          );
    }
    if (!["GET", "PUT", "DELETE"].includes(request.method))
      throw new HttpError(405, "Method not allowed.");
    if (request.method !== "GET") requireOrigin(request);
    const editHash = await editorHash(request);
    if (request.method === "GET") {
      const tag = await env.DB.prepare(
        "SELECT profile_json FROM tags WHERE token = ? AND edit_hash = ?",
      )
        .bind(token, editHash)
        .first();
      if (!tag)
        throw new HttpError(
          401,
          "The private edit link is invalid or the tag was removed.",
        );
      return response(
        { profile: JSON.parse(tag.profile_json) },
        { json: true },
      );
    }
    const statement =
      request.method === "DELETE"
        ? env.DB.prepare(
            "DELETE FROM tags WHERE token = ? AND edit_hash = ?",
          ).bind(token, editHash)
        : env.DB.prepare(
            "UPDATE tags SET profile_json = ?, updated_at = ? WHERE token = ? AND edit_hash = ?",
          ).bind(
            JSON.stringify(profileFrom(await jsonBody(request))),
            Math.floor(Date.now() / 1000),
            token,
            editHash,
          );
    const result = await statement.run();
    if (result.meta.changes !== 1)
      throw new HttpError(
        401,
        "The private edit link is invalid or the tag was removed.",
      );
    return response({ ok: true }, { json: true });
  }
  return notFound();
}

export default {
  async fetch(request, env) {
    let result;
    try {
      result = await route(request, env);
    } catch (error) {
      if (error instanceof HttpError) {
        result = response(
          { error: error.message },
          { status: error.status, json: true },
        );
      } else {
        console.error(
          "Worker request failed; inspect D1 health and reproduce with fictional data.",
          error instanceof Error ? error.name : "UnknownError",
        );
        result = response(unavailablePage(), { status: 503 });
      }
    }
    return request.method === "HEAD" ? new Response(null, result) : result;
  },
};
