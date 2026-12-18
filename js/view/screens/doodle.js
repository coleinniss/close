// Our page: a drawing surface both partners add to, one page per month.
import * as api from "../../model/api.js";
import { state, partnerName } from "../../model/state.js";
import { load, save } from "../../model/storage.js";
import {
  monthKey,
  monthName,
  makeId,
  friendlyError,
} from "../../utils/format.js";
import { h, svg, replace } from "../dom.js";
import {
  screen,
  grow,
  button,
  linkButton,
  banner,
  topBar,
  strokeElement,
  strokePath,
} from "../components.js";

const INKS = [
  { name: "Ink", color: "#1E1B18" },
  { name: "Clay", color: "#B4533A" },
  { name: "Blue", color: "#4A6FA5" },
];
const MIN_STEP = 0.004; // ignore tiny moves so strokes stay light
const RELOAD_MS = 5000;

function monthStart() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
}

export function doodleScreen(app) {
  const myId = state.me.id;
  let saved = []; // strokes from the database
  let pending = load("pendingStrokes", []); // strokes not saved yet
  let live = null; // the stroke being drawn right now
  let ink = load("ink", INKS[2].color);

  const errorBox = h("div");
  const savedLayer = svg("g");
  const pendingLayer = svg("g");
  const livePath = svg("path", {
    fill: "none",
    "stroke-width": 4,
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "vector-effect": "non-scaling-stroke",
  });
  const surface = svg(
    "svg",
    {
      viewBox: "0 0 100 100",
      preserveAspectRatio: "none",
      class: "doodle-view",
    },
    savedLayer,
    pendingLayer,
    livePath,
  );
  const emptyNote = h(
    "p",
    { class: "board__empty" },
    `A new page for ${monthName(monthKey(new Date().toISOString()))}. Draw anything.`,
  );
  const board = h(
    "div",
    {
      class: "board",
      role: "img",
      "aria-label": `Our page for this month. Draw with a mouse, finger or pen. Your lines are saved for ${partnerName()} to see.`,
    },
    surface,
    emptyNote,
  );
  const legend = h("div", { class: "legend" });
  const doneButton = button("Leave it on our page", finish);

  // ---------- drawing ----------

  // Where the pointer is, as a fraction (0 to 1) of the board.
  function pointFrom(event) {
    const box = board.getBoundingClientRect();
    const round = (n) => Math.round(n * 1000) / 1000;
    return [
      round((event.clientX - box.left) / box.width),
      round((event.clientY - box.top) / box.height),
    ];
  }

  board.addEventListener("pointerdown", (event) => {
    board.setPointerCapture(event.pointerId);
    live = { author: myId, color: ink, width: 4, points: [pointFrom(event)] };
    livePath.setAttribute("stroke", ink);
    drawLive();
  });

  board.addEventListener("pointermove", (event) => {
    if (!live) return;
    const point = pointFrom(event);
    const last = live.points[live.points.length - 1];
    if (Math.hypot(point[0] - last[0], point[1] - last[1]) < MIN_STEP) return;
    live.points.push(point);
    drawLive();
  });

  const endStroke = async () => {
    if (!live) return;
    const stroke = { ...live, id: `tmp-${makeId()}` };
    live = null;
    drawLive();
    pending.push(stroke);
    save("pendingStrokes", pending);
    drawStrokes();
    const ok = await persist(stroke);
    if (ok) {
      pending = pending.filter((s) => s.id !== stroke.id);
      save("pendingStrokes", pending);
    } else {
      showSaveError();
    }
    drawStrokes();
  };
  board.addEventListener("pointerup", endStroke);
  board.addEventListener("pointercancel", endStroke);

  function drawLive() {
    livePath.setAttribute("d", live ? strokePath(live.points, 100, 100) : "");
  }

  function drawStrokes() {
    replace(savedLayer, ...saved.map((s) => strokeElement(s)));
    replace(pendingLayer, ...pending.map((s) => strokeElement(s)));
    emptyNote.hidden = saved.length + pending.length > 0;
    drawLegend();
  }

  // Show each person's most recent ink color.
  function drawLegend() {
    const lastColor = (author) => {
      const mine = saved.filter((s) => s.author === author);
      return mine.length ? mine[mine.length - 1].color : null;
    };
    const entries = [
      { label: "you", color: lastColor(myId) || ink },
      {
        label: partnerName(),
        color: lastColor(state.partner.id) || INKS[1].color,
      },
    ];
    replace(
      legend,
      entries.map((entry) =>
        h(
          "span",
          { class: "legend__item" },
          h("span", {
            class: "legend__swatch",
            style: `background:${entry.color}`,
          }),
          entry.label,
        ),
      ),
    );
  }

  // ---------- saving ----------

  async function persist(stroke) {
    try {
      const row = await api.insert("strokes", {
        couple_id: state.me.couple_id,
        author: myId,
        color: stroke.color,
        width: stroke.width,
        points: stroke.points,
      });
      saved.push(row);
      return true;
    } catch {
      return false;
    }
  }

  function showSaveError() {
    board.classList.add("board--error");
    doneButton.textContent = "Try again";
    replace(
      errorBox,
      banner(
        "Couldn't save your page. Your lines are safe on this device.",
        "error",
        linkButton("Try again", retry, "link--error"),
      ),
    );
  }

  async function retry() {
    const stillPending = [];
    for (const stroke of pending) {
      if (!(await persist(stroke))) stillPending.push(stroke);
    }
    pending = stillPending;
    save("pendingStrokes", pending);
    drawStrokes();
    if (pending.length) return;
    board.classList.remove("board--error");
    doneButton.textContent = "Leave it on our page";
    replace(errorBox);
  }

  async function finish() {
    if (pending.length) {
      await retry();
      return;
    }
    app.toast("Left on our page");
    app.go("home", null, true);
  }

  async function clearMine() {
    try {
      await api.removeRows(
        "strokes",
        `author=eq.${myId}&created_at=gte.${encodeURIComponent(monthStart())}`,
      );
      pending = [];
      save("pendingStrokes", []);
      await reload();
      app.toast("Cleared your lines");
    } catch (error) {
      app.toast(friendlyError(error));
    }
  }

  async function reload() {
    try {
      saved = await api.select(
        "strokes",
        `select=id,author,color,width,points,created_at&created_at=gte.${encodeURIComponent(monthStart())}&order=created_at.asc`,
      );
      drawStrokes();
    } catch {
      // Keep what is on screen; the next reload will try again.
    }
  }

  // ---------- ink picker ----------
  const inkButtons = INKS.map((option) =>
    h("button", {
      type: "button",
      role: "radio",
      class: "ink",
      style: `background:${option.color}`,
      "aria-label": option.name,
      "aria-checked": String(option.color === ink),
      onclick: (event) => {
        ink = option.color;
        save("ink", ink);
        inkButtons.forEach((b) =>
          b.setAttribute("aria-checked", String(b === event.currentTarget)),
        );
        drawLegend();
      },
    }),
  );

  const node = screen(
    topBar(
      "Our page",
      () => app.back(),
      linkButton("Clear mine", clearMine, "link--muted link--sm"),
    ),
    errorBox,
    board,
    legend,
    h(
      "div",
      { class: "inks", role: "radiogroup", "aria-label": "Ink color" },
      inkButtons,
    ),
    grow(),
    doneButton,
  );

  drawStrokes();
  if (pending.length) showSaveError();
  reload();
  const timer = setInterval(reload, RELOAD_MS);
  return { node, cleanup: () => clearInterval(timer) };
}
