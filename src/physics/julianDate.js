/**
 * @fileoverview Julian Day and UTC calendar conversion utilities for astronomical ephemerides.
 * Adapted from Apache-2.0 nasapsg/orbits AstroDate / Util time helpers.
 */

export const J2000_JD = 2451545.0;
export const UNIX_EPOCH_JD = 2440587.5;
export const SECONDS_PER_DAY = 86400;
export const MS_PER_DAY = 86400000;
export const REALTIME_DAYS_PER_SEC = 1 / SECONDS_PER_DAY;
export const HOUR_PER_SEC_DAYS_PER_SEC = 1 / 24;
export const SOLAR_SYSTEM_DEFAULT_DAYS_PER_SEC = 10;
export const AU_TO_KM = 149597870.7;

/**
 * Convert a JavaScript Date or epoch milliseconds to Julian Day (UTC/TT approximation).
 * @param {Date | number} [dateOrMs=new Date()]
 * @returns {number}
 */
export function dateToJulianDay(dateOrMs = new Date()) {
  const ms = typeof dateOrMs === 'number' ? dateOrMs : dateOrMs.getTime();
  if (!Number.isFinite(ms)) return J2000_JD;
  return ms / MS_PER_DAY + UNIX_EPOCH_JD;
}

/**
 * Convert a Julian Day to a JavaScript Date (UTC).
 * @param {number} jd
 * @returns {Date}
 */
export function julianDayToDate(jd) {
  const safeJd = Number.isFinite(jd) ? jd : J2000_JD;
  return new Date(Math.round((safeJd - UNIX_EPOCH_JD) * MS_PER_DAY));
}

/**
 * Current Julian Day from system clock.
 * @returns {number}
 */
export function julianNow() {
  return dateToJulianDay(Date.now());
}

/**
 * Julian centuries elapsed since J2000.0 (JD 2451545.0).
 * @param {number} jd
 * @returns {number}
 */
export function julianCenturiesJ2000(jd) {
  return (jd - J2000_JD) / 36525.0;
}

/**
 * Format Julian Day as concise ISO-like UTC label (YYYY-MM-DD HH:MM:SS UTC).
 * @param {number} jd
 * @returns {string}
 */
export function formatJdUtcLabel(jd) {
  const d = julianDayToDate(jd);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const min = String(d.getUTCMinutes()).padStart(2, '0');
  const sec = String(d.getUTCSeconds()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${min}:${sec} UTC`;
}

/**
 * Format Julian Day into `<input type="datetime-local">` value in UTC (`YYYY-MM-DDTHH:MM`).
 * @param {number} jd
 * @returns {string}
 */
export function jdToDatetimeInputValue(jd) {
  const d = julianDayToDate(jd);
  const yyyy = String(d.getUTCFullYear()).padStart(4, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const min = String(d.getUTCMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

/**
 * Parse a `<input type="datetime-local">` value (`YYYY-MM-DDTHH:MM`) as UTC into Julian Day.
 * Returns null if invalid.
 * @param {string} value
 * @returns {number | null}
 */
export function datetimeInputValueToJd(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  const iso = value.trim().endsWith('Z') ? value.trim() : `${value.trim()}Z`;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return dateToJulianDay(ms);
}
