import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, readFile, open, rename, unlink } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { TAG_TOKEN as TOKEN, validateProfile } from "./profile.js";
export { TAG_TOKEN as TOKEN, validateProfile } from "./profile.js";

export const DATA_FILE = fileURLToPath(
  new URL("../data/riders.json", import.meta.url),
);
const PROFILE_KEYS = [
  "name",
  "birthYear",
  "bloodType",
  "allergies",
  "medications",
  "conditions",
  "contacts",
  "notes",
];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function keys(value, allowed, label) {
  assert(
    value !== null && typeof value === "object" && !Array.isArray(value),
    `${label} must be an object.`,
  );
  assert(
    Object.keys(value).every((key) => allowed.includes(key)),
    `${label} contains unsupported fields. Store only the documented emergency information.`,
  );
}

export function validateRiders(riders) {
  assert(Array.isArray(riders), "Rider data must be an array.");
  const tokens = new Set();
  const ids = new Set();
  for (const [index, rider] of riders.entries()) {
    try {
      keys(rider, ["id", "token", ...PROFILE_KEYS], "Rider");
      assert(
        typeof rider.id === "string" && /^[a-f0-9-]{36}$/.test(rider.id),
        "Invalid rider ID.",
      );
      assert(!ids.has(rider.id), "Duplicate rider ID.");
      assert(
        typeof rider.token === "string" && TOKEN.test(rider.token),
        "Token must be 22 base64url characters.",
      );
      assert(!tokens.has(rider.token), "Duplicate token.");
      const { id, token, ...profile } = rider;
      validateProfile(profile);
      ids.add(id);
      tokens.add(token);
    } catch (error) {
      throw new Error(`Rider ${index + 1}: ${error.message}`);
    }
  }
  return riders;
}

export async function readRiders(
  file = DATA_FILE,
  { allowMissing = false } = {},
) {
  let contents;
  try {
    contents = await readFile(file, "utf8");
  } catch (error) {
    if (error.code === "ENOENT" && allowMissing) return [];
    if (error.code === "ENOENT")
      throw new Error(
        "No rider data found at the requested legacy import path.",
      );
    throw error;
  }
  let riders;
  try {
    riders = JSON.parse(contents);
  } catch {
    throw new Error("Rider data is not valid JSON.");
  }
  return validateRiders(riders);
}

export function newRider(profile) {
  validateProfile(profile);
  return {
    id: randomUUID(),
    token: randomBytes(16).toString("base64url"),
    ...profile,
  };
}

export async function changeRiders(change, file = DATA_FILE) {
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  const lockPath = `${file}.lock`;
  let lock;
  try {
    lock = await open(lockPath, "wx", 0o600);
  } catch (error) {
    if (error.code === "EEXIST")
      throw new Error(
        "Rider data is locked by another command. If it crashed, remove data/riders.json.lock after checking no command is running.",
      );
    throw error;
  }
  const temporary = join(dirname(file), `.riders-${randomUUID()}.tmp`);
  try {
    const riders = await readRiders(file, { allowMissing: true });
    const result = await change(riders);
    validateRiders(riders);
    const output = await open(temporary, "wx", 0o600);
    try {
      await output.writeFile(`${JSON.stringify(riders, null, 2)}\n`);
      await output.sync();
    } finally {
      await output.close();
    }
    await rename(temporary, file);
    return result;
  } finally {
    await unlink(temporary).catch((error) => {
      if (error.code !== "ENOENT") throw error;
    });
    await lock.close();
    await unlink(lockPath);
  }
}

export function origin(value, { local = false } = {}) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(
      "Base URL must be an HTTPS origin, e.g. https://ice.example.com.",
    );
  }
  assert(
    (url.protocol === "https:" ||
      (local &&
        url.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))) &&
      !url.username &&
      !url.password &&
      url.pathname === "/" &&
      !url.search &&
      !url.hash,
    "Base URL must be a bare HTTPS origin (HTTP loopback is allowed only for local use).",
  );
  return url.origin;
}
