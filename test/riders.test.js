import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  changeRiders,
  newRider,
  origin,
  readRiders,
  validateProfile,
  validateRiders,
} from "../lib/riders.js";

export function profile() {
  return {
    name: "Test Rider",
    birthYear: 1985,
    bloodType: "Unknown",
    allergies: ["Unknown"],
    medications: ["None known"],
    conditions: ["Unknown"],
    contacts: [
      { name: "Contact One", relationship: "Friend", phone: "+44 7700 900001" },
      {
        name: "Contact Two",
        relationship: "Sibling",
        phone: "+44 7700 900002",
      },
    ],
  };
}

test("validates profiles and rejects sensitive extra fields and unsafe phone links", () => {
  assert.equal(validateProfile(profile()).name, "Test Rider");
  for (const edit of [
    { birthYear: "1985" },
    { birthYear: new Date().getUTCFullYear() + 1 },
    { bloodType: "probably O+" },
    { allergies: null },
    { medications: Array.from({ length: 31 }, () => "Example") },
    { medications: [""] },
    { conditions: ["line\nbreak"] },
    { homeAddress: "Not allowed" },
    { contacts: null },
    { notes: null },
    { notes: 42 },
    { notes: "x".repeat(10001) },
    { notes: "No\u0000control characters" },
    {
      contacts: [
        { ...profile().contacts[0], phone: "javascript:alert(1)" },
        profile().contacts[1],
      ],
    },
    {
      contacts: [
        { ...profile().contacts[0], phone: "+44 7700 900001;ext=2" },
        profile().contacts[1],
      ],
    },
  ]) {
    assert.throws(() => validateProfile({ ...profile(), ...edit }));
  }
});

test("disabled medical sections use empty lists and optional notes accept bounded multiline Markdown", () => {
  const value = {
    ...profile(),
    allergies: [],
    medications: [],
    conditions: [],
    notes: "# Instructions\r\n\r\n- **Call** a contact.\n\tAdditional detail.",
  };
  assert.deepEqual(validateProfile(value), value);
  assert.doesNotThrow(() => validateRiders([newRider(value)]));
  assert.doesNotThrow(() => validateProfile({ ...value, notes: "" }));
  assert.doesNotThrow(() =>
    validateProfile({ ...value, notes: "x".repeat(10000) }),
  );
});

test("emergency contacts are optional, capped at five, and validate every supplied entry", () => {
  for (const count of [0, 1, 5]) {
    assert.doesNotThrow(() =>
      validateProfile({
        ...profile(),
        contacts: Array.from({ length: count }, () => profile().contacts[0]),
      }),
    );
  }
  assert.throws(
    () =>
      validateProfile({
        ...profile(),
        contacts: Array.from({ length: 6 }, () => profile().contacts[0]),
      }),
    /zero to five/,
  );
  assert.throws(
    () => validateProfile({ ...profile(), contacts: undefined }),
    /zero to five/,
  );
  assert.throws(
    () =>
      validateProfile({
        ...profile(),
        contacts: [
          ...Array.from({ length: 4 }, () => profile().contacts[0]),
          { name: "", relationship: "Friend", phone: "+44 7700 900001" },
        ],
      }),
    /Contact name/,
  );
});

test("optional physical, medical and care details validate without changing legacy profiles", () => {
  const extended = {
    ...profile(),
    eyeColor: "Brown",
    heightCm: 175.5,
    weightKg: 70.25,
    implants: ["Pacemaker"],
    medicalHistory: "## History\n\nPrevious cardiac surgery.",
    insuranceProvider: "Example health fund",
    carePreferences: "Discuss treatment preferences with my emergency contact.",
  };
  assert.deepEqual(validateProfile(extended), extended);
  assert.doesNotThrow(() => validateRiders([newRider(extended)]));
  for (const edit of [
    { heightCm: "175" },
    { heightCm: 0 },
    { heightCm: 301 },
    { weightKg: -1 },
    { weightKg: Infinity },
    { weightKg: 1001 },
    { implants: "Pacemaker" },
    { implants: [""] },
    { implants: Array.from({ length: 31 }, () => "Implant") },
    { eyeColor: null },
    { insuranceProvider: "" },
    { medicalHistory: "x".repeat(10001) },
    { carePreferences: "No\u0000control characters" },
    { passportNumber: "Not allowed" },
    { personalId: "Not allowed" },
    { insurancePolicyNumber: "Not allowed" },
  ]) {
    assert.throws(() => validateProfile({ ...extended, ...edit }));
  }
});

test("rejects malformed or duplicate tokens without echoing private values", () => {
  const rider = newRider(profile());
  for (const token of ["short", "../".repeat(7) + "x", "a".repeat(23)]) {
    assert.throws(() => validateRiders([{ ...rider, token }]), /22 base64url/);
  }
  assert.throws(
    () =>
      validateRiders([rider, { ...newRider(profile()), token: rider.token }]),
    /Duplicate token/,
  );
  assert.throws(
    () =>
      validateRiders([rider, { ...rider, token: newRider(profile()).token }]),
    /Duplicate rider ID/,
  );
});

test("accepts datasets above the former per-rider header-rule limit", () => {
  const riders = Array.from({ length: 120 }, () => newRider(profile()));
  assert.doesNotThrow(() => validateRiders(riders));
});

test("atomic private storage, missing/corrupt data, failed edits, concurrent writer lock", async () => {
  const directory = await mkdtemp(join(tmpdir(), "crashtap-storage-"));
  const file = join(directory, "riders.json");
  try {
    await assert.rejects(readRiders(file), /No rider data/);
    await changeRiders((riders) => riders.push(newRider(profile())), file);
    assert.equal((await readRiders(file)).length, 1);
    assert.equal((await stat(file)).mode & 0o777, 0o600);
    const before = await readFile(file, "utf8");
    await assert.rejects(
      changeRiders((riders) => {
        riders[0].token = "bad";
      }, file),
      /22 base64url/,
    );
    assert.equal(await readFile(file, "utf8"), before);
    await writeFile(`${file}.lock`, "");
    await assert.rejects(
      changeRiders(() => {}, file),
      /locked/,
    );
    await rm(`${file}.lock`);
    await writeFile(file, "{PRIVATE CORRUPT DATA");
    await assert.rejects(
      readRiders(file),
      (error) => error.message === "Rider data is not valid JSON.",
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("base URL must be a bare HTTPS origin", () => {
  assert.equal(origin("https://ice.example.com/"), "https://ice.example.com");
  for (const value of [
    "http://ice.example.com",
    "https://x:y@ice.example.com",
    "https://ice.example.com/r/token",
    "https://ice.example.com/?q=x",
    "https://ice.example.com/#x",
    undefined,
  ]) {
    assert.throws(() => origin(value));
  }
});
