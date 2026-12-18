// Helpers for times, durations, months and friendly error messages.

export function detectTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

// "America/New_York" -> "New York"
export function cityOf(timeZone) {
  return (timeZone || "UTC").split("/").pop().replace(/_/g, " ");
}

// The clock time right now in another time zone, like "7:30 am".
export function timeIn(timeZone, date = new Date()) {
  try {
    return new Intl.DateTimeFormat("en-US", {
      hour: "numeric",
      minute: "2-digit",
      timeZone,
    })
      .format(date)
      .replace(" AM", " am")
      .replace(" PM", " pm");
  } catch {
    return "";
  }
}

export function shortTime(date) {
  return date
    .toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
    .replace(" AM", " am")
    .replace(" PM", " pm");
}

// "Tuesday evening"
export function greeting(date = new Date()) {
  const hour = date.getHours();
  let part = "night";
  if (hour >= 5 && hour < 12) part = "morning";
  else if (hour >= 12 && hour < 17) part = "afternoon";
  else if (hour >= 17 && hour < 22) part = "evening";
  const day = date.toLocaleDateString("en-US", { weekday: "long" });
  return `${day} ${part}`;
}

// 65000 -> "1:05"
export function formatDuration(ms) {
  const seconds = Math.max(0, Math.round((ms || 0) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

// 21 -> "9:00 pm"
export function hourLabel(hour) {
  return `${hour % 12 || 12}:00 ${hour < 12 ? "am" : "pm"}`;
}

// An ISO date -> "2026-12", used to group keepsakes by month.
export function monthKey(iso) {
  const date = new Date(iso);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

// "2026-12" -> "December" (adds the year if it isn't this year)
export function monthName(key) {
  const [year, month] = key.split("-").map(Number);
  const date = new Date(year, month - 1, 1);
  const options =
    year === new Date().getFullYear()
      ? { month: "long" }
      : { month: "long", year: "numeric" };
  return date.toLocaleDateString("en-US", options);
}

export function shortDate(iso) {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

export function timeAgo(iso) {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours > 1 ? "s" : ""} ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days > 1 ? "s" : ""} ago`;
}

export function makeId() {
  if (globalThis.crypto && crypto.randomUUID) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

// The file extension that matches a recording's type.
export function audioExtension(blob) {
  if (/mp4|aac/.test(blob.type)) return "m4a";
  if (/ogg/.test(blob.type)) return "ogg";
  return "webm";
}

// Each pattern maps a raw server message to words a person can act on.
const ERROR_MESSAGES = [
  [
    /Failed to fetch|NetworkError|Load failed/i,
    "You're offline. Check your connection and try again.",
  ],
  [/Invalid login credentials/i, "That email and password don't match."],
  [
    /already registered|already been registered/i,
    "There's already an account with that email. Log in instead.",
  ],
  [
    /Email not confirmed/i,
    "Confirm your email first, using the link we sent you.",
  ],
  [/rate limit/i, "Too many tries. Wait a minute and try again."],
  [/invite expired/i, "This invite link has expired or was already used."],
  [/own invite/i, "That's your own invite. Send it to your partner."],
  [/already paired/i, "You're already paired with someone."],
  [/already answered/i, "You've already answered today."],
];

export function friendlyError(error) {
  const message = String((error && error.message) || error || "");
  const match = ERROR_MESSAGES.find(([pattern]) => pattern.test(message));
  return match ? match[1] : message || "Something went wrong. Try again.";
}
