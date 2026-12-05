const writeButton = document.getElementById("write-tag");
const cancelButton = document.getElementById("cancel-write");
const writeControls = document.getElementById("write-controls");
const unsupportedBrowser = document.getElementById("unsupported-browser");
const status = document.getElementById("write-status");
const riderLink = document.getElementById("rider-link");
const tagUrl = document.getElementById("tag-url");
const token = window.location.pathname.match(
  /^\/w\/((?:[A-Za-z0-9_-]{12}|[A-Za-z0-9_-]{22}))$/,
)?.[1];
let riderUrl;
let operation;
let key = "";
let keyError;
for (const [button, target] of [
  ["jump-nfc-setup", "nfc-setup"],
  ["jump-emergency-qr", "emergency-qr-section"],
]) {
  document.getElementById(button).addEventListener("click", () => {
    const section = document.getElementById(target);
    section.scrollIntoView({ block: "start" });
    section.focus({ preventScroll: true });
  });
}
try {
  if (
    tagUrl.dataset?.encrypted === "true" ||
    /^[A-Za-z0-9_-]{22}$/.test(window.location.hash.slice(1))
  ) {
    key = CrashTapCrypto.readKey(window.location.hash);
  }
} catch (error) {
  keyError = error.message;
}

function makeQr(url) {
  const qr = qrcode(0, "M");
  qr.addData(url, "Byte");
  qr.make();
  return {
    qr,
    svg: qr.createSvgTag({ cellSize: 4, margin: 16, scalable: true }),
  };
}

async function initializeWriter() {
  status.hidden = false;
  if (keyError) {
    status.textContent = keyError;
    return;
  }
  if (!token) {
    status.textContent =
      "No valid rider link. Open the rider's emergency page and follow its footer link to write a tag.";
    return;
  }
  if (tagUrl.dataset?.encrypted === "true") {
    try {
      const response = await fetch(`/r/${token}/data`, {
        cache: "no-store",
        credentials: "omit",
        redirect: "error",
        signal: AbortSignal.timeout(20000),
      });
      if (!response.ok) throw new Error("Encrypted profile is unavailable.");
      const profile = await CrashTapCrypto.decryptProfile(
        (await response.json()).profile,
        key,
      );
      const title = `Write an NFC tag for ${profile.name}`;
      document.title = title;
      document.querySelector("h1").textContent = title;
    } catch (error) {
      status.textContent = `Cannot open this encrypted profile: ${error.message}`;
      return;
    }
  }
  riderUrl = `${window.location.origin}/r/${token}${key ? `#${key}` : ""}`;
  tagUrl.textContent = riderUrl;
  tagUrl.disabled = false;
  riderLink.href = riderUrl;
  riderLink.hidden = false;
  const writerUrl = `${window.location.origin}/w/${token}${key ? `#${key}` : ""}`;
  document.getElementById("writer-phone-link").href = writerUrl;
  const qrStatus = document.getElementById("writer-qr-status");
  const localOnly = /^(?:localhost|.*\.localhost|127\.[\d.]+|\[::1\])$/.test(
    window.location.hostname,
  );
  if (localOnly) {
    qrStatus.textContent =
      "This is a local-only link. Open this page using your HTTPS tunnel or deployed domain before scanning from another device.";
  }
  try {
    document.getElementById("writer-qr").innerHTML = makeQr(writerUrl).svg;
  } catch (error) {
    document.getElementById("writer-qr").hidden = true;
    qrStatus.textContent =
      'The QR code could not be generated. Open or copy the "this page" link above on your phone instead.';
    console.error(
      "NFC writer QR generation failed.",
      error instanceof Error ? error.name : "UnknownError",
    );
  }
  document.getElementById("emergency-qr-section").hidden = false;
  document.getElementById("jump-nfc-setup").disabled = false;
  document.getElementById("jump-emergency-qr").disabled = false;
  const emergencyQr = document.getElementById("emergency-qr");
  const emergencyQrStatus = document.getElementById("emergency-qr-status");
  const pngDownload = document.getElementById("download-emergency-qr-png");
  const svgDownload = document.getElementById("download-emergency-qr-svg");
  if (localOnly) {
    emergencyQrStatus.textContent =
      "This is a local-only link. Open this writer using your final HTTPS domain before downloading or printing a QR code for use on another device.";
  }
  try {
    const { qr, svg } = makeQr(riderUrl);
    emergencyQr.innerHTML = svg;
    svgDownload.href = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    svgDownload.hidden = false;
    try {
      const cellSize = 12;
      const count = qr.getModuleCount();
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = (count + 8) * cellSize;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("CanvasUnavailable");
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = "#000";
      for (let row = 0; row < count; row++) {
        for (let column = 0; column < count; column++) {
          if (qr.isDark(row, column)) {
            context.fillRect(
              (column + 4) * cellSize,
              (row + 4) * cellSize,
              cellSize,
              cellSize,
            );
          }
        }
      }
      const png = canvas.toDataURL("image/png");
      if (!png.startsWith("data:image/png;base64,")) {
        throw new Error("PngExportUnavailable");
      }
      pngDownload.href = png;
      pngDownload.hidden = false;
    } catch (error) {
      emergencyQrStatus.textContent +=
        " PNG download could not be generated. Download the SVG instead.";
      console.error(
        "Emergency-page PNG export failed.",
        error instanceof Error ? error.name : "UnknownError",
      );
    }
  } catch (error) {
    emergencyQr.hidden = true;
    emergencyQrStatus.textContent =
      "The emergency QR code could not be generated. Use Preview emergency page below instead.";
    console.error(
      "Emergency-page QR generation failed.",
      error instanceof Error ? error.name : "UnknownError",
    );
  }
  if (!window.isSecureContext) {
    unsupportedBrowser.hidden = false;
    document.getElementById("phone-handoff").hidden = false;
    status.textContent =
      "NFC writing requires HTTPS. Open the deployed rider page and follow its footer link.";
  } else if (
    typeof window.NDEFReader !== "function" ||
    typeof window.NDEFReader.prototype?.write !== "function"
  ) {
    unsupportedBrowser.hidden = false;
    document.getElementById("phone-handoff").hidden = false;
    status.textContent = "";
    status.hidden = true;
  } else {
    writeControls.hidden = false;
    writeButton.disabled = false;
    status.textContent = "";
    status.hidden = true;
  }
}

