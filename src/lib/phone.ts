/**
 * Vietnamese phone numbers the way people type them: "0912 345 678", "+84 912.345.678",
 * "(091) 234-5678". Returns the digits (keeping a leading +) or null when it is not a number.
 */
export function normalizePhone(value: string) {
  const compact = value.replace(/[\s().-]/g, "");
  return /^(\+?84|0)\d{8,10}$/.test(compact) ? compact : null;
}
