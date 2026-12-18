// The screens before a couple is paired: landing, account, join, invite, install.
import * as api from "../../model/api.js";
import { state, loadPeople, partnerName } from "../../model/state.js";
import { load, save } from "../../model/storage.js";
import { cityOf, detectTimeZone, friendlyError } from "../../utils/format.js";
import { h, replace } from "../dom.js";
import {
  screen,
  grow,
  title,
  text,
  overline,
  button,
  withBusy,
  linkButton,
  field,
  banner,
  topBar,
  pairMark,
} from "../components.js";

const EMAIL_PATTERN = /^\S+@\S+\.\S+$/;

// ---------------- Landing ----------------
export function landingScreen(app) {
  const node = screen(
    pairMark(),
    title("A small way to stay close.", "title--xl"),
    text(
      "One private space for the two of you. Send a heart, a voice note or a doodle, and answer one question a day. No feeds, no read receipts.",
    ),
    grow(),
    h(
      "div",
      { class: "stack" },
      button("Create an account", () => app.go("auth", { mode: "signup" })),
      button(
        "I already have an account",
        () => app.go("auth", { mode: "login" }),
        "secondary",
      ),
    ),
  );
  node.classList.add("screen--landing");
  return { node };
}

// ---------------- Sign up / Log in ----------------
export function authScreen(app, params) {
  let mode = params.mode === "login" ? "login" : "signup";
  const node = screen();

  function draw() {
    const signup = mode === "signup";
    const nameField = field({
      label: "Your name",
      name: "name",
      autocomplete: "given-name",
    });
    const emailField = field({
      label: "Email",
      name: "email",
      type: "email",
      autocomplete: "email",
    });
    const passwordField = field({
      label: "Password (at least 8 characters)",
      name: "password",
      type: "password",
      autocomplete: signup ? "new-password" : "current-password",
    });
    const formError = h("div", { class: "form-error" });
    const submitButton = h(
      "button",
      { type: "submit", class: "btn btn--primary" },
      signup ? "Continue" : "Log in",
    );

    // Check the fields and return an object of problems (empty if all good).
    function validate() {
      const problems = {};
      if (signup && !nameField.input.value.trim())
        problems.name = "Add the name your partner calls you.";
      if (!EMAIL_PATTERN.test(emailField.input.value.trim()))
        problems.email = "Enter a valid email.";
      if (passwordField.input.value.length < 8)
        problems.password = "Use at least 8 characters.";
      nameField.setError(problems.name);
      emailField.setError(problems.email);
      passwordField.setError(problems.password);
      return problems;
    }

    async function submit(event) {
      event.preventDefault();
      replace(formError);
      const problems = validate();
      if (Object.keys(problems).length) {
        node.querySelector("[aria-invalid]").focus();
        return;
      }
      const email = emailField.input.value.trim();
      const password = passwordField.input.value;
      await withBusy(submitButton, async () => {
        try {
          if (signup) {
            const result = await api.signUp(
              email,
              password,
              nameField.input.value.trim(),
              detectTimeZone(),
            );
            if (result.needsConfirm) {
              showConfirm(email);
              return;
            }
          } else {
            await api.signIn(email, password);
          }
          await app.onAuthed();
        } catch (error) {
          replace(formError, banner(friendlyError(error)));
        }
      });
    }

    async function forgot() {
      const email = emailField.input.value.trim();
      if (!EMAIL_PATTERN.test(email)) {
        emailField.setError("Enter your email first.");
        emailField.input.focus();
        return;
      }
      try {
        await api.resetPassword(email);
        app.toast("Check your email for a reset link");
      } catch (error) {
        replace(formError, banner(friendlyError(error)));
      }
    }

    const form = h(
      "form",
      { class: "form", novalidate: true, onsubmit: submit },
      formError,
      signup ? nameField : null,
      emailField,
      passwordField,
      signup ? null : linkButton("Forgot password?", forgot, "link--start"),
      h("div", { class: "grow" }),
      submitButton,
    );

    replace(
      node,
      topBar("", () => app.back()),
      title(signup ? "Create your account" : "Welcome back"),
      form,
      h(
        "p",
        { class: "body body--center" },
        signup ? "Already have an account? " : "New here? ",
        linkButton(
          signup ? "Log in" : "Create an account",
          () => {
            mode = signup ? "login" : "signup";
            draw();
          },
          "link--ink",
        ),
      ),
    );
  }

  function showConfirm(email) {
    replace(
      node,
      topBar("", draw),
      title("Check your email"),
      text(
        `We sent a link to ${email}. Open it to confirm your account, then come back here and log in.`,
      ),
      grow(),
      button("I've confirmed, log in", () => {
        mode = "login";
        draw();
      }),
    );
  }

  draw();
  return { node };
}

