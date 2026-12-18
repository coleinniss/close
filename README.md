# Close

Small gestures for long-distance couples. INST 630 final project, Fall 2026, by Cole Inniss.

Close is a private web app for two people who live far apart. Instead of chat with read receipts, typing dots and "last seen," it offers a few calm gestures:

- **Hearts:** one tap tells your partner you're thinking of them. Hearts tapped while offline are queued and sent when you reconnect.
- **Voice notes:** up to 30 seconds, sent now or timed to arrive at 7:30 am in your partner's time zone.
- **Our page:** a shared drawing page that starts fresh each month.
- **Today's question:** one question a day. Your answer stays sealed until you've both answered or the reveal time passes.
- **Keepsakes:** everything you've shared, grouped by month.

There are no read receipts, streaks or "last seen" times anywhere in the app.

## How to run it

1. Open this folder in VS Code.
2. Right-click `index.html` and choose **Open with Live Server**.
3. Log in with a demo account, or create your own.

No install or build step is needed. The app talks to a hosted Supabase project, so it needs an internet connection.

### Demo accounts

These two accounts are already paired, with a week of sample hearts, a drawing and past answers. Today's question is left unanswered so you can try it.

| Person | Email             | Password        |
| ------ | ----------------- | --------------- |
| Sam    | `sam@close.demo`  | `closedemo2026` |
| Maya   | `maya@close.demo` | `closedemo2026` |

To see both sides, log in as Sam in one browser window and as Maya in a private window. New things show up within 15 seconds.

New accounts must confirm their email before logging in.

## Folder structure

The code follows a model-view-controller split.

```
index.html                 entry page
manifest.webmanifest       lets phones add Close to the Home Screen
css/styles.css             all styles (flexbox and grid, three breakpoints)
fonts/                     Inter and Instrument Serif, with their licenses
images/                    favicon and app icons
js/
  main.js                  starts the app
  config.js                Supabase URL, public key and timing settings
  model/
    api.js                 Supabase client built on fetch and async/await
    state.js               app data and rules (feed, heart queue, keepsakes)
    storage.js             localStorage helpers
  controller/
    app.js                 routing, login guards, polling, browser events
  view/
    dom.js                 helpers for creating DOM and SVG elements
    components.js          buttons, fields, banners, voice player, recorder dial
    icons.js               SVG icons
    screens/               one module per screen
  utils/
    format.js              time zones, durations, months, error messages
    recorder.js            MediaRecorder wrapper with loudness levels
```

## Technologies

- HTML, CSS and JavaScript modules. No framework and no build step.
- [Supabase](https://supabase.com) for accounts, the Postgres database and voice file storage. The app calls its REST API directly with `fetch`.
- Row-level security in the database decides who can see what. For example, a partner's answer is only returned once you've answered or the reveal time has passed.
- Browser APIs: MediaRecorder and Web Audio (voice notes), Pointer Events and SVG (drawing), History API (back button), localStorage (session, drafts, offline queue), Notifications, Clipboard and Web Share.

## Accessibility

- All form fields have labels, and errors are announced and linked to their field.
- Every control is a real button or input, so the whole app works with a keyboard. Sheets close with Escape.
- Focus moves to each new screen's heading, and there is a skip link.
- Text colors meet WCAG AA contrast.
- Animations turn off when the system asks for reduced motion.
- The drawing page needs a pointer (mouse, finger or pen). It has a text description for screen readers.

## Testing

- Ran a scripted browser test (Playwright, Chrome) with two people, covering every feature:
  - sign up and invite;
  - join;
  - hearts, including the offline queue;
  - the sealed question;
  - voice notes;
  - drawing;
  - Keepsakes;
  - Settings;
  - log out and a wrong password.

  The console showed no errors except the expected failed request for the wrong-password test.

- Checked layouts at 320, 390, 768, 1280 and 1600 pixels wide, with no sideways scrolling.
- Formatted with Prettier. ESLint (recommended rules) reports no errors.

## Known issues and next steps

- New items show up by checking every 15 seconds, not instantly.
- Notifications only work while the app is open in a tab.
- Unpairing doesn't delete the couple's voice files from storage yet.
- The drawing page can't be used with a keyboard alone.

## Credits

- Fonts: [Inter](https://rsms.me/inter/) and [Instrument Serif](https://fonts.google.com/specimen/Instrument+Serif), both under the SIL Open Font License (see `fonts/`).
- Backend: [Supabase](https://supabase.com).

## Acknowledgement of AI use

> **Draft. Cole: edit this so it describes exactly what you did and what AI did before you submit.**

Following the ACM policy on generative AI, I acknowledge that I used Claude (Anthropic) in this project:

- **Research:** to search for research articles on long-distance relationships and messaging. I read the sources and chose which findings to use.
- **Planning material:** to draft a persona, user maps and app states, which I revised. I chose the features and made the design decisions.
- **Design:** I designed the screens in Figma.
- **Code:**
  - Claude generated most of the code: the Framer prototype, the Supabase database setup (tables, security rules and functions), and this HTML, CSS and JavaScript version.
  - I reviewed and tested the code, and I can explain how it works.
- **Presentation:** to help draft and format the slides.
