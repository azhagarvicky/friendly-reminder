# How Friendly Reminder works — a guide for studying it

Written for someone who works with data every day but has not built a website
before. Nothing here assumes you know JavaScript. Where it helps, I compare
things to ideas you already use: tables, files, scheduled jobs, triggers.

---

## 1. The first thing to understand: there is no backend

You asked what I did "in the backend". The honest and most important answer is:

> **There is no backend. There is no server, no database, and no API.
> Everything runs inside the person's own web browser.**

That is not a shortcut — it is the central design decision, and everything else
follows from it. So it is worth being clear about what the words mean.

### Frontend and backend

A normal web application has two halves:

| Half | Where it runs | What it usually does |
| --- | --- | --- |
| **Frontend** | On your computer, inside the browser | Draws the screen, reacts to clicks |
| **Backend** | On a server somewhere else | Stores data, checks passwords, runs the database |

When you log in to a normal site, your password travels to the backend, the
backend checks it against a database, and sends your data back.

**Friendly Reminder has only the frontend half.** The browser draws the screen, and the
browser also stores the data — on the same machine, in a storage area the
browser gives every website.

### Why that matters for you

| If there were a backend | Because there is not |
| --- | --- |
| Someone's health notes sit in a database | They sit only on their own laptop |
| That database could leak or be subpoenaed | There is nothing central to leak |
| You need a server, patching, backups, a DBA | You need a folder of files |
| IT must approve a new system | It is a web page |
| You could see everyone's data as an admin | Nobody can, including you |

For a wellbeing tool that holds diet and health notes, that trade is strongly
worth making. The cost is real and I will be straight about it: no syncing
between devices, and no central reporting. More on that in section 10.

---

## 2. What the files are

Think of this like the tables in a schema — each file has one job.

```
index.html      the landing page (what the tool is)
app.html        the app itself (the seven pages, the gate and the lock)
manifest.webmanifest   name, icons and colours, so it can be installed
sw.js           the offline cache

assets/css/base.css   colours, fonts, buttons — shared
assets/css/site.css   styling for the landing page only
assets/css/app.css    styling for the app only

assets/js/store.js      THE DATA LAYER — all state, saving, loading
assets/js/reminders.js  THE SCHEDULER — decides what is due and when
assets/js/pet.js        Pip — the drawing, the moods, the reminder card
assets/js/app.js        THE UI — pages, lists, forms, buttons
assets/js/pwa.js        install button and offline registration
assets/js/site.js       the landing page's small demo
```

The three languages:

- **HTML** is the structure. Like the column headers and rows of a table —
  it says *what exists* ("there is a heading here, a button there").
- **CSS** is the formatting. Like conditional formatting in Excel — it says
  *what things look like*, and never what they do.
- **JavaScript** is the logic. Like a Python or VBA script — it says
  *what happens* when something is clicked or when time passes.

I split the JavaScript into four files on purpose, the same way you would not
put every query in one giant SQL file. Each has one responsibility, so when
something breaks you know which file to open.

---

## 3. The data model

This is the part that will feel most familiar. All of Friendly Reminder's data is one
JavaScript object — effectively one nested record. Here it is as tables.

**The whole thing**

| Field | Type | What it holds |
| --- | --- | --- |
| `version` | number | Schema version, for future migrations |
| `user` | record | Name, role, diet, health notes |
| `settings` | record | Theme, sound, water goal, working hours |
| `items` | list | Tasks, projects, medicines, meals |
| `reminders` | list | Everything Pip nudges you about |
| `water` | record | Today's glass count |
| `notes` | list | The notepad |
| `care` | record | Today's care checklist |
| `pet` | record | Pip's XP, streak |
| `history` | map | A 60-day rolling daily tally |
| `auth` | record | Salt and hash of the passcode — never the passcode |
| `tracker` | record | Tracked work: `sessions` plus the one `running` |

**`items`** — one row per thing on your list

| Column | Example |
| --- | --- |
| `id` | `"m4k2p1a9"` |
| `title` | `"Send the quarterly figures"` |
| `kind` | `"Task"`, `"Project"`, `"Query"`, `"Medicine"`, `"Meal"`, `"Note"` |
| `due` | `"2026-12-16T16:00"` or empty |
| `done` | `true` / `false` |
| `doneAt` | timestamp, so the week chart can count per day |

**`reminders`** — one row per nudge

