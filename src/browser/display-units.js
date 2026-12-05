import { localeUnits, formatHeight, formatWeight } from "../../lib/units.js";

export function initializeUnits(root = document) {
  const select = root.querySelector("#display-units");
  if (!select) return;
  select.value = localeUnits(navigator.language);
  const update = () => {
    const height = root.querySelector("#profile-height");
    const weight = root.querySelector("#profile-weight");
    if (height)
      height.textContent = formatHeight(
        Number(height.dataset.cm),
        select.value,
      );
    if (weight)
      weight.textContent = formatWeight(
        Number(weight.dataset.kg),
        select.value,
      );
  };
  select.addEventListener("change", update);
  select.parentElement.hidden = false;
  update();
}

initializeUnits();