tagUrl.addEventListener("click", async () => {
  if (!riderUrl) return;
  const copyStatus = document.getElementById("copy-link-status");
  try {
    await navigator.clipboard.writeText(riderUrl);
    copyStatus.textContent = "Emergency link copied.";
  } catch {
    copyStatus.textContent =
      "Clipboard access failed. Select and copy the complete emergency link manually.";
  }
});

cancelButton.addEventListener("click", () => {
  operation?.abort("cancelled");
});

writeButton.addEventListener("click", async () => {
  if (operation || writeButton.disabled) return;
  const controller = new AbortController();
  operation = controller;
  writeButton.disabled = true;
  writeButton.hidden = true;
  cancelButton.hidden = false;
  status.hidden = true;
  status.dataset.state = "writing";
  status.textContent = "";
  const timeout = setTimeout(() => controller.abort("timeout"), 60000);
  try {
    const ndef = new window.NDEFReader();
    await ndef.write(
      { records: [{ recordType: "url", data: riderUrl }] },
      { signal: controller.signal, overwrite: true },
    );
    status.hidden = false;
    status.dataset.state = "success";
    status.textContent = "Tag written successfully!";
    const successDetails = document.createElement("p");
    successDetails.textContent =
      "Your emergency link is now on the tag. Close this writer and tap the tag normally to verify it opens the correct emergency page.";
    status.append(successDetails);
    status.scrollIntoView?.({ behavior: "smooth", block: "center" });
  } catch (error) {
    status.hidden = false;
    status.dataset.state = "error";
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
    writeButton.hidden = false;
    writeButton.disabled = false;
  }
});

window.addEventListener?.("hashchange", () => window.location.reload());
initializeWriter();
/* CrashTap original code: SPDX-License-Identifier: GPL-3.0-only; https://www.gnu.org/licenses/gpl-3.0.html */