| Column | Example | Notes |
| --- | --- | --- |
| `label` | `"Drink a glass of water"` | What Pip says |
| `mode` | `"interval"` or `"daily"` | The two shapes |
| `every` | `60` | Minutes — only used by `interval` |
| `times` | `["09:00", "21:00"]` | Only used by `daily` |
| `days` | `[1,2,3,4,5]` | 0 = Sunday … 6 = Saturday |
| `workHoursOnly` | `true` | Stay quiet outside working hours |
| `active` | `true` | The on/off switch |
| `lastFired` | timestamp | **The key field** — see section 5 |
| `snoozeUntil` | timestamp | 0 when not snoozed |

**`tracker.sessions`** — one row per stretch of work

| Column | Example | Notes |
| --- | --- | --- |
| `label` | `"Quarterly figures"` | Typed, or picked off the Work list |
| `start` / `end` | timestamps | |
| `ms` | `2_700_000` | Duration. Under 10,000 is never saved |
| `byHand` | `true` | Added after the fact rather than timed |

Capped at 2,000 rows. The heat grid and the ranking are both just
group-by queries over this list — `GROUP BY date` and `GROUP BY label`.

**`history`** — a small daily aggregate, exactly like a summary table

| Key | Value |
| --- | --- |
| `"2026-12-16"` | `{ w: 8, d: 3, c: 5 }` — water, tasks done, care ticks |

Capped at 60 days. Old keys are deleted so the saved record stays small. This
is the table the Garden's week chart reads from.

---

## 4. Where the data actually lives

Every browser gives each website a small private store called
**`localStorage`**. It is a simple key-value store: one text key, one text value.

Friendly Reminder uses exactly **one key**: `stillwater.v1`. Everything — your
details, the passcode hash, tasks, notes, reminders and tracker — is inside it.

> That key still carries the app's original working name. It is deliberate:
> renaming the key would orphan the saved data of anyone who had already
> started using the app, and nobody ever sees the string. Renaming things
> users see is free; renaming a storage key is a migration.

The whole data model above is converted to **JSON** — a text format, much like a
CSV but able to nest — and written into that one slot. Reading it back parses
the text into an object again.

```
Object in memory  ──JSON.stringify()──►  one long text string  ──►  localStorage
localStorage  ──►  text string  ──JSON.parse()──►  Object in memory
```

If you are curious, you can see it yourself right now:

1. Open the app
2. Press **F12** (or right-click → Inspect) to open DevTools
3. Go to the **Application** tab → **Local Storage** → your site
4. Click `stillwater.v1`

You will see the entire data model as text. The whole thing is about **2.5 KB**
— smaller than a short email.

**The analogy that fits best:** it is like a small JSON file sitting on that one
machine, which only that one browser, on that one computer, is allowed to open.
Not a shared drive. Not a database. A local file.

### Consequences you should know

- Clearing browser data deletes it. That is why there is a backup button.
- It does not sync between devices or browsers.
- Roughly 5 MB of space — Friendly Reminder uses 0.05% of it.
- It is **not encrypted**. Anyone who can already use that unlocked computer
  could read it. The protection is the computer's own login, not the app's.

---

## 5. The reminder engine — the cleverest part

This is the piece worth studying, because it is a genuine scheduling problem.

### The loop

`reminders.js` runs a function every **15 seconds**, for as long as the page is
open. Think of it as a tiny scheduled job:

```
every 15 seconds:
    for each reminder:
        if it is due → put it in the queue
    show the first thing in the queue
```

### "Due" means different things for the two modes

**Interval reminders** ("every 60 minutes"). The logic is one subtraction:

```
minutes since lastFired  >=  every        →  due
```

`lastFired` is stamped every time the reminder goes off, is snoozed, or is
skipped. That single field is what makes the whole thing work without storing
a schedule.

**Daily reminders** ("13:00 on weekdays"):

```
is today in the days list?                yes
has 13:00 already passed today?           yes
was the last firing BEFORE today's 13:00? yes   →  due
```

That last line is the trick that stops it firing over and over after 13:00.
Once it fires, `lastFired` is after the slot, so the test fails until tomorrow.

### Catching up after the laptop was shut

A scheduled job that missed its window usually just loses it. Friendly Reminder
instead allows a **45-minute grace period**:

```
if the slot has passed AND it passed less than 45 minutes ago
   AND it never fired  →  still due
```

So closing the laptop over lunch and opening it at 13:20 still gets you the
lunch reminder. At 14:30 it does not, because a reminder ninety minutes late is
just noise. Choosing that number is a product decision, not a technical one.

### The queue

