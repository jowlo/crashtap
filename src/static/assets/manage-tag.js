const form = document.getElementById("profile-form");
const fields = document.getElementById("profile-fields");
const status = document.getElementById("form-status");
const contactContainer = document.getElementById("contacts");
const addContactButton = document.getElementById("add-contact");
const contacts = [];
const medicalFields = ["allergies", "medications", "conditions"];
const physicalFields = ["eyeColor", "heightCm", "weightKg"];
const detailFields = [
  "implants",
  "medicalHistory",
  "insuranceProvider",
  "carePreferences",
];
const optionalFields = [...medicalFields, ...detailFields, "notes"];
let nextContactId = 0;
const creating = form.dataset.mode === "create";
const path = window.location.pathname;
let secret;
let encryptionKey;
let credentialError;
let encrypted = false;
try {
  if (creating) encryptionKey = CrashTapCrypto.generateKey();
  else
    ({ secret, key: encryptionKey } = CrashTapCrypto.editCredentials(
      window.location.hash,
      window.location.search,
    ));
} catch (error) {
  credentialError = error.message;
}
let busy = false;
let loaded = creating;
let deleted = false;
let measurementUnits = "metric";
let measurementCache = {};
input("measurement-units").checked = false;

function measurementInputs(name) {
  return (
    measurementUnits === "metric"
      ? [name]
      : name === "heightCm"
        ? ["heightFeet", "heightInches"]
        : ["weightPounds"]
  ).map(input);
}

function readMeasurements() {
  return Object.fromEntries(
    ["heightCm", "weightKg"].flatMap((name) => {
      const values = measurementInputs(name).map((control) => control.value);
      if (values.every((value) => value === "")) return [];
      const cached = measurementCache[name];
      // Rounded display values must not overwrite an unchanged measurement.
      if (cached && values.join(":") === cached.draft)
        return [[name, cached.value]];
      const value =
        measurementUnits === "metric"
          ? Number(values[0])
          : name === "heightCm"
            ? (Number(values[0]) * 12 + Number(values[1])) *
              CrashTapUnits.CM_PER_INCH
            : Number(values[0]) * CrashTapUnits.KG_PER_POUND;
      return [[name, value]];
    }),
  );
}

function showMeasurements(measurements) {
  const { heightCm, weightKg } = measurements;
  if (measurementUnits === "metric") {
    input("heightCm").value =
      heightCm === undefined ? "" : String(CrashTapUnits.rounded(heightCm));
    input("weightKg").value =
      weightKg === undefined ? "" : String(CrashTapUnits.rounded(weightKg));
  } else {
    const height =
      heightCm === undefined
        ? undefined
        : CrashTapUnits.feetAndInches(heightCm);
    input("heightFeet").value = height ? String(height.feet) : "";
    input("heightInches").value = height ? String(height.inches) : "";
    input("weightPounds").value =
      weightKg === undefined
        ? ""
        : String(CrashTapUnits.rounded(weightKg / CrashTapUnits.KG_PER_POUND));
  }
  measurementCache = Object.fromEntries(
    Object.entries(measurements).map(([name, value]) => [
      name,
      {
        value,
        draft: measurementInputs(name)
          .map((control) => control.value)
          .join(":"),
      },
    ]),
  );
}

input("measurement-units").addEventListener("change", () => {
  if (busy || !loaded || deleted || fields.disabled) return;
  const invalid = ["heightCm", "weightKg"]
    .flatMap(measurementInputs)
    .find((control) => !control.checkValidity());
  if (invalid) {
    input("measurement-units").checked = measurementUnits === "imperial";
    invalid.reportValidity();
    return;
  }
  const measurements = readMeasurements();
  measurementUnits = input("measurement-units").checked ? "imperial" : "metric";
  showMeasurements(measurements);
  controls();
});

function message(text) {
  status.textContent = text;
}