// ---------------- Join from an invite link ----------------
export function joinScreen(app, params) {
  const code = params.code || app.pendingJoin;
  const node = screen(pairMark(false), text("Opening your invite…"));

  function startOwn() {
    app.clearJoin();
    if (state.session) app.route();
    else app.go("landing", null, true);
  }

  function draw(info, errorMessage) {
    const who = info.inviter || "your partner";
    if (!info.valid) {
      replace(
        node,
        pairMark(false),
        title("This invite has expired"),
        text(
          errorMessage && !/expired/.test(errorMessage)
            ? errorMessage
            : `Invite links work once and only for 24 hours. Ask ${who} to send you a new one from their Invite screen.`,
        ),
        grow(),
        button("Start my own space instead", startOwn, "secondary"),
      );
      return;
    }
    const errorBox = h("div", {}, errorMessage ? banner(errorMessage) : null);
    const joinButton = button(`Join ${who}'s space`, async () => {
      if (!state.session) {
        app.go("auth", { mode: "signup" });
        return;
      }
      await withBusy(joinButton, async () => {
        try {
          await app.joinNow(code);
        } catch (error) {
          replace(errorBox, banner(friendlyError(error)));
        }
      });
    });
    replace(
      node,
      pairMark(false),
      title(`${who} invited you to Close`),
      text(
        "A private space for just the two of you: hearts, voice notes, a shared page and one question a day.",
      ),
      errorBox,
      grow(),
      joinButton,
      state.session
        ? null
        : button(
            "I already have an account",
            () => app.go("auth", { mode: "login" }),
            "secondary",
          ),
    );
  }

  api
    .rpc("invite_info", { p_code: code })
    .then((rows) =>
      draw(rows && rows[0] ? rows[0] : { valid: false }, params.error),
    )
    .catch((error) => draw({ valid: false }, friendlyError(error)));

  return { node };
}

// ---------------- Invite your partner ----------------
const INVITE_LIFETIME_MS = 23 * 3600 * 1000;

