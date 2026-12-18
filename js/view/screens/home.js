// Home: the heart button, what's new from your partner, today's question,
// and the voice note screen.
import * as api from "../../model/api.js";
import {
  state,
  partnerName,
  sendHeart,
  queuedHearts,
  newestFromPartner,
} from "../../model/state.js";
import { load, save } from "../../model/storage.js";
import { MAX_VOICE_MS } from "../../config.js";
import {
  greeting,
  timeIn,
  cityOf,
  timeAgo,
  makeId,
  audioExtension,
  friendlyError,
} from "../../utils/format.js";
import { Recorder } from "../../utils/recorder.js";
import { h, icon, replace } from "../dom.js";
import * as icons from "../icons.js";
import {
  screen,
  grow,
  title,
  text,
  overline,
  button,
  withBusy,
  linkButton,
  banner,
  topBar,
  tabBar,
  sheet,
  segmented,
  voicePlayer,
  recorderDial,
} from "../components.js";

// ---------------- Home ----------------
export function homeScreen(app) {
  let heartState = queuedHearts() > 0 ? "queued" : "idle"; // idle | sent | queued
  let shownKey = null;
  let resetTimer = null;
  const partner = state.partner;
  const firstName = partner.name || "them";

  const offlineBox = h("div");
  const subtitle = text("", "body--sm");
  const heartCore = h("span", { class: "hub__core" }, icon(icons.HEART));
  const heartButton = h(
    "button",
    {
      type: "button",
      class: "hub",
      "aria-label": `Send ${partnerName()} a heart`,
    },
    h("span", { class: "hub__ring", "aria-hidden": "true" }),
    h("span", { class: "hub__pulse", "aria-hidden": "true" }),
    heartCore,
  );
  const heartLabel = h("p", { class: "hub__label", "aria-live": "polite" });
  const newsBox = h("div", { class: "news-slot" });
  const questionText = h("span", { class: "question-card__text" }, "…");
  const questionStatus = h("span", { class: "question-card__status" });

  function drawHeart() {
    heartButton.dataset.state = heartState;
    const labels = {
      sent: "sent, softly",
      queued: "will send when you're back online",
      idle: `thinking of ${firstName}?`,
    };
    heartLabel.textContent = labels[heartState];
  }

  heartButton.addEventListener("click", async () => {
    clearTimeout(resetTimer);
    heartState = state.online ? "sent" : "queued";
    drawHeart();
    heartState = await sendHeart();
    drawHeart();
    if (heartState === "sent") {
      app.refreshFeed();
      resetTimer = setTimeout(() => {
        heartState = "idle";
        drawHeart();
      }, 1500);
    }
  });

  function markSeen(key) {
    save("seen", key);
    drawNews();
  }

  // The card under the heart: the newest thing from my partner, or a calm empty state.
  function drawNews() {
    const latest = newestFromPartner();
    const fresh = latest && latest.key !== load("seen", "") ? latest : null;
    const key = fresh ? fresh.key : "none";
    if (key === shownKey) return; // don't rebuild a playing voice note
    shownKey = key;
    if (!fresh) {
      replace(
        newsBox,
        h(
          "div",
          { class: "card" },
          h("p", { class: "card__title" }, "Nothing new right now"),
          h(
            "p",
            { class: "card__meta" },
            "That's okay. Send something whenever you like.",
          ),
        ),
      );
      return;
    }
    const who = partnerName();
    if (fresh.kind === "voice") {
      replace(
        newsBox,
        h(
          "div",
          { class: "card card--blush" },
          h("p", { class: "card__title" }, `${who} left you a voice note`),
          // Mark it seen only when it finishes, so the player isn't removed mid-play.
          voicePlayer({
            path: fresh.item.audio_path,
            durationMs: fresh.item.duration_ms,
            onEnded: () => markSeen(fresh.key),
          }),
        ),
      );
      return;
    }
    const doodle = fresh.kind === "doodle";
    replace(
      newsBox,
      h(
        "button",
        {
          type: "button",
          class: "card card--blush card--row",
          onclick: () => {
            markSeen(fresh.key);
            if (doodle) app.go("doodle");
          },
        },
        h(
          "span",
          { class: "card__icon" },
          icon(doodle ? icons.PENCIL : icons.HEART),
        ),
        h(
          "span",
          { class: "card__text" },
          h(
            "span",
            { class: "card__title" },
            doodle ? `${who} left you a doodle` : `${who} sent you a heart`,
          ),
          h(
            "span",
            { class: "card__meta" },
            doodle
              ? "tap to see your page"
              : `${timeAgo(fresh.at)} · tap to keep it`,
          ),
        ),
      ),
    );
  }

  function drawQuestion() {
    const feed = state.feed;
    if (!feed || !feed.ritual) return;
    questionText.textContent = feed.ritual.question;
    const mine = feed.answers.find((a) => a.author === state.me.id);
    const theirs = feed.answers.find((a) => a.author === partner.id);
    questionStatus.classList.toggle(
      "question-card__status--open",
      Boolean(mine && theirs),
    );
    if (!mine) questionStatus.textContent = "";
    else if (theirs)
      questionStatus.textContent = "Opened · tap to read your answers";
    else
      questionStatus.textContent = `Sealed · opens when ${partnerName()} answers`;
  }

  function update() {
    replace(
      offlineBox,
      state.online
        ? null
        : banner(
            "You're offline. Anything you send will go out when you reconnect.",
            "offline",
          ),
    );
    if (heartState === "queued" && queuedHearts() === 0) heartState = "idle";
    subtitle.textContent = `${partnerName()} · their time ${timeIn(partner.time_zone)}`;
    drawHeart();
    drawNews();
    drawQuestion();
  }

  const node = screen(
    offlineBox,
    h("div", {}, title(greeting(), "title--md"), subtitle),
    h("div", { class: "hub-wrap" }, heartButton, heartLabel),
    newsBox,
    h(
      "button",
      {
        type: "button",
        class: "question-card",
        onclick: () => app.go("ritual"),
      },
      overline("Today's question", "overline--clay"),
      questionText,
      questionStatus,
    ),
    h(
      "div",
      { class: "actions" },
      h(
        "button",
        { type: "button", class: "action", onclick: () => app.go("voice") },
        h("span", { class: "action__icon" }, icon(icons.MIC)),
        "Voice note",
      ),
      h(
        "button",
        { type: "button", class: "action", onclick: () => app.go("doodle") },
        h("span", { class: "action__icon" }, icon(icons.PENCIL)),
        "Doodle",
      ),
    ),
    grow(),
    tabBar("home", app.go),
  );

  update();
  app.refreshFeed();
  return { node, update, cleanup: () => clearTimeout(resetTimer) };
}