function controls() {
  fields.disabled = busy || !loaded || deleted;
  addContactButton.disabled = fields.disabled || contacts.length >= 5;
  input("download-key").disabled =
    busy || creating || !loaded || deleted || !encryptionKey;
  for (const contact of contacts)
    contact.removeButton.disabled = fields.disabled;
  for (const name of optionalFields) {
    const enabled = input(`${name}-enabled`);
    enabled.disabled = fields.disabled;
    input(name).disabled = fields.disabled;
    input(name).readOnly = !enabled.checked;
    input(name).tabIndex = enabled.checked ? 0 : -1;
    input(name).required = enabled.checked && !detailFields.includes(name);
  }
  const physicalEnabled = input("physical-traits-enabled");
  physicalEnabled.disabled = fields.disabled;
  input("physical-traits").hidden = !physicalEnabled.checked;
  for (const name of physicalFields) {
    input(name).disabled = fields.disabled || !physicalEnabled.checked;
    input(name).required = false;
  }
  input("measurement-units").disabled =
    fields.disabled || !physicalEnabled.checked;
  for (const units of ["metric", "imperial"]) {
    input(`${units}-measurements`).hidden = units !== measurementUnits;
    const names =
      units === "metric"
        ? ["heightCm", "weightKg"]
        : ["heightFeet", "heightInches", "weightPounds"];
    for (const name of names)
      input(name).disabled =
        fields.disabled ||
        !physicalEnabled.checked ||
        units !== measurementUnits;
  }
  if (!creating) {
    document.getElementById("confirm-delete").disabled =
      busy || !loaded || deleted;
    document.getElementById("delete-tag").disabled =
      busy ||
      !loaded ||
      deleted ||
      !document.getElementById("confirm-delete").checked;
  }
}

function addContact(values = { name: "", relationship: "", phone: "" }) {
  const group = document.createElement("fieldset");
  group.className = "contact-fields";
  const legend = document.createElement("legend");
  group.append(legend);
  const inputs = {};
  const id = ++nextContactId;
  for (const [name, labelText] of [
    ["name", "Name"],
    ["relationship", "Relationship"],
    ["phone", "International phone number"],
  ]) {
    const label = document.createElement("label");
    const control = document.createElement("input");
    control.id = `contact-${id}-${name}`;
    control.name = control.id;
    control.type = name === "phone" ? "tel" : "text";
    control.required = true;
    control.maxLength = name === "phone" ? 26 : 500;
    control.value = values[name];
    if (name === "phone") control.placeholder = "+1 202 555 0100";
    label.htmlFor = control.id;
    label.textContent = labelText;
    inputs[name] = control;
    group.append(label, control);
  }
  const removeButton = document.createElement("button");
  removeButton.type = "button";
  removeButton.className = "secondary";
  removeButton.textContent = "Remove this contact";
  group.append(removeButton);
  const contact = { group, legend, removeButton, inputs };
  contacts.push(contact);
  contactContainer.append(group);
  removeButton.addEventListener("click", () => {
    if (busy || !loaded || deleted) return;
    const index = contacts.indexOf(contact);
    if (index === -1) return;
    contacts.splice(index, 1);
    group.remove();
    renumberContacts();
    controls();
    message(
      creating
        ? "Contact removed. It will not be included when you create your tag."
        : "Contact removed from the form. Save changes to update your public profile.",
    );
    addContactButton.focus();
  });
  renumberContacts();
  controls();
  return contact;
}

function renumberContacts() {
  contacts.forEach((contact, index) => {
    contact.legend.textContent = `Emergency contact ${index + 1}`;
    contact.removeButton.setAttribute(
      "aria-label",
      `Remove this contact: emergency contact ${index + 1}`,
    );
  });
}

addContactButton.addEventListener("click", () => {
  if (busy || !loaded || deleted || contacts.length >= 5) return;
  const contact = addContact();
  message(
    `${contacts.length} of 5 contacts. Complete the new contact or remove it before saving.`,
  );
  contact.inputs.name.focus();
});

