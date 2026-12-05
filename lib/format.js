/**
 * Locale-aware number, date, and time formatting.
 * For Arabic ("ar"), uses "ar-DZ" with numberingSystem "latn" so Western digits 0-9 are preserved.
 */

export function getIntlLocale(locale) {
  if (locale === "ar") return "ar-DZ";
  if (locale === "fr") return "fr-FR";
  return "en-US";
}

export function formatNumber(value, locale = "en", options = {}) {
  const num = Number(value);
  if (!Number.isFinite(num)) return String(value ?? "");
  return new Intl.NumberFormat(getIntlLocale(locale), {
    numberingSystem: "latn",
    ...options,
  }).format(num);
}

export function formatDate(value, locale = "en", options = { dateStyle: "medium" }) {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat(getIntlLocale(locale), {
    numberingSystem: "latn",
    ...options,
  }).format(date);
}

export function formatDateTime(
  value,
  locale = "en",
  options = { dateStyle: "medium", timeStyle: "short" }
) {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat(getIntlLocale(locale), {
    numberingSystem: "latn",
    ...options,
  }).format(date);
}
