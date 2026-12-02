import assert from "node:assert/strict";
import test from "node:test";
import { gcm } from "@noble/ciphers/aes.js";
import {
  generateKey,
  readKey,
  editCredentials,
  manageLink,
  encryptProfile,
  decryptProfile,
} from "../src/browser/crypto.js";
import {
  PBKDF2_ITERATIONS,
  validateEncryptedProfile,
} from "../lib/encrypted-profile.js";

const profile = {
  name: "Fictional encryption test",
  birthYear: 1990,
  bloodType: "Unknown",
  allergies: [],
  medications: [],
  conditions: [],
  contacts: [],
  notes: "Unicode works: café.",
};
const key = generateKey();

test("22-character random link secrets and private fragments round-trip without weakening edit credentials", () => {
  assert.match(key, /^[A-Za-z0-9_-]{22}$/);
  assert.equal(readKey(`#${key}`), key);
  const secret = "s".repeat(43);
  const link = new URL(
    manageLink("A".repeat(12), secret, key),
    "https://ice.example",
  );
  assert.deepEqual(editCredentials(link.hash, link.search), {
    secret,
    key,
  });
  assert.deepEqual(editCredentials(`#${secret}`), { secret, key: undefined });
  assert.throws(() => readKey("short"), /complete link/);
  assert.throws(() => readKey("A".repeat(21) + "B"), /encoding/);
  assert.throws(() => editCredentials("", `?k=${secret}`), /decryption key/);
});

test("browser encryption interoperates with native AES-GCM and PBKDF2 and never stores the secret", async () => {
  const encrypted = await encryptProfile(profile, key);
  assert.deepEqual(await decryptProfile(encrypted, key), profile);
  assert.ok(!JSON.stringify(encrypted).includes(profile.name));
  assert.ok(!JSON.stringify(encrypted).includes(key));
  const decode = (text) => Buffer.from(text, "base64url");
  const material = await crypto.subtle.importKey(
    "raw",
    decode(key),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  const aes = await crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      iterations: PBKDF2_ITERATIONS,
      salt: decode(encrypted.salt),
    },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["decrypt"],
  );
  const plaintext = await crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: decode(encrypted.iv),
      additionalData: new TextEncoder().encode("CrashTap encrypted profile v1"),
    },
    aes,
    decode(encrypted.ciphertext),
  );
  assert.deepEqual(JSON.parse(new TextDecoder().decode(plaintext)), profile);
});

test("every save uses fresh randomness; wrong keys and tampered ciphertext fail closed", async () => {
  const first = await encryptProfile(profile, key);
  const second = await encryptProfile(profile, key);
  assert.notEqual(first.salt, second.salt);
  assert.notEqual(first.iv, second.iv);
  assert.notEqual(first.ciphertext, second.ciphertext);
  await assert.rejects(
    decryptProfile(first, generateKey()),
    /could not be decrypted/,
  );
  const ciphertext = Buffer.from(first.ciphertext, "base64url");
  ciphertext[0] ^= 1;
  await assert.rejects(
    decryptProfile(
      { ...first, ciphertext: ciphertext.toString("base64url") },
      key,
    ),
    /could not be decrypted/,
  );
  await assert.rejects(
    decryptProfile({ ...first, salt: generateKey() }, key),
    /could not be decrypted/,
  );
});

test("unsupported formats, oversized ciphertext and invalid decrypted profiles are rejected", async () => {
  const encrypted = await encryptProfile(profile, key);
  for (const invalid of [
    profile,
    { ...encrypted, version: 2 },
    { ...encrypted, extra: "not accepted" },
    { ...encrypted, iv: "short" },
    { ...encrypted, salt: 123 },
    { ...encrypted, ciphertext: "A".repeat(87404) },
  ])
    assert.throws(() => validateEncryptedProfile(invalid), /encrypted profile/);
  await assert.rejects(
    encryptProfile({ ...profile, homeAddress: "No" }, key),
    /unsupported fields/,
  );
  const material = await crypto.subtle.importKey(
    "raw",
    Buffer.from(key, "base64url"),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const derived = new Uint8Array(
    await crypto.subtle.deriveBits(
      {
        name: "PBKDF2",
        hash: "SHA-256",
        iterations: PBKDF2_ITERATIONS,
        salt: Buffer.from(encrypted.salt, "base64url"),
      },
      material,
      256,
    ),
  );
  const invalidCiphertext = gcm(
    derived,
    Buffer.from(encrypted.iv, "base64url"),
    new TextEncoder().encode("CrashTap encrypted profile v1"),
  ).encrypt(new TextEncoder().encode('{"name":"invalid"}'));
  await assert.rejects(
    decryptProfile(
      {
        ...encrypted,
        ciphertext: Buffer.from(invalidCiphertext).toString("base64url"),
      },
      key,
    ),
    /could not be decrypted/,
  );
});
