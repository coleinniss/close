// Reusable pieces of the interface. Each function returns a DOM element.
import { h, icon, svg, replace } from "./dom.js";
import * as icons from "./icons.js";
import { voiceUrl } from "../model/api.js";
import { formatDuration } from "../utils/format.js";

export function screen(...children) {
  return h(
    "main",
    { class: "screen", id: "main", tabindex: "-1" },
    ...children,
  );
}

export const grow = () => h("div", { class: "grow" });

// level 1 for a screen's main heading, 2 when a top bar already has the h1.
export function title(content, size = "", level = 1) {
  return h(`h${level}`, { class: `title ${size}` }, content);
}

export function text(content, className = "") {
  return h("p", { class: `body ${className}` }, content);
}

// A small label. Use tag "h2" when it starts a section of the screen.
export function overline(content, className = "", tag = "p") {
  return h(tag, { class: `overline ${className}` }, content);
}

export function spinner() {
  return h("span", {
    class: "spinner",
    role: "status",
    "aria-label": "Loading",
  });
}

// kind: "primary" | "secondary" | "danger"
export function button(label, onclick, kind = "primary", attrs = {}) {
  return h(
    "button",
    { type: "button", class: `btn btn--${kind}`, onclick, ...attrs },
    label,
  );
}

// Show a spinner in a button while an async action runs.
export async function withBusy(btn, action) {
  const label = btn.textContent;
  btn.disabled = true;
  btn.setAttribute("aria-busy", "true");
  replace(btn, spinner());
  try {
    return await action();
  } finally {
    if (btn.isConnected) {
      btn.disabled = false;
      btn.removeAttribute("aria-busy");
      replace(btn, label);
    }
  }
}

export function linkButton(label, onclick, className = "") {
  return h(
    "button",
    { type: "button", class: `link ${className}`, onclick },
    label,
  );
}

// A labeled text field. Returns the wrapper; read the value from .input.
let fieldCount = 0;
export function field({
  label,
  type = "text",
  value = "",
  autocomplete,
  name,
}) {
  fieldCount += 1;
  const id = `field-${fieldCount}`;
  const input = h("input", {
    id,
    name,
    type,
    value,
    autocomplete,
    class: "field__input",
    "aria-describedby": `${id}-error`,
  });
  const error = h("span", {
    class: "field__error",
    id: `${id}-error`,
    role: "alert",
  });
  const wrapper = h(
    "div",
    { class: "field" },
    h("label", { class: "field__label", for: id }, label),
    input,
    error,
  );
  wrapper.input = input;
  wrapper.setError = (message) => {
    error.textContent = message || "";
    input.toggleAttribute("aria-invalid", Boolean(message));
  };
  return wrapper;
}

// kind: "error" | "offline" | "ok"
export function banner(message, kind = "error", action = null) {
  return h(
    "div",
    {
      class: `banner banner--${kind}`,
      role: kind === "error" ? "alert" : "status",
    },
    h("span", { class: "grow" }, message),
    action,
  );
}

export function topBar(label, onBack, action = null) {
  return h(
    "div",
    { class: "topbar" },
    h(
      "button",
      {
        type: "button",
        class: "topbar__back",
        onclick: onBack,
        "aria-label": "Back",
      },
      icon(icons.BACK),
    ),
    label
      ? h("h1", { class: "topbar__title" }, label)
      : h("span", { class: "grow" }),
    action,
  );
}

const TABS = [
  { name: "home", label: "Home", svg: icons.TAB_HOME },
  { name: "keep", label: "Keepsakes", svg: icons.TAB_KEEP },
  { name: "settings", label: "Settings", svg: icons.TAB_SETTINGS },
];

export function tabBar(active, go) {
  return h(
    "nav",
    { class: "tabbar", "aria-label": "Main" },
    TABS.map((tab) =>
      h(
        "button",
        {
          type: "button",
          class: "tabbar__tab",
          "aria-current": tab.name === active ? "page" : null,
          onclick: () => go(tab.name),
        },
        icon(tab.svg),
        tab.label,
      ),
    ),
  );
}