If three reminders come due at once, showing three pop-ups would be awful. So
due reminders go into a **list**, and only the first is shown. When you answer
it, the next appears 1.4 seconds later. A simple FIFO queue.

### Working hours

A reminder marked "working hours only" also checks the clock against your
working day before it is allowed to be due. This is why Pip does not ask you to
stretch at 11pm.

---

## 6. How the parts talk to each other

This is a pattern worth knowing, because it appears everywhere in software.

The naive way: when water changes, call "redraw the pond", "redraw the stats",
"redraw the chart", "redraw Pip" — by hand, from every place water can change.
Miss one and the screen shows a stale number.

Friendly Reminder uses a **publish/subscribe** pattern instead. It is very close to a
database trigger.

```
Something changes  →  store.commit("water")  →  announces "water changed"

Meanwhile, elsewhere, parts have signed up:
    the pond          listens → redraws itself
    the stats         listens → redraws itself
    the week chart    listens → redraws itself
    Pip               listens → rechecks his mood
```

The code that changes water does not know or care who is listening. That is why
logging a glass with the Wellbeing button and logging it through Pip's reminder
card both update everything correctly — both go through the same one function,
and the announcement does the rest.

```js
// in store.js — about fifteen lines does all of it
function commit(event) {
  recordToday();                 // update the daily tally
  save();                        // write to localStorage
  emit("change");                // tell everyone
  if (event) emit(event);        // tell the specific listeners
}
```

---

## 7. Seven pages, one file, no reloading

`app.html` contains all seven pages at once. Switching pages does not fetch
anything — it hides six `<section>` elements and shows one.

The current page is read from the **URL hash**, the bit after `#`:

```
app.html#today      →  show #page-today,     hide the rest
app.html#reminders  →  show #page-reminders, hide the rest
```

This is called a **hash router**, and it is why switching pages is instant and
why the back button still works. It also means each page can be bookmarked.

Each page sets one number — a colour hue — and the entire palette follows:

```css
body[data-page="work"]     { --h: 232; }   /* blue   */
body[data-page="tracker"]  { --h: 266; }   /* violet */
body[data-page="wellbeing"]{ --h: 150; }   /* green  */
body[data-page="reminders"]{ --h: 320; }   /* pink   */
```

Everything tinted — the banner, buttons, list edges, the pond — is written in
terms of `--h`. One number changes, and the whole page re-tints. That is the
same idea as a parameter in a report template.

---

## 8. How Pip is drawn

Pip is not an image file. He is **SVG** — a drawing described in text, as
circles and curves with coordinates. A function builds that text:

```js
svg("happy", 3)   // mood, level  →  returns the drawing as a string
```

Because he is generated rather than loaded, he can change: six moods, five
growth levels, and he re-colours himself with the page. He is also a few hundred
bytes rather than a few hundred kilobytes, and stays sharp at any size.

The mood is not random — it is read off your actual day:

```
after 10pm                     → sleepy
past 11am and no water yet     → thirsty
water goal reached             → proud
3-day streak                   → happy
8 or more open tasks           → worried
otherwise                      → settled
```

**A bug worth learning from.** Each drawing defines a colour gradient with an
id, and refers to it by that id. I used the same id, `pipBody`, for all three
Pips on the page. Browsers resolve a duplicate id to the *first* one, which
happened to be inside the hidden Garden page — so no Pip had a body. The fix
was a counter giving every drawing a unique id. Duplicate keys causing a silent
wrong join is a problem you will recognise.

---

## 8b. The passcode — and why it is not real security

This is the part most worth understanding, because it is where intuition is
usually wrong.

### What we actually store

Never the passcode. When someone sets one, the app generates a random 16-byte
**salt**, then runs the passcode and that salt through **PBKDF2-SHA256, 150,000
times**, and stores only the 32-byte result:

```
auth: {
  salt: "725e26c8e056082b0382ceb22682add8",
  hash: "99be15daafc6cf53bbd0520839f73b93cc8d81b8a767a1221e21728bc0d452aa",
  iter: 150000
}
```

Unlocking repeats the same calculation on what was typed and compares. The
passcode itself appears nowhere on disk — I verified this by searching the
entire saved record for it.

**Why bother, if the data is readable anyway?** Because people reuse passwords.
If someone types their work password here and the app stored it in plain text,
a single stolen laptop would hand over a password that opens email too. Hashing
means the worst case stays contained. The setup screen also asks them, plainly,
not to reuse a password.

