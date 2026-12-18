// A small Supabase client built on fetch with async/await.
// It covers the four parts of Supabase that Close uses:
// accounts (auth), tables (REST), database functions (RPC) and file storage.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "../config.js";
import { load, save, remove } from "./storage.js";

const SESSION_KEY = "session";

// An error that remembers the HTTP status, so callers can tell
// "wrong password" (400) apart from "server down" (500).
export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

function toSession(data) {
  return {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at:
      data.expires_at ||
      Math.floor(Date.now() / 1000) + (data.expires_in || 3600),
    user: data.user,
  };
}

// Read a response body and turn non-2xx answers into an ApiError.
async function parse(response) {
  const text = await response.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  if (!response.ok) {
    const message =
      (body &&
        (body.msg || body.error_description || body.message || body.error)) ||
      `Request failed (${response.status})`;
    throw new ApiError(String(message), response.status);
  }
  return body;
}

// Only one token refresh runs at a time, even if many requests need it.
let refreshing = null;

async function refresh(session) {
  if (!refreshing) {
    refreshing = (async () => {
      try {
        const response = await fetch(
          `${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`,
          {
            method: "POST",
            headers: {
              apikey: SUPABASE_ANON_KEY,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ refresh_token: session.refresh_token }),
          },
        );
        const next = toSession(await parse(response));
        save(SESSION_KEY, next);
        return next;
      } catch (error) {
        // A 4xx means the login is no longer valid, so forget it.
        if (error.status && error.status < 500) remove(SESSION_KEY);
        return null;
      } finally {
        refreshing = null;
      }
    })();
  }
  return refreshing;
}

// The current login, refreshed a minute before it would expire.
export async function getSession() {
  const session = load(SESSION_KEY, null);
  if (!session) return null;
  if (session.expires_at - 60 < Date.now() / 1000) return refresh(session);
  return session;
}

// Headers for every request: the project key, plus my login token
// so the database's security rules know who is asking.
async function headers(extra = {}) {
  const session = await getSession();
  return {
    apikey: SUPABASE_ANON_KEY,
    Authorization: `Bearer ${session ? session.access_token : SUPABASE_ANON_KEY}`,
    ...extra,
  };
}

async function postJson(path, body, extraHeaders = {}) {
  return fetch(`${SUPABASE_URL}${path}`, {
    method: "POST",
    headers: await headers({
      "Content-Type": "application/json",
      ...extraHeaders,
    }),
    body: JSON.stringify(body),
  });
}

// ---------- Accounts ----------

export async function signUp(email, password, name, timeZone) {
  const response = await postJson("/auth/v1/signup", {
    email,
    password,
    data: { name, time_zone: timeZone },
  });
  const data = await parse(response);
  // With email confirmation on, Supabase sends no token until the link is clicked.
  if (data && data.access_token) {
    const session = toSession(data);
    save(SESSION_KEY, session);
    return { session, needsConfirm: false };
  }
  return { session: null, needsConfirm: true };
}

export async function signIn(email, password) {
  const response = await postJson("/auth/v1/token?grant_type=password", {
    email,
    password,
  });
  const session = toSession(await parse(response));
  save(SESSION_KEY, session);
  return session;
}

export async function resetPassword(email) {
  await parse(await postJson("/auth/v1/recover", { email }));
}

export async function signOut() {
  try {
    await fetch(`${SUPABASE_URL}/auth/v1/logout`, {
      method: "POST",
      headers: await headers(),
    });
  } catch {
    // Even if the network is down, forget the login on this device.
  }
  remove(SESSION_KEY);
}

// ---------- Tables ----------

export async function select(table, query = "") {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${query}`, {
    headers: await headers(),
  });
  return parse(response);
}

export async function insert(table, row) {
  const response = await postJson(`/rest/v1/${table}`, row, {
    Prefer: "return=representation",
  });
  const data = await parse(response);
  return Array.isArray(data) ? data[0] : data;
}

export async function update(table, query, patch) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${query}`, {
    method: "PATCH",
    headers: await headers({
      "Content-Type": "application/json",
      Prefer: "return=minimal",
    }),
    body: JSON.stringify(patch),
  });
  return parse(response);
}

export async function removeRows(table, query) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${query}`, {
    method: "DELETE",
    headers: await headers(),
  });
  return parse(response);
}

// Call a function that lives in the database (create_space, send_item, ...).
export async function rpc(fn, args = {}) {
  return parse(await postJson(`/rest/v1/rpc/${fn}`, args));
}

// ---------- Voice files (private "voice" bucket) ----------

export async function uploadVoice(path, blob) {
  const type = (blob.type || "audio/webm").split(";")[0];
  const response = await fetch(
    `${SUPABASE_URL}/storage/v1/object/voice/${path}`,
    {
      method: "POST",
      headers: await headers({ "Content-Type": type, "x-upsert": "false" }),
      body: blob,
    },
  );
  return parse(response);
}

// Signed links last an hour; reuse them for 50 minutes.
const signedLinks = new Map();

export async function voiceUrl(path) {
  const cached = signedLinks.get(path);
  if (cached && cached.until > Date.now()) return cached.url;
  const response = await postJson(`/storage/v1/object/sign/voice/${path}`, {
    expiresIn: 3600,
  });
  const data = await parse(response);
  const url = `${SUPABASE_URL}/storage/v1${data.signedURL || data.signedUrl}`;
  signedLinks.set(path, { url, until: Date.now() + 50 * 60 * 1000 });
  return url;
}
