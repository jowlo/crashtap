import { gcm } from "@noble/ciphers/aes.js";
import { randomToken, validateProfile, TAG_TOKEN } from "../../lib/profile.js";
import {
  ENCRYPTION_VERSION,
  PBKDF2_ITERATIONS,
  LINK_KEY,
  validateEncryptedProfile,
} from "../../lib/encrypted-profile.js";

const encoder = new TextEncoder();
const aad = encoder.encode("CrashTap encrypted profile v1");

export function isTagToken(token) {
  return typeof token === "string" && TAG_TOKEN.test(token);
}

function encode(bytes) {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

function decode(value) {
  const bytes = Uint8Array.from(
    atob(value.replaceAll("-", "+").replaceAll("_", "/")),
    (character) => character.charCodeAt(0),
  );
  if (encode(bytes) !== value) throw new Error("Invalid encryption encoding.");
  return bytes;
}

export function generateKey() {
  return randomToken(16);
}

export function readKey(fragment) {
  const key = fragment.replace(/^#/, "");
  if (!LINK_KEY.test(key) || decode(key).length !== 16) {
    throw new Error(
      "The complete link is required, including its # and decryption key.",
    );
  }
  return key;
}

export function editCredentials(fragment, search = "") {
  const value = fragment.replace(/^#/, "");
  const secret = new URLSearchParams(search).get("k");
  if (secret !== null) {
    if (!/^[A-Za-z0-9_-]{43}$/.test(secret)) {
      throw new Error("The complete private edit link is required.");
    }
    return { secret, key: readKey(value) };
  }
  if (/^[A-Za-z0-9_-]{43}$/.test(value))
    return { secret: value, key: undefined };
  throw new Error("The complete private edit link is required.");
}

export function manageLink(token, secret, key) {
  if (!isTagToken(token) || !/^[A-Za-z0-9_-]{43}$/.test(secret)) {
    throw new Error("Invalid private edit link.");
  }
  return `/m/${token}?k=${secret}#${readKey(key)}`;
}

async function deriveKey(key, salt) {
  if (!globalThis.crypto?.subtle) {
    throw new Error(
      "Encryption requires HTTPS and a modern browser with Web Crypto support.",
    );
  }
  const material = await crypto.subtle.importKey(
    "raw",
    decode(readKey(key)),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  return new Uint8Array(
    await crypto.subtle.deriveBits(
      {
        name: "PBKDF2",
        hash: "SHA-256",
        iterations: PBKDF2_ITERATIONS,
        salt,
      },
      material,
      256,
    ),
  );
}

export async function encryptProfile(profile, key) {
  validateProfile(profile);
  const plaintext = encoder.encode(JSON.stringify(profile));
  if (plaintext.length > 65536)
    throw new Error("Profile is too large (maximum 65,536 UTF-8 bytes).");
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const derived = await deriveKey(key, salt);
  try {
    return {
      version: ENCRYPTION_VERSION,
      salt: encode(salt),
      iv: encode(iv),
      ciphertext: encode(gcm(derived, iv, aad).encrypt(plaintext)),
    };
  } finally {
    derived.fill(0);
    plaintext.fill(0);
  }
}

export async function decryptProfile(envelope, key) {
  validateEncryptedProfile(envelope);
  const derived = await deriveKey(key, decode(envelope.salt));
  let plaintext;
  try {
    plaintext = gcm(derived, decode(envelope.iv), aad).decrypt(
      decode(envelope.ciphertext),
    );
    return validateProfile(
      JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(plaintext)),
    );
  } catch {
    throw new Error(
      "This profile could not be decrypted. Check the complete link; the key may be wrong or the encrypted data damaged.",
    );
  } finally {
    derived.fill(0);
    plaintext?.fill(0);
  }
}

export { isEncryptedProfile } from "../../lib/encrypted-profile.js";