**Why the salt?** Without one, two people choosing the same passcode would
produce the same hash, and a precomputed table of common passwords would crack
both at once. A random salt each makes every hash unique.

**Why 150,000 iterations?** To make guessing slow. One check costs a few
milliseconds, which nobody notices. A million guesses costs hours.

### What it does not do

The passcode **locks the screen. It does not encrypt anything.** The tasks,
notes and health notes sit in `localStorage` in plain text exactly as before.
Press F12, open Application → Local Storage, and there they are — no passcode
required.

So be straight with colleagues about what they are getting:

| Protects against | Does not protect against |
| --- | --- |
| A colleague glancing at your screen | Someone who knows how to use dev tools |
| Someone idly picking up your unlocked laptop | Anyone with your login and some intent |
| Your notes being read while you are at lunch | IT, or anyone with disk access |

Calling it a screen lock is accurate. Calling it secure would not be, and a
false sense of security is worse than none — people put more sensitive things
into a system they believe is protected.

**Real** accounts would need a server: somewhere to store credentials, hash them
on the backend, issue a session, serve it over HTTPS, and someone to patch it.
That is a different project, and it would mean the health notes leaving the
device — which is the one thing this design exists to avoid.

## 9. Security — what I did and why

You asked about this specifically. Here is the honest position.

### The biggest protection is the architecture

Most web breaches are a server being broken into. Friendly Reminder has no server, no
database and no accounts, so the largest category of risk does not apply. You
cannot steal a database that does not exist.

### Content Security Policy

I added a **Content Security Policy** to both pages. It is a line that tells the
browser the complete list of places it is allowed to load things from, and the
browser enforces it:

```
default-src 'self';                 nothing loads from anywhere but this site
script-src 'self';                  only our own script files may run
img-src 'self' data:;               images only from here
connect-src 'self';                 no sending data anywhere else
object-src 'none';                  no Flash-era plugins
base-uri 'none';                    nobody can rewrite where links point
```

**Why it matters.** The classic web attack is **XSS** — cross-site scripting —
where an attacker finds a way to get their JavaScript onto your page, and it
then reads whatever is on screen or in storage. The CSP means that even if
someone found a hole, the browser refuses to run a script that is not one of our
own files. It is a second lock behind the first one.

To make that strict rule possible, I moved the landing page's inline script into
`assets/js/site.js`. A strict CSP cannot allow inline scripts, because "allow
inline scripts" is precisely the hole XSS walks through.

### Never building HTML out of text

This is the habit that prevents XSS in the first place. There are two ways to
put a task title on screen:

```js
element.innerHTML = task.title;    // DANGEROUS — text is treated as code
element.textContent = task.title;  // SAFE — text is treated as text
```

If someone named a task `<script>steal()</script>`, the first line would **run**
it. The second shows it as the literal characters. Friendly Reminder uses
`textContent` and `createElement` everywhere user text is displayed.

### Treating shared links as hostile

The reminder-sharing link is the only place data enters from outside, so it is
the only real attack surface. Everything arriving in one is checked before use:

| Check | Why |
| --- | --- |
| At most 30 reminders | Stops someone flooding your app |
| Labels cut to 80 characters | Stops a wall of text |
| Times must match `HH:MM` exactly | Rejects anything malformed |
| Days must be whole numbers 0–6 | Rejects junk |
| Interval clamped to 5–1440 minutes | Stops a reminder every millisecond |
| Every value forced to its proper type | Rejects structures pretending to be data |

The rule behind all of it: **never trust input from outside, even from a
colleague.** Their link might have been edited in transit, or forwarded from
somewhere else. This is the same instinct as validating a CSV before loading it
into a warehouse.

### What is still true, and you should say so out loud

- `localStorage` is **not encrypted**. Someone at an unlocked, logged-in
  computer can read it. The defence is the OS login.
- Anyone who can edit the hosted files could change the app for everyone. Put
  normal write permissions on wherever you host it.
- The Google Fonts request tells Google an IP address loaded the page. You can
  remove even that by downloading the two fonts and hosting them yourself.
- No audit log, because there is nothing central to log to.

---

## 10. localhost, and giving the site a real name

### What localhost actually is

`localhost` means **this computer, talking to itself**. It always points to the
address `127.0.0.1`, which is a loopback — traffic never reaches the network
card, never reaches your router, never leaves the machine.

When I ran:

```bash
python3 -m http.server 8731
```

that started a tiny web server on your Mac serving the folder. `8731` is just a
port number — a numbered door on the machine. `http://localhost:8731` means
"knock on door 8731 of this very computer".