async function request(method, body) {
  const headers = {};
  if (!creating) headers.Authorization = `Bearer ${secret}`;
  if (body) headers["Content-Type"] = "application/json";
  let response;
  try {
    response = await fetch(creating ? path : `${path}/data`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      credentials: "omit",
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw new Error(
      creating && method === "POST"
        ? "No signup confirmation was received. The invitation may already have been used. Do not assume a profile or edit link was saved; retry once, then contact the administrator if it is unavailable."
        : "Could not reach the service. Check your connection and try again.",
    );
  }
  if (!response.headers.get("content-type")?.includes("application/json")) {
    throw new Error(
      "The service is temporarily unavailable. Please try again.",
    );
  }
  const result = await response.json();
  if (!response.ok)
    throw new Error(result.error ?? "The request failed. Please try again.");
  return result;
}

function input(name) {
  return document.getElementById(name);
}

let switchPointerField;

function disableEmptyField(name) {
  if (busy || !loaded || deleted || fields.disabled) return;
  const enabled = input(`${name}-enabled`);
  if (enabled.checked && input(name).value.trim() === "") {
    enabled.checked = false;
    controls();
  }
}

for (const name of optionalFields) {
  input(name).addEventListener("click", () => {
    if (busy || !loaded || deleted || fields.disabled) return;
    if (!input(`${name}-enabled`).checked) {
      input(`${name}-enabled`).checked = true;
      controls();
    }
  });
  input(name).addEventListener("blur", () => {
    // Let a switch click finish before changing its checked state.
    if (switchPointerField !== name) disableEmptyField(name);
  });
  input(`${name}-enabled`).addEventListener("pointerdown", () => {
    switchPointerField = name;
  });
  input(`${name}-enabled`).addEventListener("change", () => {
    controls();
    if (input(`${name}-enabled`).checked) input(name).focus();
  });
}

function finishSwitchInteraction() {
  const name = switchPointerField;
  switchPointerField = undefined;
  if (name)
    setTimeout(() => {
      if (document.activeElement !== input(name)) disableEmptyField(name);
    }, 0);
}

window.addEventListener?.("pointerup", finishSwitchInteraction);
window.addEventListener?.("pointercancel", finishSwitchInteraction);
input("physical-traits-enabled").addEventListener("change", () => {
  controls();
  if (input("physical-traits-enabled").checked) input("eyeColor").focus();
});

function lines(name) {
  return input(name)
    .value.split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function readProfile() {
  return {
    name: input("name").value.trim(),
    birthYear: Number(input("birthYear").value),
    bloodType: input("bloodType").value,
    ...Object.fromEntries(
      medicalFields.map((name) => [
        name,
        input(`${name}-enabled`).checked ? lines(name) : [],
      ]),
    ),
    ...(input("notes-enabled").checked
      ? { notes: input("notes").value.trim() }
      : {}),
    ...Object.fromEntries(
      detailFields
        .filter(
          (name) =>
            input(`${name}-enabled`).checked && input(name).value.trim() !== "",
        )
        .map((name) => [
          name,
          name === "implants" ? lines(name) : input(name).value.trim(),
        ]),
    ),
    ...(input("physical-traits-enabled").checked &&
    input("eyeColor").value.trim()
      ? { eyeColor: input("eyeColor").value.trim() }
      : {}),
    ...(input("physical-traits-enabled").checked ? readMeasurements() : {}),
    contacts: contacts.map(({ inputs }) =>
      Object.fromEntries(
        Object.entries(inputs).map(([name, control]) => [
          name,
          control.value.trim(),
        ]),
      ),
    ),
  };
}

function fillProfile(profile) {
  for (const name of ["name", "birthYear", "bloodType"])
    input(name).value = profile[name];
  for (const name of medicalFields) {
    input(name).value = profile[name].join("\n");
    input(`${name}-enabled`).checked = profile[name].length > 0;
  }
  input("notes").value = profile.notes ?? "";
  input("notes-enabled").checked = Boolean(profile.notes?.trim());
  for (const name of [...physicalFields, ...detailFields]) {
    input(name).value =
      name === "implants"
        ? (profile[name] ?? []).join("\n")
        : String(profile[name] ?? "");
  }
  for (const name of detailFields) {
    input(`${name}-enabled`).checked =
      String(profile[name] ?? "").trim() !== "";
  }
  input("physical-traits-enabled").checked = physicalFields.some(
    (name) => String(profile[name] ?? "").trim() !== "",
  );
  for (const contact of profile.contacts) addContact(contact);
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (busy || !loaded || deleted) return;
  if (credentialError) {
    message(`Error: ${credentialError}`);
    return;
  }
  busy = true;
  controls();
  message(creating ? "Creating your tag..." : "Saving changes...");
  try {
    const body = {
      profile: await CrashTapCrypto.encryptProfile(
        readProfile(),
        encryptionKey,
      ),
    };
    if (creating) body.consent = input("consent").checked;
    const result = await request(creating ? "POST" : "PUT", body);
    if (creating) {
      if (
        !CrashTapCrypto.isTagToken(result.tagToken) ||
        !/^[A-Za-z0-9_-]{43}$/.test(result.editToken)
      ) {
        throw new Error(
          "The service returned an invalid edit link. Contact the administrator.",
        );
      }
      window.location.replace(
        CrashTapCrypto.manageLink(
          result.tagToken,
          result.editToken,
          encryptionKey,
        ),
      );
      return;
    }
    const migrated = !encrypted;
    encrypted = true;
    input("migration-warning").hidden = true;
    updateLinks();
    window.history?.replaceState(
      null,
      "",
      CrashTapCrypto.manageLink(path.split("/").at(-1), secret, encryptionKey),
    );
    message(
      migrated
        ? "Profile encrypted. Save the new complete private edit link and rewrite every NFC tag and QR code using the new read link. Old links without the key cannot decrypt it; previously saved plaintext copies may still exist."
        : "Encrypted changes saved. Your complete read link has not changed; there is no need to rewrite your tag.",
    );
  } catch (error) {
    message(`Error: ${error.message}`);
  } finally {
    busy = false;
    controls();
  }
});

function updateLinks() {
  const fragment = encrypted ? `#${encryptionKey}` : "";
  input("edit-link").value =
    `${window.location.origin}${encrypted ? CrashTapCrypto.manageLink(path.split("/").at(-1), secret, encryptionKey) : `${path}#${secret}`}`;
  input("public-link").href = `${path.replace("/m/", "/r/")}${fragment}`;
  input("writer-link").href = `${path.replace("/m/", "/w/")}${fragment}`;
}

async function initialize() {
  status.hidden = false;
  input("download-key").addEventListener("click", () => {
    if (busy || creating || !loaded || deleted || !encryptionKey) return;
    const managementUrl = `${window.location.origin}${CrashTapCrypto.manageLink(path.split("/").at(-1), secret, encryptionKey)}`;
    const url = URL.createObjectURL(
      new Blob(
        [
          `CrashTap decryption key: ${encryptionKey}\nPrivate management URL: ${managementUrl}\nKeep this file private. Anyone with this management URL can read, edit or delete your profile.\nThis key cannot be recovered by the server.\n`,
        ],
        { type: "text/plain" },
      ),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "crashtap-decryption-key.txt";
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  if (creating) {
    form.hidden = false;
    addContact();
    controls();
    message(
      "Complete your medical profile and any contacts you choose to add, then create your tag. You will receive a private edit link to save.",
    );
    return;
  }
  document
    .getElementById("confirm-delete")
    .addEventListener("change", controls);
  document.getElementById("delete-tag").addEventListener("click", async () => {
    if (
      busy ||
      !loaded ||
      deleted ||
      !document.getElementById("confirm-delete").checked
    )
      return;
    busy = true;
    controls();
    message("Deleting tag...");
    try {
      await request("DELETE");
      deleted = true;
      document.getElementById("access-panel").hidden = true;
      form.hidden = true;
      message(
        "Tag deleted. Its public page and writer are no longer available. Previously opened or saved copies may still exist.",
      );
    } catch (error) {
      message(`Error: ${error.message}`);
    } finally {
      busy = false;
      controls();
    }
  });
  if (credentialError || !/^[A-Za-z0-9_-]{43}$/.test(secret ?? "")) {
    controls();
    message(
      credentialError ??
        "The complete private edit link is required, including its # and secret. An administrator can replace an edit credential, but cannot recover a lost decryption key.",
    );
    return;
  }
  updateLinks();
  input("copy-link").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(input("edit-link").value);
      message(
        "Private edit link copied. Save it somewhere secure, such as a password manager.",
      );
    } catch {
      input("edit-link").select();
      message(
        "Clipboard access failed. Copy the selected complete edit link manually and save it securely.",
      );
    }
  });
  input("download-link").addEventListener("click", () => {
    const url = URL.createObjectURL(
      new Blob([`${input("edit-link").value}\n`], { type: "text/plain" }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "crashtap-private-edit-link.txt";
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    message(
      "Edit-link download requested. Check your downloads and keep the file private.",
    );
  });
  document.getElementById("access-panel").hidden = false;
  try {
    const result = await request("GET");
    encrypted = CrashTapCrypto.isEncryptedProfile(result.profile);
    if (encrypted) {
      if (!encryptionKey)
        throw new Error(
          "The decryption key is missing. Use your complete new edit link or a saved key backup.",
        );
      fillProfile(
        await CrashTapCrypto.decryptProfile(result.profile, encryptionKey),
      );
    } else {
      encryptionKey ??= CrashTapCrypto.generateKey();
      input("migration-warning").hidden = false;
      fillProfile(result.profile);
    }
    updateLinks();
    loaded = true;
    form.hidden = false;
    message(
      "Profile loaded. Save your complete private edit link before closing this page.",
    );
  } catch (error) {
    message(`Error: ${error.message} Reload this page to try again.`);
  }
  controls();
}

window.addEventListener?.("hashchange", () => window.location.reload());
initialize();
/* CrashTap original code: SPDX-License-Identifier: GPL-3.0-only; https://www.gnu.org/licenses/gpl-3.0.html */
