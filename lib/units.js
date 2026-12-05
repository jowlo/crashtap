export const CM_PER_INCH = 2.54;
export const KG_PER_POUND = 0.45359237;

export function localeUnits(locale) {
  const region = new Intl.Locale(locale || "en-GB").maximize().region;
  return ["US", "LR", "MM"].includes(region) ? "imperial" : "metric";
}

export function rounded(value, digits = 1) {
  return Number(value.toFixed(digits));
}

export function feetAndInches(cm) {
  const inches = Math.round(cm / CM_PER_INCH);
  return { feet: Math.floor(inches / 12), inches: inches % 12 };
}

export function formatHeight(cm, units) {
  if (units === "metric") return `${rounded(cm)} cm`;
  const { feet, inches } = feetAndInches(cm);
  return `${feet} ft ${inches} in`;
}

export function formatWeight(kg, units) {
  return units === "metric"
    ? `${rounded(kg)} kg`
    : `${rounded(kg / KG_PER_POUND, 0)} lb`;
}