**Nobody else can reach it.** Not your colleagues, not the internet. It exists
only for development and testing. It is the equivalent of running a query
against a local copy before pointing it at production.

### You do not need localhost at all

Three ways to use Friendly Reminder, in order of effort:

**1. Just open the file.** Double-click `app.html`. It works. The address bar
shows `file:///…`. Everything functions except the offline cache and desktop
notifications, both of which browsers only allow on a proper address.

**2. Put it on a shared location.** Copy the folder to a SharePoint site, an
intranet share, or a network drive. Everyone opens the same link. Still no
server to run — these are just files being served.

**3. Give it a real name.** Host it properly and it gets an address like:

```
https://reminder.yourcompany.com
https://intranet.yourcompany.com/reminder
```

For that you need somewhere to put static files. Any of these work with no code
changes: your company's existing intranet web server, SharePoint, an S3 bucket
with static hosting, Azure Static Web Apps, GitHub Pages, Netlify.

**Ask for HTTPS, not HTTP.** The `s` matters here for a practical reason, not
just a theoretical one: browsers only allow service workers and notifications on
HTTPS. Without it you lose offline mode and desktop notifications.

### The name

The tool is called **Friendly Reminder**. It appears in the page titles, the
landing page, the sidebar, the app manifest and the install prompt.

Two practical notes from doing that rename, both worth knowing generally:

- **The storage key did not change**, for the reason in section 4. Display
  names are cheap to change; identifiers that data is filed under are not.
- **A longer name needs layout attention.** "Friendly Reminder" is far wider
  than a one-word name, so the sidebar brand and the mobile header both had to
  be resized, and the landing page's header button became "Open the app" rather
  than growing off the edge of a phone screen.

---

## 11. Glossary

| Term | In plain words |
| --- | --- |
| **HTML** | The structure of a page |
| **CSS** | How it looks |
| **JavaScript** | What it does |
| **DOM** | The live page in memory, which JavaScript edits |
| **localStorage** | A small private key-value store per website, per browser |
| **JSON** | A text format for structured data, like a nestable CSV |
| **SVG** | A picture described as text and coordinates |
| **Service worker** | A script that caches files so the site works offline |
| **PWA** | A website that can be installed like an app |
| **CSP** | A rule listing where the page may load things from |
| **XSS** | An attack where someone's script runs on your page |
| **Hash router** | Using the `#` in the URL to decide what to show |
| **Pub/sub** | "Announce a change, let interested parts react" |
| **localhost** | This computer, talking to itself |
| **Port** | A numbered door on a machine, e.g. 8731 |
| **HTTPS** | An encrypted connection; required for offline and notifications |

---

## 12. Things to try, to learn by poking

Each of these is safe and reversible. Take a backup first
(**Settings → Download a backup**).

1. **Read your own data.** F12 → Application → Local Storage → `stillwater.v1`.
   Everything the app knows, as text.

2. **Watch the scheduler think.** Open the Reminders page and watch the "in 23
   min" countdowns tick. That is `nextDue()` recalculating every 15 seconds.

3. **Change a colour.** In `assets/css/app.css` find
   `body[data-page="work"] { --h: 232; }` and change 232 to 0. Reload. The whole
   Work page turns red. One number, entire palette.

4. **Change the grace period.** In `assets/js/reminders.js` find
   `var GRACE = 45 * 60000;`. Make it `5 * 60000` and missed reminders are
   forgotten after five minutes instead of forty-five.

5. **Decode a share link.** Copy one, take the text after `#pack=`, and decode
   it from base64 (Python: `base64.urlsafe_b64decode`). You will get the plain
   JSON of the reminders. Proof there is nothing hidden in it.

6. **Break it on purpose.** Open DevTools → Console on the app and type:
   ```js
   SW.store.state.water.glasses = 7; SW.store.commit('water', 7);
   ```
   The pond, the stats and the week chart all update at once. That is section 6
   in action.

7. **Go offline.** DevTools → Network → tick **Offline**, then reload. The app
   still loads, from the service worker's cache.

---

## 13. If you only remember five things

1. **There is no backend.** It all runs in the browser, and the data never
   leaves the device. That is the design, not a limitation of effort.
2. **All state is one object, saved as one JSON string, under one key.**
3. **The reminder engine is a 15-second loop plus one field, `lastFired`.**
4. **Changes are announced, not wired by hand** — so every part stays in step.
5. **Never trust text from outside**, and never put it on a page with
   `innerHTML`.