// Two overlapping circles: the logo-like mark on the first screens.
export function pairMark(withHeart = true) {
  return h(
    "div",
    {
      class: `pair-mark ${withHeart ? "" : "pair-mark--small"}`,
      "aria-hidden": "true",
    },
    h("span", { class: "pair-mark__left" }),
    h("span", { class: "pair-mark__right" }),
    withHeart
      ? h("span", { class: "pair-mark__heart" }, icon(icons.HEART))
      : null,
  );
}

// A bottom sheet over the screen. Escape or a click outside closes it.
export function sheet(onClose, dark, ...children) {
  const panel = h(
    "div",
    { class: "sheet", role: "dialog", "aria-modal": "true" },
    ...children,
  );
  const backdrop = h(
    "div",
    {
      class: `sheet-backdrop ${dark ? "sheet-backdrop--dark" : ""}`,
      onclick: (event) => {
        if (event.target === backdrop) onClose();
      },
      onkeydown: (event) => {
        if (event.key === "Escape") onClose();
      },
    },
    panel,
  );
  requestAnimationFrame(() => {
    const first = panel.querySelector("input, button");
    if (first) first.focus();
  });
  return backdrop;
}

// Segmented choice (like "Now" / "Morning") built as a radio group.
export function segmented(name, options, value, onChange) {
  const group = h("div", {
    class: "segmented",
    role: "radiogroup",
    "aria-label": name,
  });
  const draw = (current) =>
    replace(
      group,
      options.map((option) =>
        h(
          "button",
          {
            type: "button",
            role: "radio",
            class: "segmented__option",
            "aria-checked": String(option.value === current),
            onclick: () => {
              draw(option.value);
              onChange(option.value);
            },
          },
          option.label,
        ),
      ),
    );
  draw(value);
  return group;
}

// ---------- Waveform and voice player ----------

const BAR_COUNT = 32;

// Draw bars for a recording's loudness levels (or a gentle default shape).
export function waveform(levels, progress = 1) {
  const source =
    levels && levels.length
      ? levels
      : Array.from(
          { length: 28 },
          (_, i) => 0.3 + 0.5 * Math.abs(Math.sin(i * 1.7)),
        );
  const bars = Array.from({ length: BAR_COUNT }, (_, i) => {
    const level = source[Math.floor((i / BAR_COUNT) * source.length)] || 0.1;
    return h("span", {
      class: "wave__bar",
      style: `height:${Math.max(3, Math.min(1, level) * 28)}px`,
    });
  });
  const wave = h("div", { class: "wave", "aria-hidden": "true" }, bars);
  wave.setProgress = (value) =>
    bars.forEach((bar, i) =>
      bar.classList.toggle("wave__bar--dim", i / BAR_COUNT > value),
    );
  wave.setProgress(progress);
  return wave;
}

let playing = null;

// Pause whatever is playing (used when leaving a screen).
export function stopAudio() {
  if (playing) playing.pause();
  playing = null;
}

export function voicePlayer({ path, blobUrl, durationMs, levels, onEnded }) {
  let audio = null;
  const toggle = h(
    "button",
    { type: "button", class: "voice__toggle", "aria-label": "Play" },
    icon(icons.PLAY),
  );
  const wave = waveform(levels, 1);
  const status = h("span", { class: "voice__status", "aria-live": "polite" });
  const length = h(
    "span",
    { class: "voice__length" },
    formatDuration(durationMs),
  );

  const show = (state) => {
    toggle.setAttribute("aria-label", state === "playing" ? "Pause" : "Play");
    replace(
      toggle,
      state === "loading"
        ? spinner()
        : icon(state === "playing" ? icons.PAUSE : icons.PLAY),
    );
    status.textContent = state === "error" ? "Couldn't play" : "";
  };

  toggle.addEventListener("click", async () => {
    if (audio && !audio.paused) {
      audio.pause();
      show("idle");
      return;
    }
    try {
      show("loading");
      if (!audio) {
        audio = new Audio(blobUrl || (await voiceUrl(path)));
        audio.addEventListener("timeupdate", () => {
          const total = Number.isFinite(audio.duration)
            ? audio.duration
            : (durationMs || 1000) / 1000;
          wave.setProgress(Math.min(1, audio.currentTime / total));
        });
        audio.addEventListener("ended", () => {
          show("idle");
          wave.setProgress(1);
          if (onEnded) onEnded();
        });
        audio.addEventListener("pause", () => show("idle"));
      }
      if (playing && playing !== audio) playing.pause();
      playing = audio;
      await audio.play();
      show("playing");
    } catch {
      show("error");
    }
  });

  return h("div", { class: "voice" }, toggle, wave, length, status);
}

