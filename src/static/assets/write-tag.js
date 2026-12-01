const writeButton = document.getElementById("write-tag");
const cancelButton = document.getElementById("cancel-write");
const confirmation = document.getElementById("confirm-write");
const writeControls = document.getElementById("write-controls");
const unsupportedBrowser = document.getElementById("unsupported-browser");
const status = document.getElementById("write-status");
const riderLink = document.getElementById("rider-link");
const tagUrl = document.getElementById("tag-url");
const token = window.location.pathname.match(/^\/w\/([A-Za-z0-9_-]{22})$/)?.[1];
let riderUrl;
let operation;

if (!token) {
  status.textContent =
    "No valid rider link. Open the rider's emergency page and follow its footer link to write a tag.";
} else {
  riderUrl = `${window.location.origin}/r/${token}`;
  tagUrl.textContent = riderUrl;
  riderLink.href = riderUrl;
  riderLink.hidden = false;
  const writerUrl = `${window.location.origin}/w/${token}`;
  document.getElementById("phone-handoff").hidden = false;
  document.getElementById("writer-phone-link").href = writerUrl;
  const qrStatus = document.getElementById("writer-qr-status");
  if (
    /^(?:localhost|.*\.localhost|127\.[\d.]+|\[::1\])$/.test(
      window.location.hostname,
    )
  ) {
    qrStatus.textContent =
      "This is a local-only link. Open this page using your HTTPS tunnel or deployed domain before scanning from another device.";
  }
  try {
    const qr = qrcode(0, "M");
    qr.addData(writerUrl, "Byte");
    qr.make();
    document.getElementById("writer-qr").innerHTML = qr.createSvgTag({
      cellSize: 4,
      margin: 16,
      scalable: true,
    });
  } catch (error) {
    document.getElementById("writer-qr").hidden = true;
    qrStatus.textContent =
      "The QR code could not be generated. Open or copy the writer link below on your phone instead.";
    console.error(
      "NFC writer QR generation failed.",
      error instanceof Error ? error.name : "UnknownError",
    );
  }
  if (!window.isSecureContext) {
    status.textContent =
      "NFC writing requires HTTPS. Open the deployed rider page and follow its footer link.";
  } else if (
    typeof window.NDEFReader !== "function" ||
    typeof window.NDEFReader.prototype?.write !== "function"
  ) {
    unsupportedBrowser.hidden = false;
    status.textContent = "";
    status.hidden = true;
  } else {
    writeControls.hidden = false;
    confirmation.disabled = false;
    status.textContent =
      "Confirm replacement, then tap Write tag and allow NFC access. Hold the tag against the phone until writing finishes.";
  }
}

confirmation.addEventListener("change", () => {
  writeButton.disabled = confirmation.disabled || !confirmation.checked;
});

cancelButton.addEventListener("click", () => {
  operation?.abort("cancelled");
});

writeButton.addEventListener("click", async () => {
  if (operation || writeButton.disabled || !confirmation.checked) return;
  const controller = new AbortController();
  operation = controller;
  writeButton.disabled = true;
  confirmation.disabled = true;
  cancelButton.hidden = false;
  status.textContent =
    "Allow NFC access if prompted, then hold the tag against the back of your phone. Waiting for up to 60 seconds...";
  const timeout = setTimeout(() => controller.abort("timeout"), 60000);
  try {
    const ndef = new window.NDEFReader();
    await ndef.write(
      { records: [{ recordType: "url", data: riderUrl }] },
      { signal: controller.signal, overwrite: true },
    );
    status.textContent =
      "Tag written. Close this writer and tap the tag normally to verify it opens the correct rider page.";
  } catch (error) {
    if (controller.signal.aborted) {
      status.textContent =
        controller.signal.reason === "timeout"
          ? "Timed out waiting for the tag. Keep NFC enabled, hold the tag near the phone's NFC antenna and try again. If writing had started, check the tag before retrying."
          : "Writing cancelled. If writing had started, check the tag before retrying.";
    } else {
      const messages = {
        NotAllowedError:
          "NFC permission was denied. Allow NFC access for this site in Chrome's site settings, then try again.",
        NotSupportedError:
          "NFC writing is unavailable on this phone or tag. Enable NFC and use a writable NDEF-compatible NTAG215 sticker.",
        NotReadableError:
          "Could not access NFC. Enable NFC, close other NFC apps, unlock the phone and try again.",
        NetworkError:
          "The tag could not be written. Hold it still near the NFC antenna and check that it is writable, then try again.",
        AbortError:
          "Writing was interrupted. Check the tag, keep this page open and try again.",
      };
      status.textContent =
        messages[error?.name] ??
        "Writing failed. Check NFC is enabled and the tag is writable, keep this page open and try again.";
    }
  } finally {
    clearTimeout(timeout);
    operation = undefined;
    cancelButton.hidden = true;
    confirmation.disabled = false;
    confirmation.checked = false;
    writeButton.disabled = true;
  }
});
