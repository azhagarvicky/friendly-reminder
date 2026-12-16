# Friendly Reminder

A calm day planner for the working day, with a virtual pet called **Pip** who hops
over in person to remind you to drink water, stand up, rest your eyes, take your
medicine and log off on time.

Plain HTML, CSS and JavaScript. No build step, no dependencies, no back end.

> **New here?** [HOW-IT-WORKS.md](HOW-IT-WORKS.md) explains the whole thing in
> plain language — the data model, the reminder engine, the security choices
> and what `localhost` actually is — with no assumed JavaScript knowledge.

---

## Running it

Open `index.html` in a browser. That is the whole installation.

For local development with a server (needed if you want to test notifications,
which some browsers only allow on `http://localhost` or HTTPS):

```bash
python3 -m http.server 8731
```

Then visit <http://localhost:8731>.

## Hosting it for your team

Copy the whole folder to any static host — an intranet share, a SharePoint
document library, an S3 bucket, GitHub Pages, Netlify. There is nothing to
configure and nothing to keep patched.

For reminders to be allowed to show desktop notifications, serve it over
**HTTPS** (or `localhost`). Everything else works over plain HTTP, and from a
`file://` path too.

## Deploying it

`.github/workflows/azure-static-web-apps.yml` publishes the site to **Azure
Static Web Apps** on every push to `main`. It needs one thing that is not in
this repository, and cannot be:

1. In the Azure portal, create a **Static Web App**. Choose the **Free** plan,
   and when it asks about deployment source pick **Other** rather than GitHub —
   the workflow here does that job.
2. Copy its **deployment token** (Overview -> Manage deployment token).
3. In this repository: **Settings -> Secrets and variables -> Actions -> New
   repository secret**, named exactly `AZURE_STATIC_WEB_APPS_API_TOKEN`.

Until that secret exists the workflow runs and fails at the deploy step. That
is expected, and nothing is published in the meantime.

The repository can stay **private** throughout. This is the main reason to use
Azure here rather than GitHub Pages, which on the free plan only serves public
repositories.

`staticwebapp.config.json` sets the serving rules: `sw.js` is never cached, so
a new version reaches people on their next visit; the icons are cached for a
week; `.webmanifest` is served with the right MIME type; and a few security
headers are added, including `X-Frame-Options: DENY`, which does the job
`frame-ancestors` cannot do from a `<meta>` tag.

### Other ways to host it

Any static host works, with no code changes: SharePoint, an intranet web
server, an S3 bucket, Netlify. **Prefer HTTPS** — browsers only allow service
workers and notifications on a secure origin, so plain HTTP costs you offline
mode and desktop notifications.

## The files

| Path | What it is |
| --- | --- |
| `index.html` | The landing page — what Friendly Reminder is, how Pip works, privacy, FAQ |
| `app.html` | The app itself: seven pages, the setup gate, the lock screen, the dialogs and Pip's dock |
| `assets/css/base.css` | Design tokens (colour, type, radius, shadow) and shared primitives |
| `assets/css/site.css` | Landing page only |
| `assets/css/app.css` | The app shell, pond, lists, Pip and the reminder card |
| `assets/js/store.js` | State, persistence, the daily roll-over, export and import |
| `assets/js/reminders.js` | The reminder engine: what is due, what is next, the queue |
| `assets/js/pet.js` | Pip — the drawing, the moods, the speech bubble, the reminder card |
| `assets/js/app.js` | Pages, lists, dialogs, settings, everything wired together |
| `assets/js/site.js` | The landing page's demo panel |
| `assets/js/pwa.js` | Service worker registration and the install button |
| `sw.js` | Offline cache. **Bump `CACHE` whenever you change a shell file** |
| `manifest.webmanifest` | App name, icons, colours, shortcuts |
| `assets/icons/` | App icons, generated at 192, 512, maskable and Apple sizes |
| `.claude/launch.json` | Dev server config for the preview pane |

## Installing it as an app

Served over HTTPS (or localhost), Friendly Reminder registers a service worker and
becomes installable. An **Install** button appears in the top bar and on the
landing page wherever the browser supports it; on iOS it is Safari's *Add to
Home Screen*.