export function inviteScreen(app) {
  let code = load("inviteCode", "");
  const madeAt = load("inviteMade", 0);
  const timeZone = (state.me && state.me.time_zone) || detectTimeZone();
  const errorBox = h("div");
  const linkText = h(
    "span",
    { class: "invite-link__url" },
    "Making your link…",
  );
  const copyButton = h(
    "button",
    {
      type: "button",
      class: "invite-link",
      disabled: true,
      "aria-label": "Copy invite link",
    },
    linkText,
    h("span", { class: "invite-link__action" }, "Copy"),
  );
  const shareButton = button("Share link", share, "primary", {
    disabled: true,
  });
  const initial = ((state.me && state.me.name) || "?")
    .slice(0, 1)
    .toUpperCase();

  const inviteUrl = () => `${app.baseUrl}?join=${code}`;

  function showCode() {
    linkText.textContent = inviteUrl().replace(/^https?:\/\//, "");
    copyButton.disabled = false;
    shareButton.disabled = false;
  }

  async function makeCode() {
    replace(errorBox);
    try {
      code = await api.rpc("create_space");
      save("inviteCode", code);
      save("inviteMade", Date.now());
      showCode();
      await loadPeople();
    } catch (error) {
      replace(
        errorBox,
        banner(
          friendlyError(error),
          "error",
          linkButton("Retry", makeCode, "link--error"),
        ),
      );
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(inviteUrl());
      app.toast("Link copied");
    } catch {
      app.toast("Couldn't copy. Select the link and copy it instead");
    }
  }

  async function share() {
    if (navigator.share) {
      try {
        await navigator.share({
          title: "Close",
          text: `${(state.me && state.me.name) || "I"} made us a little space on Close.`,
          url: inviteUrl(),
        });
      } catch {
        // The person closed the share sheet; nothing else to do.
      }
      return;
    }
    copy();
  }

  copyButton.addEventListener("click", copy);

  const node = screen(
    title("Invite your partner"),
    text("This space is for the two of you. Send this link to one person."),
    h(
      "div",
      { class: "invite-pair", "aria-hidden": "true" },
      h("span", { class: "invite-pair__me" }, initial),
      h("span", { class: "invite-pair__them" }, "?"),
    ),
    errorBox,
    copyButton,
    shareButton,
    h(
      "div",
      { class: "info-row" },
      h("span", {}, "Your time zone"),
      h(
        "strong",
        {},
        `${cityOf(timeZone)}${timeZone === detectTimeZone() ? " (auto)" : ""}`,
      ),
    ),
    h(
      "p",
      { class: "body body--sm" },
      "The link works once and expires after 24 hours. ",
      linkButton("Make a new link", makeCode, "link--sm"),
    ),
    grow(),
    h(
      "p",
      { class: "waiting", "aria-live": "polite" },
      h("span", { class: "waiting__dot", "aria-hidden": "true" }),
      "Waiting for your partner to open the link",
    ),
    linkButton("Log out", app.logout, "link--muted link--center"),
  );

  if (!code || Date.now() - madeAt > INVITE_LIFETIME_MS) makeCode();
  else showCode();

  // Check every 4 seconds whether the partner has joined.
  const timer = setInterval(async () => {
    await loadPeople().catch(() => null);
    if (state.partner) {
      clearInterval(timer);
      save("inviteCode", "");
      app.toast(`${partnerName()} joined`);
      app.startPolling();
      app.go(load("installSeen", false) ? "home" : "install", null, true);
    }
  }, 4000);

  return { node, cleanup: () => clearInterval(timer) };
}

// ---------------- Add to Home Screen ----------------
let installPrompt = null;
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  installPrompt = event;
});

export function installScreen(app, params) {
  const fromSettings = Boolean(params.fromSettings);
  const iphone = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const steps = iphone
    ? [
        "Open this page in Safari.",
        "Tap the Share button at the bottom of the screen.",
        "Choose Add to Home Screen, then Add.",
      ]
    : [
        "Open this page in Chrome.",
        "Open the ⋮ menu in the top corner.",
        "Choose Add to Home screen or Install app.",
      ];

  const done = () => {
    save("installSeen", true);
    if (fromSettings) app.back();
    else app.go("home", null, true);
  };

  const node = screen(
    fromSettings ? topBar("Install and mic help", () => app.back()) : null,
    title("Keep Close on your Home Screen", "", fromSettings ? 2 : 1),
    text(
      "It opens like an app, full screen, one tap away. Nothing to download from a store.",
    ),
    h(
      "ol",
      { class: "steps" },
      steps.map((step) => h("li", {}, step)),
    ),
    overline("Microphone", "", "h2"),
    text(
      "Voice notes need your microphone. If you said no by accident, open your browser's site settings for this page and allow the microphone.",
      "body--sm",
    ),
    grow(),
    installPrompt
      ? button("Install Close", async () => {
          installPrompt.prompt();
          await installPrompt.userChoice.catch(() => null);
          installPrompt = null;
          done();
        })
      : null,
    button(
      fromSettings ? "Done" : "I've added it",
      done,
      installPrompt ? "secondary" : "primary",
    ),
    fromSettings ? null : button("Maybe later", done, "secondary"),
  );
  return { node };
}
