import { localeUnits, formatHeight, formatWeight } from "../../lib/units.js";

export function initializeUnits(root = document) {
  const toggle = root.querySelector("#display-units");
  if (!toggle) return;
  toggle.checked = localeUnits(navigator.language) === "imperial";
  const update = () => {
    const units = toggle.checked ? "imperial" : "metric";
    const height = root.querySelector("#profile-height");
    const weight = root.querySelector("#profile-weight");
    if (height)
      height.textContent = formatHeight(Number(height.dataset.cm), units);
    if (weight)
      weight.textContent = formatWeight(Number(weight.dataset.kg), units);
  };
  toggle.addEventListener("change", update);
  toggle.closest(".unit-footer").hidden = false;
  update();
}

initializeUnits();
