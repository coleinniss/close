// Today's question: answer once; it stays sealed until you've both answered
// or the reveal time passes. The database enforces the seal, not this screen.
import * as api from "../../model/api.js";
import { state, partnerName } from "../../model/state.js";
import { load, save } from "../../model/storage.js";
import { MAX_VOICE_MS } from "../../config.js";
import {
  formatDuration,
  shortTime,
  makeId,
  audioExtension,
  friendlyError,
} from "../../utils/format.js";
import { Recorder } from "../../utils/recorder.js";
import { h, replace } from "../dom.js";
import {
  screen,
  grow,
  title,
  text,
  overline,
  button,
  withBusy,
  banner,
  topBar,
  segmented,
  voicePlayer,
  recorderDial,
} from "../components.js";

const MAX_CHARS = 140;
const RELOAD_MS = 10000;

// One person's answer: their words, their voice note, or "didn't answer".
export function answerCard(who, answer, tone = "") {
  return h(
    "div",
    { class: `answer ${tone ? `answer--${tone}` : ""}` },
    overline(who),
    answer && answer.body ? text(answer.body, "body--ink") : null,
    answer && answer.audio_path
      ? [
          voicePlayer({
            path: answer.audio_path,
            durationMs: answer.duration_ms,
          }),
          text(
            `voice answer · ${formatDuration(answer.duration_ms)}`,
            "body--xs",
          ),
        ]
      : null,
    answer ? null : text("Didn't answer this one.", "body--sm"),
  );
}

