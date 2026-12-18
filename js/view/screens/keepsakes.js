// Keepsakes: everything you've shared, grouped by month, and a page for each month.
import {
  state,
  partnerName,
  loadArchive,
  groupByMonth,
  monthSummary,
  answersByDay,
} from "../../model/state.js";
import {
  monthName,
  shortDate,
  formatDuration,
  friendlyError,
} from "../../utils/format.js";
import { h, icon, replace } from "../dom.js";
import * as icons from "../icons.js";
import {
  screen,
  grow,
  title,
  text,
  overline,
  banner,
  spinner,
  topBar,
  tabBar,
  doodleView,
  voicePlayer,
} from "../components.js";
import { answerCard } from "./ritual.js";

const WEEK_MS = 7 * 24 * 3600 * 1000;
const MAX_WEEK_HEARTS = 28;

// Load the archive into `box`, then call draw(archive) to fill it.
function withArchive(box, draw) {
  replace(box, spinner());
  loadArchive()
    .then((archive) => draw(archive))
    .catch((error) => replace(box, banner(friendlyError(error))));
}

export function keepsakesScreen(app) {
  const content = h("div", { class: "stack stack--lg" });

  function draw(archive) {
    const now = Date.now();
    // This week's hearts, oldest first, as a small scatter of shapes. No counts.
    const weekHearts = archive.items
      .filter(
        (i) => i.kind === "heart" && now - new Date(i.deliver_at) < WEEK_MS,
      )
      .reverse()
      .slice(-MAX_WEEK_HEARTS);
    const months = groupByMonth(archive);

    const heartsCard = h(
      "section",
      { class: "card card--blush", "aria-labelledby": "week-heading" },
      h(
        "h2",
        { class: "overline overline--clay", id: "week-heading" },
        "This week, between you",
      ),
      weekHearts.length
        ? h(
            "div",
            {
              class: "week-hearts",
              role: "img",
              "aria-label": "Hearts sent this week",
            },
            weekHearts.map((heart, i) =>
              h(
                "span",
                {
                  class: `week-hearts__heart ${heart.sender === state.me.id ? "week-hearts__heart--mine" : ""}`,
                  style: `transform:translateY(${(i % 3) * 4 - 4}px)`,
                },
                icon(icons.HEART),
              ),
            ),
          )
        : text("No hearts yet this week.", "body--sm"),
      weekHearts.length
        ? h(
            "p",
            { class: "body body--xs legend" },
            h(
              "span",
              { class: "legend__item" },
              h("span", { class: "legend__swatch legend__swatch--clay" }),
              `from ${partnerName()}`,
            ),
            h(
              "span",
              { class: "legend__item" },
              h("span", { class: "legend__swatch legend__swatch--quiet" }),
              "from you",
            ),
          )
        : null,
    );

    const monthList = months.length
      ? h(
          "ul",
          { class: "month-list" },
          months.map((group, index) =>
            h("li", {}, monthTile(group, index === 0)),
          ),
        )
      : text(
          "Nothing kept yet. Doodles, voice notes and answers collect here, a page for each month.",
        );

    replace(content, heartsCard, monthList);
  }

  // The newest month is a large tile with its doodle; older months are simple rows.
  function monthTile(group, featured) {
    const open = () => app.go("month", { key: group.key });
    if (!featured) {
      return h(
        "button",
        { type: "button", class: "month-row", onclick: open },
        h("span", { class: "month-row__name" }, monthName(group.key)),
        h("span", { class: "month-row__open" }, "open ›"),
      );
    }
    return h(
      "button",
      { type: "button", class: "month-tile", onclick: open },
      h(
        "span",
        { class: "month-tile__head" },
        h("span", { class: "month-tile__name" }, monthName(group.key)),
        h("span", { class: "month-row__open" }, "open ›"),
      ),
      group.strokes.length
        ? h(
            "span",
            { class: "month-tile__doodle" },
            doodleView(
              group.strokes,
              `Your doodle page for ${monthName(group.key)}`,
              0.6,
            ),
          )
        : null,
      h(
        "span",
        { class: "card__meta" },
        monthSummary(group) || "Nothing yet this month",
      ),
    );
  }

  const node = screen(
    title("Keepsakes"),
    content,
    grow(),
    tabBar("keep", app.go),
  );
  withArchive(content, draw);
  return { node };
}

export function monthScreen(app, params) {
  const content = h("div", { class: "stack stack--lg" });
  const who = partnerName();

  function section(heading, ...children) {
    return h(
      "section",
      { class: "stack" },
      overline(heading, "", "h2"),
      ...children,
    );
  }

  function draw(archive) {
    const group = groupByMonth(archive).find((g) => g.key === params.key);
    if (!group) {
      replace(content, text("Nothing saved for this month."));
      return;
    }
    const days = answersByDay(group.answers);
    replace(
      content,
      group.strokes.length
        ? section(
            "Our page",
            h(
              "div",
              { class: "month-doodle" },
              doodleView(
                group.strokes,
                `Your doodle page for ${monthName(group.key)}`,
              ),
            ),
          )
        : null,
      group.voices.length
        ? section(
            "Voice notes",
            group.voices.map((voice) =>
              h(
                "div",
                {
                  class: `voice-card ${voice.sender === state.me.id ? "" : "voice-card--partner"}`,
                },
                h(
                  "p",
                  { class: "voice-card__head" },
                  voice.sender === state.me.id ? "From you" : `From ${who}`,
                  h(
                    "span",
                    { class: "voice-card__meta" },
                    `${shortDate(voice.deliver_at)} · ${formatDuration(voice.duration_ms)}`,
                  ),
                ),
                voicePlayer({
                  path: voice.audio_path,
                  durationMs: voice.duration_ms,
                }),
              ),
            ),
          )
        : null,
      Object.keys(days).length
        ? section(
            "Daily questions",
            Object.entries(days).map(([day, answers]) => dayCard(day, answers)),
          )
        : null,
      group.hearts
        ? text(
            `${group.hearts} heart${group.hearts > 1 ? "s" : ""} sent between you this month.`,
            "body--sm",
          )
        : null,
    );
  }

  // A question from one day. The answers open and close with a disclosure button.
  function dayCard(day, answers) {
    const panelId = `answers-${day}`;
    const panel = h(
      "div",
      { class: "stack", id: panelId, hidden: true },
      answerCard(
        "You",
        answers.find((a) => a.author === state.me.id),
      ),
      answerCard(
        who,
        answers.find((a) => a.author !== state.me.id),
        "partner",
      ),
    );
    const status = h("span", {}, "tap to read");
    const toggle = h(
      "button",
      {
        type: "button",
        class: "day-card__toggle",
        "aria-expanded": "false",
        "aria-controls": panelId,
        onclick: () => {
          const opening = panel.hidden;
          panel.hidden = !opening;
          toggle.setAttribute("aria-expanded", String(opening));
          status.textContent = opening ? "hide" : "tap to read";
        },
      },
      h("span", { class: "day-card__question" }, answers[0].question),
      h(
        "span",
        { class: "card__meta" },
        `${shortDate(`${day}T12:00:00`)} · ${answers.length > 1 ? "you both answered" : "one answer"} · `,
        status,
      ),
    );
    return h("div", { class: "day-card" }, toggle, panel);
  }

  const node = screen(
    topBar(monthName(params.key), () => app.back()),
    content,
  );
  withArchive(content, draw);
  return { node };
}
