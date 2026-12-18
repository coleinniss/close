// Settings: time zone, reveal time, name, notifications, log out and unpair.
import * as api from "../../model/api.js";
import { state, partnerName } from "../../model/state.js";
import { load, save } from "../../model/storage.js";
import {
  cityOf,
  detectTimeZone,
  hourLabel,
  friendlyError,
} from "../../utils/format.js";
import { h, replace } from "../dom.js";
import {
  screen,
  grow,
  title,
  text,
  button,
  withBusy,
  linkButton,
  field,
  tabBar,
  sheet,
} from "../components.js";

const FALLBACK_ZONES = [
  "America/Los_Angeles",
  "America/Denver",
  "America/Chicago",
  "America/New_York",
  "Europe/London",
  "Europe/Lisbon",
  "Europe/Paris",
  "Asia/Tokyo",
  "Australia/Sydney",
  "UTC",
];

function allTimeZones() {
  try {
    return Intl.supportedValuesOf("timeZone");
  } catch {
    return FALLBACK_ZONES;
  }
}

export function settingsScreen(app) {
  const body = h("div", { class: "stack stack--lg" });
  let openSheet = null;

  async function saveProfile(patch) {
    try {
      await api.update("profiles", `id=eq.${state.me.id}`, patch);
      await app.reload();
      app.toast("Saved");
    } catch (error) {
      app.toast(friendlyError(error));
    }
  }

  async function saveRevealHour(hour) {
    try {
      await api.update("couples", `id=eq.${state.couple.id}`, {
        reveal_hour: hour,
      });
      await app.reload();
      app.toast("Saved for both of you");
    } catch (error) {
      app.toast(friendlyError(error));
    }
  }

  function closeSheet() {
    if (openSheet) openSheet.remove();
    openSheet = null;
  }

  function showSheet(...children) {
    closeSheet();
    openSheet = sheet(closeSheet, false, ...children);
    node.append(openSheet);
  }

  function editName() {
    const nameField = field({
      label: "What your partner calls you",
      value: state.me.name || "",
      autocomplete: "given-name",
    });
    const saveButton = button("Save", async () => {
      const name = nameField.input.value.trim();
      if (!name) {
        nameField.setError("Add a name.");
        return;
      }
      closeSheet();
      await saveProfile({ name });
    });
    showSheet(
      title("Your name", "title--md", 2),
      nameField,
      saveButton,
      button("Cancel", closeSheet, "secondary"),
    );
  }

  function confirmUnpair() {
    const unpairButton = button(
      "Unpair and delete",
      async () => {
        await withBusy(unpairButton, async () => {
          try {
            await api.rpc("unpair");
            save("inviteCode", "");
            closeSheet();
            await app.reload();
            app.go("invite", null, true);
          } catch (error) {
            app.toast(friendlyError(error));
          }
        });
      },
      "danger",
    );
    showSheet(
      title(`Unpair from ${partnerName()}?`, "title--md", 2),
      text(
        "This deletes your shared space and everything in it, for both of you. It can't be undone.",
        "body--center",
      ),
      button("Keep our space", closeSheet),
      unpairButton,
    );
  }

  async function toggleNotify(toggle) {
    if (load("notify", false)) {
      save("notify", false);
      toggle.setAttribute("aria-checked", "false");
      return;
    }
    if (!("Notification" in window)) {
      app.toast("This browser can't show notifications");
      return;
    }
    const permission = await Notification.requestPermission();
    if (permission === "granted") {
      save("notify", true);
      toggle.setAttribute("aria-checked", "true");
      app.toast("We'll nudge you gently, never with counts");
    } else {
      app.toast("Notifications are blocked in your browser settings");
    }
  }

  // A row with a label and a native <select>, styled to look like a list row.
  function selectRow(label, id, value, options, onChange) {
    const select = h(
      "select",
      {
        id,
        class: "row__select",
        onchange: (event) => onChange(event.target.value),
      },
      options.map((option) =>
        h("option", { value: option.value }, option.label),
      ),
    );
    select.value = value;
    return h(
      "div",
      { class: "row" },
      h("label", { for: id, class: "row__label" }, label),
      select,
    );
  }

  function actionRow(label, onclick, extraClass = "") {
    return h(
      "button",
      { type: "button", class: `row row--button ${extraClass}`, onclick },
      h("span", { class: "row__label" }, label),
      h("span", { class: "row__value", "aria-hidden": "true" }, "›"),
    );
  }

  function draw() {
    const timeZone = state.me.time_zone || "UTC";
    const zones = allTimeZones();
    if (!zones.includes(timeZone)) zones.unshift(timeZone);
    const revealHour = state.couple ? state.couple.reveal_hour : 21;
    const deviceZone = detectTimeZone();

    const notifyToggle = h(
      "button",
      {
        type: "button",
        role: "switch",
        class: "row row--button",
        "aria-checked": String(load("notify", false)),
        onclick: (event) => toggleNotify(event.currentTarget),
      },
      h("span", { class: "row__label" }, "Gentle notifications"),
      h(
        "span",
        { class: "switch", "aria-hidden": "true" },
        h("span", { class: "switch__knob" }),
      ),
    );

    replace(
      body,
      h(
        "section",
        { class: "group", "aria-labelledby": "group-space" },
        h("h2", { class: "overline", id: "group-space" }, "Your space"),
        h(
          "div",
          { class: "group__rows" },
          selectRow(
            "Time zone",
            "setting-zone",
            timeZone,
            zones.map((zone) => ({
              value: zone,
              label: zone.replace(/_/g, " "),
            })),
            (zone) => saveProfile({ time_zone: zone }),
          ),
          selectRow(
            "Question reveal time",
            "setting-reveal",
            String(revealHour),
            Array.from({ length: 24 }, (_, hour) => ({
              value: String(hour),
              label: hourLabel(hour),
            })),
            (hour) => saveRevealHour(Number(hour)),
          ),
          h(
            "button",
            { type: "button", class: "row row--button", onclick: editName },
            h("span", { class: "row__label" }, "Display name"),
            h(
              "span",
              { class: "row__value" },
              `${state.me.name || "Add a name"} ›`,
            ),
          ),
        ),
        timeZone !== deviceZone
          ? h(
              "p",
              { class: "body body--xs" },
              `This device is in ${cityOf(deviceZone)}. `,
              linkButton(
                "Use it",
                () => saveProfile({ time_zone: deviceZone }),
                "link--sm",
              ),
            )
          : null,
      ),
      h(
        "section",
        { class: "group", "aria-labelledby": "group-device" },
        h("h2", { class: "overline", id: "group-device" }, "This device"),
        h(
          "div",
          { class: "group__rows" },
          notifyToggle,
          actionRow("Install and mic help", () =>
            app.go("install", { fromSettings: true }),
          ),
        ),
      ),
      h(
        "section",
        { class: "group", "aria-labelledby": "group-account" },
        h("h2", { class: "overline", id: "group-account" }, "Account"),
        h(
          "div",
          { class: "group__rows" },
          actionRow("Log out", app.logout),
          actionRow("Unpair", confirmUnpair, "row--danger"),
        ),
        text(
          "Unpairing deletes your shared space for both of you.",
          "body--xs",
        ),
      ),
    );
  }

  const node = screen(
    title("Settings"),
    body,
    grow(),
    tabBar("settings", app.go),
  );
  draw();
  // Redraw after background refreshes, but not while someone is using a control.
  const update = () => {
    if (!openSheet && !body.contains(document.activeElement)) draw();
  };
  return { node, update };
}
