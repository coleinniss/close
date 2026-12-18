// The app's data and the rules for working with it (the "model").
// Screens read from `state` and call these functions; they never call fetch themselves.
import * as api from "./api.js";
import { load, save } from "./storage.js";
import { monthKey } from "../utils/format.js";

export const state = {
  session: null,
  me: null,
  partner: null,
  couple: null,
  feed: null,
  online: navigator.onLine,
};

// Load who I am, who my partner is, and our shared space.
export async function loadPeople() {
  state.session = await api.getSession();
  if (!state.session) {
    Object.assign(state, { me: null, partner: null, couple: null, feed: null });
    return state;
  }
  const myId = state.session.user.id;
  // Security rules only return my profile and my partner's.
  const people = await api.select("profiles", "select=*");
  state.me = people.find((person) => person.id === myId) || null;
  state.partner =
    state.me && state.me.couple_id
      ? people.find(
          (person) =>
            person.id !== myId && person.couple_id === state.me.couple_id,
        ) || null
      : null;
  if (state.me && state.me.couple_id) {
    const couples = await api.select("couples", "select=*");
    state.couple = couples[0] || null;
  } else {
    state.couple = null;
  }
  return state;
}

export function isPaired() {
  return Boolean(state.me && state.me.couple_id && state.partner);
}

export function partnerName() {
  return (state.partner && state.partner.name) || "your partner";
}

// Recent hearts and voice notes, the newest stroke, and today's question.
export async function refreshFeed() {
  if (!state.me || !state.me.couple_id) return null;
  try {
    const [items, strokes, rituals] = await Promise.all([
      api.select(
        "items",
        "select=id,sender,kind,audio_path,duration_ms,deliver_at&order=deliver_at.desc&limit=40",
      ),
      api.select(
        "strokes",
        "select=id,author,created_at&order=created_at.desc&limit=1",
      ),
      api.rpc("today_ritual"),
    ]);
    const ritual = rituals && rituals[0] ? rituals[0] : null;
    const answers = ritual
      ? await api.select("answers", `select=id,author,day&day=eq.${ritual.day}`)
      : [];
    state.feed = { items, lastStroke: strokes[0] || null, ritual, answers };
    return state.feed;
  } catch {
    // Keep showing the last feed if a refresh fails.
    return null;
  }
}

// The most recent thing my partner sent that has already arrived.
export function newestFromPartner() {
  const feed = state.feed;
  if (!feed || !state.partner) return null;
  const partnerId = state.partner.id;
  const now = Date.now();
  const item = feed.items.find(
    (i) => i.sender === partnerId && new Date(i.deliver_at).getTime() <= now,
  );
  const stroke =
    feed.lastStroke && feed.lastStroke.author === partnerId
      ? feed.lastStroke
      : null;
  const candidates = [];
  if (item) {
    candidates.push({
      key: `i:${item.id}`,
      at: item.deliver_at,
      kind: item.kind,
      item,
    });
  }
  if (stroke) {
    candidates.push({
      key: `s:${stroke.id}`,
      at: stroke.created_at,
      kind: "doodle",
    });
  }
  candidates.sort((a, b) => new Date(b.at) - new Date(a.at));
  return candidates[0] || null;
}

// ---------- Hearts, with an offline queue ----------

export function queuedHearts() {
  return load("queue", 0);
}

export async function sendHeart() {
  if (!state.online) {
    save("queue", queuedHearts() + 1);
    return "queued";
  }
  try {
    await api.rpc("send_item", { p_kind: "heart" });
    return "sent";
  } catch {
    save("queue", queuedHearts() + 1);
    return "queued";
  }
}

// Send any hearts that were tapped while offline, one at a time.
export async function flushHeartQueue() {
  let left = queuedHearts();
  while (left > 0 && state.online) {
    try {
      await api.rpc("send_item", { p_kind: "heart" });
      left -= 1;
      save("queue", left);
    } catch {
      break;
    }
  }
  return left;
}

// ---------- Keepsakes ----------

export async function loadArchive() {
  const [items, answers, strokes] = await Promise.all([
    api.select(
      "items",
      "select=id,sender,kind,audio_path,duration_ms,deliver_at&order=deliver_at.desc",
    ),
    api.select("answers", "select=*&order=day.desc"),
    api.select(
      "strokes",
      "select=id,author,color,width,points,created_at&order=created_at.asc",
    ),
  ]);
  const now = Date.now();
  // Notes waiting for the morning stay hidden until they arrive.
  const arrived = items.filter((i) => new Date(i.deliver_at).getTime() <= now);
  return { items: arrived, answers, strokes };
}

// Put hearts, voice notes, answers and strokes into one group per month, newest first.
export function groupByMonth(archive) {
  const months = {};
  const groupFor = (key) => {
    if (!months[key]) {
      months[key] = { key, hearts: 0, voices: [], answers: [], strokes: [] };
    }
    return months[key];
  };
  archive.items.forEach((item) => {
    const group = groupFor(monthKey(item.deliver_at));
    if (item.kind === "heart") group.hearts += 1;
    else group.voices.push(item);
  });
  archive.answers.forEach((answer) =>
    groupFor(monthKey(`${answer.day}T12:00:00`)).answers.push(answer),
  );
  archive.strokes.forEach((stroke) =>
    groupFor(monthKey(stroke.created_at)).strokes.push(stroke),
  );
  return Object.values(months).sort((a, b) => (a.key < b.key ? 1 : -1));
}

// "a doodle page · 2 voice notes · 3 answers · 10 hearts"
export function monthSummary(group) {
  const days = new Set(group.answers.map((a) => a.day)).size;
  const plural = (count, word) => `${count} ${word}${count > 1 ? "s" : ""}`;
  return [
    group.strokes.length ? "a doodle page" : "",
    group.voices.length ? plural(group.voices.length, "voice note") : "",
    days ? plural(days, "answer") : "",
    group.hearts ? plural(group.hearts, "heart") : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

// Group a month's answers by day: { "2026-12-14": [mine, theirs], ... }
export function answersByDay(answers) {
  return answers.reduce((days, answer) => {
    (days[answer.day] = days[answer.day] || []).push(answer);
    return days;
  }, {});
}
