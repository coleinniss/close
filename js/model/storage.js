// Small wrapper around localStorage. Every key is prefixed with "close."
// and stored as JSON, so numbers, booleans and arrays come back as they went in.

const PREFIX = "close.";

export function load(key, fallback) {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function save(key, value) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Private browsing or a full disk: the app keeps working without saving.
  }
}

export function remove(key) {
  try {
    localStorage.removeItem(PREFIX + key);
  } catch {
    // Nothing to do if storage is unavailable.
  }
}