Installing is worth doing. The app gets its own window and dock or home-screen
icon, it opens instantly, and it keeps working with no network at all. It also
makes the reminders far more reliable — an installed app in its own window
tends to stay open, and the reminders only run while the page is open.

If you change any file listed in `SHELL` inside `sw.js`, **bump the `CACHE`
version string** in the same file. Otherwise people keep being served the old
copy from their cache.

Everything here degrades quietly. On a `file://` path or an intranet on plain
HTTP the service worker simply does not register, the install button never
appears, and the site behaves exactly as it did before.

## Sharing a reminder set with the team

**Reminders → Share this set** produces a link that carries the whole reminder
set and nothing else — no tasks, no notes, no name, no health or diet entries.
Send it however you like. Whoever opens it is shown what is in the set and can
add it in one click; it is added alongside whatever they already have rather
than replacing it.

This is the easy way to roll out a house set: one person builds the reminders
your team actually wants, shares the link once, and everyone is set up in a
click. Incoming packs are treated as untrusted — every field is type-checked
and clamped for length and range before it reaches the app, and the set is
capped at 30 reminders.

## How the reminder engine works

`reminders.js` ticks every 15 seconds and asks each reminder whether it is due.

- **Interval reminders** fire when `now - lastFired >= every`. If the reminder
  is marked *working hours only*, it stays silent outside the window set on the
  Reminders page, and on days not selected.
- **Daily reminders** fire at each of their set times, on the chosen days.
- A daily reminder that came due while the laptop was shut still fires when you
  come back, as long as it is **less than 45 minutes** old. Anything older is
  dropped rather than shouted at you an hour late.
- Dated to-do items get the same treatment: add "team call at 4pm" and the
  alarm is set from the text. Marking that reminder done ticks the item off.

Due reminders go into a queue, so several landing at once are shown one at a
time rather than stacked. Each one offers **Done**, **Snooze 10 minutes** and —
for repeating reminders — **Not today**.

Reminders only run while the tab is open. There is no service worker, so a
closed tab means no reminders; a pinned background tab is enough.

## Setup and the passcode

The first time someone opens the app they are shown a setup screen they cannot
skip. Name, date of birth and role are required; diet and health notes must be
*answered*, but **Nothing to note** is a valid answer — nobody is forced to
disclose a medical condition in order to use a reminder app. They then choose a
passcode, and from then on the app opens on a lock screen.

**Be honest with colleagues about what the passcode is.** It locks the screen.
It stops someone reading your notes over your shoulder, or picking up your
unlocked laptop and poking around. It is **not** encryption:

- The data sits in `localStorage` as plain text, exactly as before.
- Anyone who opens the browser's developer tools can read it without the passcode.
- There is no server, so there is nothing to rate-limit a determined attempt.

What it *does* do properly is avoid storing the passcode. Only a PBKDF2-SHA256
hash is kept, with 150,000 iterations and a random 16-byte salt per person, so
the passcode itself is nowhere on disk. That matters because people reuse
passwords — the setup screen says so in as many words and asks them not to.

If somebody forgets their passcode there is no recovery, because there is no
server to email a reset link from. **I have forgotten it** offers to clear the
device and start again, after two confirmations. Backups are the answer here:
**Settings → Download a backup**.

Real accounts, with sync between devices and a password you can reset, need a
back end: a server, a database, hashed credentials, HTTPS and someone to
maintain it. That is a genuine option, but it is a different project, and it
would mean health and diet notes leaving the device.

## Where the data lives

Everything is in `localStorage` under the single key `stillwater.v1`, on the
user's own device. There is no server, no account, no analytics and no cookies.
The only network request after the page loads is the Google Fonts stylesheet —
drop the two `<link>` tags and self-host the fonts to remove even that.

Consequences worth telling people about:

- Clearing site data clears Friendly Reminder. **Settings → Download a backup** writes a
  plain JSON file; **Restore a backup** reads it back on another machine.
- Nothing syncs between devices or browsers by itself.

### One person per browser

Friendly Reminder holds a single set of data per browser profile, and that is
deliberate — it is what keeps the design free of accounts, passwords and a
server to hold anyone's health notes.