// ---------- Recorder dial ----------

const DIAL_RADIUS = 81;
const DIAL_CIRCUMFERENCE = 2 * Math.PI * DIAL_RADIUS;

// The round record button with a progress ring. Call .update(recorder) on every change.
export function recorderDial(recorder) {
  const ring = svg("circle", {
    cx: 85,
    cy: 85,
    r: DIAL_RADIUS,
    class: "dial__progress",
    transform: "rotate(-90 85 85)",
    "stroke-dasharray": `0 ${DIAL_CIRCUMFERENCE}`,
  });
  const face = svg(
    "svg",
    { viewBox: "0 0 170 170", class: "dial__ring", "aria-hidden": "true" },
    svg("circle", { cx: 85, cy: 85, r: DIAL_RADIUS, class: "dial__track" }),
    ring,
  );
  const core = h("span", { class: "dial__core" });
  const press = h(
    "button",
    { type: "button", class: "dial__button" },
    face,
    core,
  );
  const time = h("span", { class: "dial__time" });
  const hint = h("span", { class: "dial__hint", "aria-live": "polite" });

  press.addEventListener("click", () => {
    if (recorder.status === "recording") recorder.stop();
    else if (recorder.status === "done") recorder.redo();
    else recorder.start();
  });

  const node = h("div", { class: "dial" }, press, time, hint);
  node.update = (rec) => {
    const recording = rec.status === "recording";
    const done = rec.status === "done" && rec.result;
    const ms = done ? rec.result.durationMs : rec.elapsed;
    ring.setAttribute(
      "stroke-dasharray",
      `${DIAL_CIRCUMFERENCE * Math.min(1, ms / rec.maxMs)} ${DIAL_CIRCUMFERENCE}`,
    );
    core.classList.toggle("dial__core--recording", recording);
    press.setAttribute(
      "aria-label",
      recording ? "Stop recording" : done ? "Record again" : "Start recording",
    );
    time.textContent = `${formatDuration(ms)} / ${formatDuration(rec.maxMs)}`;
    hint.textContent = recording
      ? "Tap to stop"
      : done
        ? "Tap to record again"
        : "Tap to record";
  };
  node.update(recorder);
  return node;
}

// ---------- Doodles ----------

// Turn a stroke's points (0 to 1) into a smooth SVG path in a w x h box.
export function strokePath(points, w, h2) {
  if (!points.length) return "";
  const scaled = points.map(([x, y]) => [x * w, y * h2]);
  const fix = (n) => n.toFixed(1);
  if (scaled.length === 1)
    return `M${fix(scaled[0][0])} ${fix(scaled[0][1])}l0.1 0`;
  let d = `M${fix(scaled[0][0])} ${fix(scaled[0][1])}`;
  for (let i = 1; i < scaled.length - 1; i += 1) {
    const midX = (scaled[i][0] + scaled[i + 1][0]) / 2;
    const midY = (scaled[i][1] + scaled[i + 1][1]) / 2;
    d += ` Q${fix(scaled[i][0])} ${fix(scaled[i][1])} ${fix(midX)} ${fix(midY)}`;
  }
  const last = scaled[scaled.length - 1];
  return `${d} L${fix(last[0])} ${fix(last[1])}`;
}

export function strokeElement(stroke, scale = 1) {
  return svg("path", {
    d: strokePath(stroke.points, 100, 100),
    stroke: stroke.color,
    "stroke-width": (stroke.width || 4) * scale,
    fill: "none",
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "vector-effect": "non-scaling-stroke",
  });
}

export function doodleView(strokes, label, scale = 1) {
  return svg(
    "svg",
    {
      viewBox: "0 0 100 100",
      preserveAspectRatio: "none",
      class: "doodle-view",
      role: "img",
      "aria-label": label,
    },
    ...strokes.map((stroke) => strokeElement(stroke, scale)),
  );
}