// ---------------- Voice note ----------------
export function voiceScreen(app) {
  const who = partnerName();
  const timeZone = state.partner.time_zone || "UTC";
  let when = "morning";
  let closeTimer = null;

  const errorBox = h("div");
  const playback = h("div", { class: "playback" });
  const whenHint = text("", "body--xs body--quiet");
  const sendButton = button(`Leave it for ${who}`, send, "primary", {
    disabled: true,
  });
  const recorder = new Recorder(MAX_VOICE_MS, onRecorderChange);
  const dial = recorderDial(recorder);

  function onRecorderChange(rec) {
    dial.update(rec);
    sendButton.disabled = rec.status !== "done";
    if (rec.status === "blocked") {
      replace(
        errorBox,
        banner(
          "Your microphone is blocked. Allow it in your browser's site settings for this page.",
          "error",
          linkButton("Try again", () => rec.start(), "link--error"),
        ),
      );
    } else if (rec.status === "unsupported") {
      replace(
        errorBox,
        banner("This browser can't record audio. Try Safari or Chrome."),
      );
    }
    // Only rebuild the preview when a recording starts or finishes, not every tick.
    const hasPreview = playback.childElementCount > 0;
    if (rec.status === "done" && !hasPreview) {
      replace(
        playback,
        linkButton("Redo", () => rec.redo(), "link--muted"),
        voicePlayer({
          blobUrl: rec.result.url,
          durationMs: rec.result.durationMs,
          levels: rec.result.levels,
        }),
      );
    } else if (rec.status !== "done" && hasPreview) {
      replace(playback);
    }
  }

  function drawHint() {
    const now = `It's ${timeIn(timeZone)} in ${cityOf(timeZone)}.`;
    whenHint.textContent =
      when === "morning" ? `${now} It will wait for 7:30 am there.` : now;
  }

  async function send() {
    if (!recorder.result) return;
    replace(errorBox);
    await withBusy(sendButton, async () => {
      try {
        const blob = recorder.result.blob;
        const path = `${state.me.couple_id}/${makeId()}.${audioExtension(blob)}`;
        await api.uploadVoice(path, blob);
        await api.rpc("send_item", {
          p_kind: "voice",
          p_audio_path: path,
          p_duration_ms: recorder.result.durationMs,
          p_when: when,
        });
        showSent();
        app.refreshFeed();
      } catch (error) {
        replace(
          errorBox,
          banner(
            state.online
              ? "Couldn't send. Your recording is still here, try again."
              : friendlyError(error),
          ),
        );
      }
    });
  }

  function showSent() {
    const goHome = () => app.go("home", null, true);
    node.append(
      sheet(
        goHome,
        true,
        h("span", { class: "sent-check" }, icon(icons.CHECK)),
        title(`Left for ${who}`, "title--md", 2),
        text(
          when === "now"
            ? `It's on its way to ${who}.`
            : `It arrives with ${who}'s morning: 7:30 am in ${cityOf(timeZone)}.`,
          "body--center",
        ),
        text("You won't be asked to check on it.", "body--sm body--quiet"),
        button("Back to Home", goHome, "secondary"),
      ),
    );
    closeTimer = setTimeout(goHome, 3000);
  }

  const node = screen(
    topBar(`Voice note for ${who}`, () => app.back()),
    text("Up to 30 seconds. Say one thing.", "body--sm"),
    errorBox,
    dial,
    playback,
    overline("When should it arrive?", "", "h2"),
    segmented(
      "When should it arrive?",
      [
        { value: "now", label: "Now" },
        { value: "morning", label: `${who.split(" ")[0]}'s morning · 7:30 am` },
      ],
      when,
      (value) => {
        when = value;
        drawHint();
      },
    ),
    whenHint,
    grow(),
    text(
      `${who} won't be asked to reply, and you won't see when they play it.`,
      "body--sm",
    ),
    sendButton,
  );

  drawHint();
  return {
    node,
    cleanup: () => {
      clearTimeout(closeTimer);
      recorder.redo();
    },
  };
}