It assumes **each person has their own machine, or their own login on it**.
Under that assumption the privacy story is airtight: nobody can reach anyone
else's tasks, notes, diet or health entries, because that data never leaves the
device it was typed on.

Do not install it on a shared browser profile — a kiosk, a meeting-room PC, a
machine where several people use the same Windows or macOS login. Everyone
would see and edit the same tasks, the health and diet fields included. If that
situation ever comes up, the honest options are a separate OS login per person,
separate browser profiles, or each person using their own phone.
- Nobody else can read it — not a manager, not IT, not whoever hosts the files.

## Making it yours

All the colour, type and shape values are custom properties at the top of
`assets/css/base.css`. Change `--water`, `--lily` and the fonts and the whole
thing follows.

Each page tints itself from a single hue in `assets/css/app.css`:

```css
body[data-page="work"] { --h: 232; }
```

To change the starter reminders every new person gets, edit
`starterReminders()` in `assets/js/store.js`.

To redraw Pip, edit `svg()` in `assets/js/pet.js`. Moods are keyed off the
`MOUTHS` map; levels 2 to 5 add the lily pad, leaf, flower and sparkle.

## The smaller touches

- **A week strip in the Garden** — the last seven days of water as bars, with
  your goal marked as a dashed line and today outlined. Built from a rolling
  60-day tally kept in `history`.
- **A guided breathing circle** on Wellbeing that expands for four counts and
  contracts for six, six times over. It holds still, and lets the words do the
  work, if the system asks for reduced motion.
- **Confetti** when you reach the water goal, and when Pip grows a level. Once
  a day at most, and never when reduced motion is on.

## The Tracker

A stopwatch for work, and the record it builds up.

- **Start / Stop** on whatever you type, or pick something already open on your
  Work list. The clock keeps running as you move between pages.
- Anything under ten seconds is discarded, so a mis-tap does not become an entry.
- **Add time by hand** for the stretch you forgot to start.
- **Today, stretch by stretch** lists the day with start and end times, each
  removable.
- **The last eight weeks** is a heat grid: one square a day, darker is busier,
  today outlined.
- **Where the time went** ranks the last seven days by what you labelled the
  work, which is usually the uncomfortable part.

Entries live in `tracker.sessions`, capped at 2,000, and never leave the device.

## Notifications

This is the switch that decides whether a reminder can reach somebody working
in another tab, so it no longer hides in Settings. While it is off, a prompt
sits at the top of Today explaining what turning it on changes, with the button
that asks the browser for permission. If the browser has blocked notifications,
the prompt says so and explains where to undo that.

The honest limit is unchanged: notifications reach you in another tab, another
window or another app, but **only while the page is still open somewhere**.
Close the last tab and nothing fires. Installing the app makes that far less
likely, since it then lives in its own window.

## Security

- **No back end, no database, no accounts.** The largest category of web risk
  simply does not apply.
- **A strict Content Security Policy** on both pages: the browser is told the
  complete list of origins it may load from, and will refuse anything else. No
  inline scripts are used, so the policy can stay strict.
- **User text is never written as HTML.** Everything on screen goes through
  `textContent` or `createElement`, so a task called `<script>…</script>` is
  shown, not run.
- **Shared reminder links are treated as hostile input** — every field is
  type-checked and clamped for length and range, and the set is capped at 30.
- **Known limits, stated plainly:** `localStorage` is not encrypted, so the
  real protection is the computer's own login; anyone who can edit the hosted
  files can change the app for everyone; and the Google Fonts request reveals
  an IP to Google, which self-hosting the fonts would remove.

See [HOW-IT-WORKS.md](HOW-IT-WORKS.md) section 9 for the reasoning behind each.

## Accessibility

Labelled controls throughout, visible focus rings, a skip link, `role="switch"`
toggles with `aria-checked`, live regions for the toast and reminder card, and
full `prefers-reduced-motion` support. Keyboard shortcuts on the app pages:
`n` to add something, `w` to log a glass, `p` to talk to Pip, `Esc` to dismiss a
reminder.

## Browser support

Any current Chrome, Edge, Firefox or Safari. It uses `<dialog>`, CSS nesting-free
custom properties, `:has()` and relative colour syntax — all available in
browsers from 2023 onward. Older browsers still show the content; some styling
degrades.
