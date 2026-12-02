export const TAG_TOKEN = /^(?:[A-Za-z0-9_-]{12}|[A-Za-z0-9_-]{22})$/;
export const SECRET_TOKEN = /^[A-Za-z0-9_-]{43}$/;
export const BLOOD_TYPES = [
  "Unknown",
  "A+",
  "A-",
  "B+",
  "B-",
  "AB+",
  "AB-",
  "O+",
  "O-",
];
export const PROFILE_FIELDS = [
  "name",
  "birthYear",
  "bloodType",
  "allergies",
  "medications",
  "conditions",
  "contacts",
  "notes",
  "eyeColor",
  "heightCm",
  "weightKg",
  "implants",
  "medicalHistory",
  "insuranceProvider",
  "carePreferences",
];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function text(value, label) {
  assert(
    typeof value === "string" &&
      value.trim().length > 0 &&
      value.length <= 500 &&
      !/[\u0000-\u001f\u007f]/u.test(value),
    `${label} must be nonempty text (maximum 500 characters, no control characters).`,
  );
}

function keys(value, allowed, label) {
  assert(
    value !== null && typeof value === "object" && !Array.isArray(value),
    `${label} must be an object.`,
  );
  assert(
    Object.keys(value).every((key) => allowed.includes(key)),
    `${label} contains unsupported fields. Store only documented emergency information.`,
  );
}

export function validateProfile(profile) {
  keys(profile, PROFILE_FIELDS, "Profile");
  text(profile.name, "Name");
  assert(
    Number.isInteger(profile.birthYear) &&
      profile.birthYear >= 1900 &&
      profile.birthYear <= new Date().getUTCFullYear(),
    "Birth year must be an integer between 1900 and the current year.",
  );
  assert(
    BLOOD_TYPES.includes(profile.bloodType),
    "Invalid blood type; use Unknown if unsure.",
  );
  for (const field of ["allergies", "medications", "conditions"]) {
    assert(
      Array.isArray(profile[field]) && profile[field].length <= 30,
      `${field} must have 0-30 entries; an empty array means None. Use "Unknown" if unsure.`,
    );
    for (const item of profile[field]) text(item, field);
  }
  for (const [field, label] of [
    ["notes", "Additional notes"],
    ["medicalHistory", "Medical history"],
    ["carePreferences", "Care or religious preferences"],
  ]) {
    if (profile[field] !== undefined) {
      assert(
        typeof profile[field] === "string" &&
          profile[field].length <= 10000 &&
          !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(
            profile[field],
          ),
        `${label} must be text (maximum 10000 characters, no unsafe control characters).`,
      );
    }
  }
  for (const [field, label] of [
    ["eyeColor", "Eye color"],
    ["insuranceProvider", "Insurance provider"],
  ]) {
    if (profile[field] !== undefined) text(profile[field], label);
  }
  for (const [field, label, maximum] of [
    ["heightCm", "Height in centimetres", 300],
    ["weightKg", "Weight in kilograms", 1000],
  ]) {
    if (profile[field] !== undefined) {
      assert(
        Number.isFinite(profile[field]) &&
          profile[field] >= 0.1 &&
          profile[field] <= maximum,
        `${label} must be a number between 0.1 and ${maximum}. Leave it empty if unknown.`,
      );
    }
  }
  if (profile.implants !== undefined) {
    assert(
      Array.isArray(profile.implants) && profile.implants.length <= 30,
      "Implants must have 0-30 entries.",
    );
    for (const item of profile.implants) text(item, "Implant");
  }
  assert(
    Array.isArray(profile.contacts) && profile.contacts.length <= 5,
    "Emergency contacts must be an array with zero to five entries.",
  );
  for (const contact of profile.contacts) {
    keys(contact, ["name", "relationship", "phone"], "Contact");
    text(contact.name, "Contact name");
    text(contact.relationship, "Contact relationship");
    assert(
      typeof contact.phone === "string" &&
        /^\+[1-9][0-9 ()-]{5,24}$/.test(contact.phone) &&
        /^\+[1-9][0-9]{6,14}$/.test(contact.phone.replace(/[ ()-]/g, "")),
      "Contact phone must be an international number beginning with + (7-15 digits).",
    );
  }
  return profile;
}

export function randomToken(bytes = 16) {
  return btoa(
    String.fromCharCode(...crypto.getRandomValues(new Uint8Array(bytes))),
  )
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

export async function hashSecret(secret) {
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(secret),
  );
  return Array.from(new Uint8Array(hash), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}
