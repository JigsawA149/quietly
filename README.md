# Quietly.

A calm, private space to return to yourself. A free, open-source focus dashboard:
clock, daily intention, focus timer, habits, tasks, a gentle plan for the day,
a brain-dump, ambient sounds and a library of quiet backgrounds.

Everything stays in your browser. There is no account, no server and no tracking.

Made by Jigyasa Ahuja.

**Try it live: https://quietly-focus.pages.dev**

![Quietly main page](docs/screenshots/home.jpg)

| | |
|---|---|
| ![Atmosphere Studio](docs/screenshots/atmosphere-studio.jpg) | ![Sound mixer](docs/screenshots/sound-bar.jpg) |

## Features

- Focus timer (25 / 5 / 15 minutes, adjustable) that keeps running while you use the rest of the app,
  with a gentle chime when it ends (and an optional desktop notification)
- Daily intention, habits that reset each day, tasks, brain dump
- Tasks for any day: a "Plan ahead" window with a week strip and a date picker. Unfinished tasks
  carry over to today with a small "carried over" note, and future tasks stay out of the way
  until their day. Tap the arrow on a task, then a day, to move it
- A gentle plan for the day with editable blocks (any minute) and an optional reminder on each
  block: a bell turns on a notification and a short alarm sound at that time, every day.
  Reminders only ring while Quietly is open, in a tab or as the installed app
- Sound mixer: synthesised rain, brown noise and forest, plus nine real recordings,
  four instrumental Christmas carols, and your own audio files (kept in your browser only). A button saves all the recordings
  on your device so they keep playing without internet
- A small round sound button in the corner (animated bars while sound plays) with play/pause
  and an overall volume; open the full mixer when you want more
- A calm Stats window: focus minutes and habits for the last seven days, your current streaks and a
  total, kept only on your device and easy to clear
- A short "How Quietly works" note explaining that nothing leaves your device
- Save and restore a backup file of your data (in the About window), to keep it safe or move devices
- A one-time "What's new" window after major updates (it remembers on your device that you have seen it;
  new visitors do not see it)
- 13 colour themes (five of them light: Warm Paper, Oat Milk, Blush, Sky, Matcha), 19 background photos and eight slowly moving scenes (aurora, fireflies, rain, snow, embers, and three Christmas ones: fairy lights, Christmas Eve, festive glow);
  the background picker has a category menu on the side and remembers the category you were last in;
  the "Auto" theme adapts the colours to the background. Moving scenes pause when the tab is hidden and
  stay still if your system asks for reduced motion
- Seven languages: English, Español, Français, Deutsch, Português, Italiano, हिन्दी
- 12-hour or 24-hour clock: each language starts with its usual format, and you can choose either one at the
  bottom of the language menu (your choice is remembered)
- Clock mode (press C, or click the big clock): just the time and date over your background, like a desk clock,
  with a small focus timer if one is running and an optional "keep screen awake" switch
- An Atmosphere (cloud) button in the top bar with switches for gentle falling snow and fog. Both are off until you
  choose them. With fog on, the window slowly fogs up after a few quiet minutes; wipe it clear with your cursor, or
  shake the mouse to clear it all. The fog stays away in clock mode and on the focus screen, and the two effects can stack
- Installable as an app, and works offline

## Keyboard shortcuts

| Key | What it does |
|---|---|
| Space | Start the focus timer, or open it if it is already running. Inside the timer window: pause or resume |
| + / - | Make the timer longer or shorter by a minute (only while it is paused) |
| 1 / 2 / 3 | Switch between Focus, Short break and Long break (only while the timer is stopped or paused) |
| R | Reset the focus timer (when the timer window is open) |
| B | Open or close the Atmosphere Studio (backgrounds) |
| T | Open or close the Theme Studio |
| S | Open or close your Stats (focus time this week, streak) |
| M | Pause or resume your sounds (brings back the same mix) |
| N | Show or hide the full sound mixer |
| F | Enter or leave fullscreen |
| C | Clock mode: only the time, full screen. Press M there to pause or play music; any other key or click brings everything back |
| Esc | Close any open window (a running timer keeps running) |

The shortcuts do not trigger while you are typing in a box. In fullscreen, the browser uses
the first Esc press to leave fullscreen, so press Esc again to close a window.

## Run it on your computer

You need [Node.js](https://nodejs.org) (version 18 or newer).

```bash
npm install
npm run dev
```

Open the address it prints (usually http://localhost:5173).

## Build and host it yourself

```bash
npm run build
```

This creates a `dist` folder. Upload the contents of `dist` to any static host
(GitHub Pages, Netlify, Cloudflare Pages, your own server). To try the build locally:

```bash
npm run preview
```

Notes for hosting:

- Serve it from the **root** of a domain or subdomain (for example `https://quietly.example.com/`).
  Hosting in a sub-folder needs the paths in `public/manifest.webmanifest`, `public/sw.js`
  and `index.html` changed.
- It must be served over HTTPS (localhost is fine for testing) for install and offline to work.

## Install it as an app

Open the live site, then use the install icon in Chrome's address bar, or
"Add to Home Screen" on iPhone. Install first, then use only the app, because each
device and browser keeps its own separate, private copy of your data.

## Your data

Tasks, notes, settings and your own sounds are saved in your browser (localStorage and IndexedDB).
They are tied to the exact address you use, so `localhost:5173` and your hosted site are separate.
Clearing "site data" in your browser deletes them.

To keep a copy or move to another device, open **About** (the link at the bottom of the page) and use
**Save a backup** and **Restore a backup**. The backup is a small `.json` file with your tasks, habits, notes and
settings. Sounds you added yourself are not included, and restoring replaces what is on that device.

## Adding or fixing a translation

All text lives in `src/i18n.js`. Each language is one block of lines like
`'tasks.title': 'Clear the clutter'`. Copy the English block, translate the right-hand side,
and keep any `{placeholders}` exactly as they are. The translations were written by an AI
assistant and have not all been reviewed by native speakers, so corrections are very welcome.

## Credits and licences

- Code: MIT, copyright Jigyasa Ahuja, see [LICENSE](LICENSE).
- Background photos: see `public/backgrounds/CREDITS.txt` (Unsplash and Pexels, free to use and redistribute).
- Sound recordings: see `public/sounds/CREDITS.txt` (Pixabay Content Licence, CC BY 3.0 and CC BY 4.0). Christmas music by Kevin MacLeod (incompetech.com) and Alexander Nakarada (creatorchords.com), found via chosic.com.
- Fonts: DM Sans and Playfair Display (SIL Open Font License) via Fontsource.
