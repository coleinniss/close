// The controller: decides which screen to show, keeps data fresh,
// and gives screens the actions they need (go, toast, logout ...).
import * as api from "../model/api.js";
import {
  state,
  loadPeople,
  refreshFeed,
  isPaired,
  flushHeartQueue,
  newestFromPartner,
} from "../model/state.js";
import { load, save } from "../model/storage.js";
import { FEED_POLL_MS } from "../config.js";
import { detectTimeZone, friendlyError } from "../utils/format.js";
import { h, replace } from "../view/dom.js";
import { spinner, stopAudio } from "../view/components.js";
import { SCREENS } from "../view/screens/index.js";

const PUBLIC = ["landing", "auth", "join"];
const NEEDS_PARTNER = [
  "home",
  "voice",
  "doodle",
  "ritual",
  "keep",
  "month",
  "settings",
];

export function startApp(root) {
  const view = h("div", { class: "app__view" });
  const toastBox = h("div", {
    class: "toast",
    role: "status",
    "aria-live": "polite",
  });
  replace(root, view, toastBox);

  let current = null; // { name, params, node, update, cleanup }
  let toastTimer = null;
  let pollTimer = null;

  const app = {
    state,
    baseUrl: window.location.origin + window.location.pathname,
    pendingJoin: load("pendingJoin", ""),

    toast(message) {
      toastBox.textContent = message;
      toastBox.classList.add("toast--show");
      clearTimeout(toastTimer);
      toastTimer = setTimeout(
        () => toastBox.classList.remove("toast--show"),
        2500,
      );
    },

    // Show a screen. replace=true swaps the browser history entry instead of adding one.
    go(name, params = null, replaceEntry = false) {
      const entry = { close: { name, params } };
      const url = new URL(window.location.href);
      url.searchParams.delete("join");
      if (replaceEntry) history.replaceState(entry, "", url);
      else history.pushState(entry, "", url);
      show(name, params);
    },

    back() {
      if (history.state && history.state.close && history.length > 1)
        history.back();
      else
        app.go(state.me && state.me.couple_id ? "home" : "landing", null, true);
    },

    async reload() {
      await loadPeople();
      refreshCurrent();
    },

    async refreshFeed() {
      await refreshFeed();
      refreshCurrent();
    },

    // The right starting screen for whoever is logged in.
    routeFor() {
      if (!state.me) return "landing";
      if (!isPaired()) return "invite";
      return "home";
    },

    async route() {
      await loadPeople();
      app.go(app.routeFor(), null, true);
    },

    clearJoin() {
      app.pendingJoin = "";
      save("pendingJoin", "");
    },

    async joinNow(code) {
      await api.rpc("join_space", { p_code: code });
      app.clearJoin();
      await loadPeople();
      await refreshFeed();
      startPolling();
      app.toast("You're in. Say hello");
      app.go(load("installSeen", false) ? "home" : "install", null, true);
    },

    // Runs after a successful sign-up or log-in.
    async onAuthed() {
      await loadPeople();
      if (state.me && !state.me.time_zone) {
        await api
          .update("profiles", `id=eq.${state.me.id}`, {
            time_zone: detectTimeZone(),
          })
          .catch(() => null);
      }
      const code = app.pendingJoin;
      if (code && state.me && !state.me.couple_id) {
        try {
          await app.joinNow(code);
        } catch (error) {
          app.go("join", { code, error: friendlyError(error) }, true);
        }
        return;
      }
      if (code) app.clearJoin();
      startPolling();
      app.go(app.routeFor(), null, true);
    },

    async logout() {
      stopPolling();
      await api.signOut();
      Object.assign(state, {
        session: null,
        me: null,
        partner: null,
        couple: null,
        feed: null,
      });
      save("inviteCode", "");
      app.go("landing", null, true);
    },

    startPolling,
  };

  // Mount a screen, after checking the person is allowed to see it.
  function show(name, params) {
    let target = SCREENS[name] ? name : "landing";
    if (!state.session && !PUBLIC.includes(target)) target = "landing";
    else if (
      state.session &&
      state.me &&
      NEEDS_PARTNER.includes(target) &&
      !isPaired()
    )
      target = "invite";
    else if (state.session && state.me && target === "landing")
      target = app.routeFor();

    if (current && current.cleanup) current.cleanup();
    stopAudio();
    const screen = SCREENS[target](app, params || {});
    current = { name: target, params, ...screen };
    replace(view, screen.node);
    view.scrollTop = 0;
    // Move keyboard focus to the new screen so screen readers announce it.
    const heading = screen.node.querySelector("h1");
    if (heading) {
      heading.setAttribute("tabindex", "-1");
      heading.focus({ preventScroll: true });
    }
  }

  // Let the current screen redraw the parts that depend on fresh data.
  function refreshCurrent() {
    if (current && current.update) current.update();
  }

  // Remember the newest arrival so we only notify once per item.
  function notifyIfNew() {
    const latest = newestFromPartner();
    if (!latest) return;
    const previous = load("notified", "");
    if (latest.key === previous) return;
    save("notified", latest.key);
    const canNotify =
      previous &&
      load("notify", false) &&
      document.visibilityState !== "visible" &&
      "Notification" in window &&
      Notification.permission === "granted";
    if (!canNotify) return;
    const who = (state.partner && state.partner.name) || "Your partner";
    const messages = {
      doodle: `${who} added to your page`,
      voice: `${who} left you a voice note`,
      heart: `${who} is thinking of you`,
    };
    new Notification("Close", { body: messages[latest.kind], tag: "close" });
  }

  async function tick() {
    if (!isPaired()) return;
    if (state.online) await flushHeartQueue();
    await refreshFeed();
    notifyIfNew();
    refreshCurrent();
  }

  function startPolling() {
    stopPolling();
    if (!isPaired()) return;
    tick();
    pollTimer = setInterval(tick, FEED_POLL_MS);
  }

  function stopPolling() {
    clearInterval(pollTimer);
    pollTimer = null;
  }

  // ---------- browser events ----------
  window.addEventListener("popstate", (event) => {
    if (event.state && event.state.close)
      show(event.state.close.name, event.state.close.params);
  });
  window.addEventListener("online", () => {
    state.online = true;
    tick();
    refreshCurrent();
  });
  window.addEventListener("offline", () => {
    state.online = false;
    refreshCurrent();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") tick();
  });

  // ---------- start ----------
  async function boot() {
    replace(view, h("div", { class: "app__loading" }, spinner()));
    const code = (new URL(window.location.href).searchParams.get("join") || "")
      .trim()
      .toUpperCase();
    if (code) {
      app.pendingJoin = code;
      save("pendingJoin", code);
    }
    try {
      await loadPeople();
      if (code && (!state.me || !state.me.couple_id))
        app.go("join", { code }, true);
      else app.go(app.routeFor(), null, true);
      startPolling();
    } catch {
      app.go("landing", null, true);
    }
  }

  boot();
  return app;
}
