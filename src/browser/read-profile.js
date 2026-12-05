import { decryptProfile, readKey } from "./crypto.js";
import { emergencyPage } from "../../lib/render.js";
import { initializeUnits } from "./display-units.js";

async function initialize() {
  const status = document.getElementById("read-status");
  status.hidden = false;
  try {
    const key = readKey(window.location.hash);
    const token = window.location.pathname.match(
      /^\/r\/((?:[A-Za-z0-9_-]{12}|[A-Za-z0-9_-]{22}))$/,
    )?.[1];
    if (!token) throw new Error("Invalid emergency profile link.");
    const response = await fetch(`/r/${token}/data`, {
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok)
      throw new Error(
        "Emergency information is unavailable. Check your connection and the link.",
      );
    const profile = await decryptProfile((await response.json()).profile, key);
    const parsed = new DOMParser().parseFromString(
      emergencyPage(profile, token),
      "text/html",
    );
    const main = parsed.querySelector("main");
    if (!main) throw new Error("Emergency information could not be displayed.");
    const writer = main.querySelector(".tag-tools a");
    writer.href = `/w/${token}#${key}`;
    document.querySelector("main").replaceWith(main);
    initializeUnits(main);
  } catch (error) {
    status.textContent = `Emergency information could not be opened: ${error.message} In an emergency, call local emergency services first.`;
  }
}

initialize();
window.addEventListener("hashchange", () => window.location.reload());