export function ritualScreen(app) {
  let ritual = null;
  let answers = null;
  let view = ""; // which version is on screen: answer | sealed | opened
  let mode = "write";
  let recorder = null;
  const node = screen(
    topBar("Today's question", () => app.back()),
    text("Loading today's question…"),
  );

  const mine = () => answers.find((a) => a.author === state.me.id);
  const theirs = () => answers.find((a) => a.author === state.partner.id);
  const revealAt = () => new Date(ritual.reveal_at);
  const revealLabel = () => shortTime(revealAt());
  const isOpen = () =>
    Boolean(mine() && (theirs() || Date.now() >= revealAt()));

  async function loadRitual() {
    try {
      const rows = await api.rpc("today_ritual");
      ritual = rows && rows[0];
      if (!ritual) return;
      answers = await api.select("answers", `select=*&day=eq.${ritual.day}`);
      draw();
    } catch (error) {
      if (!ritual)
        replace(
          node,
          topBar("Today's question", () => app.back()),
          banner(friendlyError(error)),
        );
    }
  }

  function draw() {
    const next = isOpen() ? "opened" : mine() ? "sealed" : "answer";
    // While writing, don't wipe the form on every background reload.
    if (next === view && next === "answer") return;
    view = next;
    if (next === "opened") drawOpened();
    else if (next === "sealed") drawSealed();
    else drawAnswerForm();
  }

  const homeButton = () =>
    button("Back to Home", () => app.go("home", null, true), "secondary");

  function drawOpened() {
    replace(
      node,
      topBar("Today's answers", () => app.back()),
      overline(
        theirs() ? "Opened · you both answered" : `Opened at ${revealLabel()}`,
        "overline--moss",
      ),
      title(ritual.question, "title--md", 2),
      answerCard("You", mine()),
      answerCard(partnerName(), theirs(), "partner"),
      text("Saved to Keepsakes.", "body--sm"),
      grow(),
      homeButton(),
    );
  }

  function drawSealed() {
    replace(
      node,
      topBar("Today's question", () => app.back()),
      title(ritual.question, "", 2),
      h(
        "div",
        { class: "card card--blush" },
        h("p", { class: "card__title" }, "Your answer is sealed"),
        text(
          `Opens when you've both answered, or at ${revealLabel()}.`,
          "body--sm",
        ),
      ),
      answerCard("Your answer", mine()),
      grow(),
      homeButton(),
    );
  }

  function drawAnswerForm() {
    const draftKey = `draft.${ritual.day}`;
    const errorBox = h("div");
    const inputArea = h("div");
    const sealButton = button("Seal my answer", seal);

    const textarea = h("textarea", {
      id: "answer-text",
      class: "answer-input__text",
      maxlength: MAX_CHARS,
      rows: 3,
      placeholder: "Write your answer…",
    });
    textarea.value = load(draftKey, "");
    const counter = h("span", {
      class: "answer-input__count",
      "aria-live": "polite",
    });
    const writeBox = h(
      "div",
      { class: "answer-input" },
      h(
        "label",
        { class: "visually-hidden", for: "answer-text" },
        "Your answer",
      ),
      textarea,
      counter,
    );

    // Keep the counter, the draft and the button in step with what is typed.
    function onType() {
      counter.textContent = `${textarea.value.length} / ${MAX_CHARS}`;
      save(draftKey, textarea.value);
      sealButton.disabled = !textarea.value.trim();
    }
    textarea.addEventListener("input", onType);

    function showMode() {
      if (recorder) {
        recorder.redo();
        recorder = null;
      }
      if (mode === "write") {
        replace(inputArea, writeBox);
        onType();
        return;
      }
      const preview = h("div");
      recorder = new Recorder(MAX_VOICE_MS, (rec) => {
        dial.update(rec);
        sealButton.disabled = rec.status !== "done";
        if (rec.status === "blocked") {
          replace(
            errorBox,
            banner(
              "Your microphone is blocked. Allow it in your browser's site settings, or write instead.",
            ),
          );
        }
        if (rec.status === "done" && !preview.childElementCount) {
          replace(
            preview,
            voicePlayer({
              blobUrl: rec.result.url,
              durationMs: rec.result.durationMs,
              levels: rec.result.levels,
            }),
          );
        } else if (rec.status !== "done") {
          replace(preview);
        }
      });
      const dial = recorderDial(recorder);
      replace(inputArea, dial, preview);
      sealButton.disabled = true;
    }

    async function seal() {
      replace(errorBox);
      await withBusy(sealButton, async () => {
        try {
          let audioPath = null;
          let duration = null;
          if (mode === "voice") {
            if (!recorder || !recorder.result) return;
            const blob = recorder.result.blob;
            audioPath = `${state.me.couple_id}/${makeId()}.${audioExtension(blob)}`;
            await api.uploadVoice(audioPath, blob);
            duration = recorder.result.durationMs;
          }
          await api.rpc("submit_answer", {
            p_body: mode === "write" ? textarea.value.trim() : null,
            p_audio_path: audioPath,
            p_duration_ms: duration,
          });
          save(draftKey, "");
          await loadRitual();
          app.refreshFeed();
        } catch (error) {
          replace(
            errorBox,
            banner(
              /already answered/.test(String(error.message))
                ? "You've already answered today."
                : "Couldn't seal your answer. The connection dropped, but your draft is saved.",
            ),
          );
        }
      });
    }

    replace(
      node,
      topBar("Today's question", () => app.back()),
      title(ritual.question, "", 2),
      h(
        "div",
        { class: "mode-switch" },
        segmented(
          "Answer by",
          [
            { value: "write", label: "Write" },
            { value: "voice", label: "Voice · 30 s" },
          ],
          mode,
          (value) => {
            mode = value;
            showMode();
          },
        ),
      ),
      errorBox,
      inputArea,
      text(
        `You answer once. It stays sealed until you've both answered, or ${revealLabel()}.`,
        "body--sm",
      ),
      grow(),
      sealButton,
    );
    showMode();
  }

  loadRitual();
  const timer = setInterval(loadRitual, RELOAD_MS);
  return {
    node,
    cleanup: () => {
      clearInterval(timer);
      if (recorder) recorder.redo();
    },
  };
}
