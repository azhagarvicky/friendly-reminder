/* ==========================================================================
   Friendly Reminder — app controller
   Wires the pages, lists, dialogs and Pip together.
   ========================================================================== */
(function () {
  "use strict";

  var SW = window.SW;
  var store = SW.store;
  var R = SW.reminders;
  var U = SW.util;
  var S = function () { return store.state; };

  var $ = function (id) { return document.getElementById(id); };
  var el = function (tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  var KINDS = ["Task", "Project", "Query", "Medicine", "Meal", "Note"];
  var WORK_KINDS = ["Task", "Project", "Query"];
  var WELL_KINDS = ["Medicine", "Meal"];
  var PAGES = ["today", "work", "tracker", "wellbeing", "reminders", "notes", "garden"];

  /* ================================================================ *
   * Toast
   * ================================================================ */

  var toastTimer;
  function toast(msg) {
    var t = $("toast");
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 4200);
  }
  SW.ui = { toast: toast };

  /* ================================================================ *
   * Theme
   * ================================================================ */

  function applyTheme() {
    var pick = S().settings.theme || "auto";
    var dark = pick === "dark" ||
      (pick === "auto" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    $("btn-theme").textContent = dark ? "☀️" : "🌙";
    $("btn-theme").setAttribute("aria-label", dark ? "Switch to light" : "Switch to dark");
    document.querySelectorAll("#theme-pick .chip").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.dataset.theme === pick));
    });
  }

  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", function () {
    if ((S().settings.theme || "auto") === "auto") applyTheme();
  });

  /* ================================================================ *
   * Routing
   * ================================================================ */

  function currentPage() {
    var h = location.hash.replace("#", "");
    return PAGES.indexOf(h) > -1 ? h : "today";
  }

  function route() {
    var page = currentPage();
    document.body.dataset.page = page;

    PAGES.forEach(function (p) {
      var sec = $("page-" + p);
      if (sec) sec.hidden = p !== page;
    });

    document.querySelectorAll("#nav .navlink, #tabbar a").forEach(function (a) {
      var target = a.getAttribute("href").replace("#", "");
      if (target === page) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });

    render();
    window.scrollTo(0, 0);
  }

  /* ================================================================ *
   * Greeting
   * ================================================================ */

  function greet() {
    var u = S().user || {};
    var h = new Date().getHours();
    var part = h < 5 ? "You are up late" : h < 12 ? "Good morning"
      : h < 17 ? "Good afternoon" : h < 22 ? "Good evening" : "Winding down";

    var birthday = u.dob && u.dob.slice(5) === U.todayKey().slice(5);
    if (birthday) part = "Happy birthday";

    $("greet").textContent = part + (u.name ? ", " + u.name.split(" ")[0] : "");
    $("today-date").textContent = new Date().toLocaleDateString([], {
      weekday: "long", day: "numeric", month: "long"
    });

    var next = nextReminderLine();
    $("intro-today").textContent = birthday
      ? "Pip made you a lily pad. Take the slow route today."
      : next;

    $("profile-line").textContent =
      "Diet: " + (u.diet || "not set") + " · Health: " + (u.health || "not set");
  }

  function nextReminderLine() {
    var soonest = null, which = null, now = Date.now();
    S().reminders.forEach(function (r) {
      var t = R.nextDue(r, now);
      if (t && (soonest === null || t < soonest)) { soonest = t; which = r; }
    });
    if (!which) return "No reminders are switched on. Pip is just here for company.";
    return "Next up: " + which.label.toLowerCase() + ", " + U.relative(soonest - now) + ".";
  }

  /* ================================================================ *
   * Stats
   * ================================================================ */

  function renderStats() {
    var s = S();
    var openOf = function (k) {
      return s.items.filter(function (x) { return x.kind === k && !x.done; }).length;
    };
    var doneToday = s.items.filter(function (x) { return x.done; }).length;

    fillStats($("stats"), [
      [openOf("Task"), "Tasks"],
      [openOf("Project"), "Projects"],
      [s.water.glasses || 0, "Glasses"],
      [s.pet.streak || 0, "Day streak"]
    ]);

    fillStats($("stats-work"), [
      [openOf("Task"), "Tasks"],
      [openOf("Project"), "Projects"],
      [openOf("Query"), "Queries"],
      [doneToday, "Done"]
    ]);
  }

  function fillStats(host, rows) {
    if (!host) return;
    host.textContent = "";
    rows.forEach(function (r) {
      var d = el("div", "stat");
      d.append(el("b", "", String(r[0])));
      d.append(el("span", "", r[1]));
      host.append(d);
    });
  }

  /* ================================================================ *
   * Items
   * ================================================================ */

  var filter = "All";

  function renderFilters() {
    var host = $("filters");
    host.textContent = "";
    ["All"].concat(KINDS, ["Done"]).forEach(function (k) {
      var b = el("button", "chip", k);
      b.type = "button";
      b.setAttribute("aria-pressed", String(k === filter));
      b.addEventListener("click", function () { filter = k; render(); });
      host.append(b);
    });
  }

  function matches(x, mode) {
    if (mode === "All") return !x.done;
    if (mode === "Done") return !!x.done;
    return x.kind === mode && !x.done;
  }

  function itemNode(x, index) {
    var li = el("li", "item" + (x.done ? " is-done" : ""));
    li.dataset.kind = x.kind;

    li.append(el("span", "item__icon", R.iconFor(x.kind)));

    var body = el("div", "item__body");
    body.append(el("div", "item__title", x.title));

    var meta = el("small", "item__meta");
    meta.append(document.createTextNode(x.kind));
    if (x.due) {
      var ts = new Date(x.due).getTime();
      var late = ts < Date.now() && !x.done;
      var soon = !late && ts - Date.now() < 3600000;
      var when = el("span", late ? "due-late" : soon ? "due-soon" : "");
      when.textContent = " · " + (late ? "was due " : "") + U.fmtWhen(x.due);
      meta.append(when);
    }
    body.append(meta);
    li.append(body);

    var tools = el("div", "item__tools");
    tools.append(iconButton(x.done ? "↩" : "✓", x.done ? "Mark as not done" : "Mark done", function () {
      x.done = !x.done;
      if (x.done) {
        x.doneAt = Date.now();
        store.reward(2, "task");
        toast(praiseFor(x));
        SW.pet.react("happy");
      } else {
        delete x.doneAt;
      }
      store.commit("items");
      render();
    }));
    tools.append(iconButton("✕", "Delete", function () {
      S().items.splice(S().items.indexOf(x), 1);
      store.commit("items");
      render();
      toast("Removed.");
    }));
    li.append(tools);
    return li;
  }

  function praiseFor(x) {
    if (x.kind === "Medicine") return "Taken and logged. Well done.";
    if (x.kind === "Meal") return "Good. Food is not optional.";
    if (x.kind === "Project") return "A whole project. Take a proper break.";
    return "Lovely. One less thing to carry.";
  }

  function iconButton(glyph, label, fn) {
    var b = el("button", "btn btn--sm btn--ghost", glyph);
    b.type = "button";
    b.setAttribute("aria-label", label);
    b.title = label;
    b.addEventListener("click", fn);
    return b;
  }

  function fillList(host, rows, emptyTitle, emptyBody) {
    if (!host) return;
    host.textContent = "";
    if (!rows.length) {
      var e = el("li", "empty");
      e.append(el("b", "", emptyTitle));
      e.append(el("span", "", emptyBody));
      host.append(e);
      return;
    }
    rows.forEach(function (x, i) { host.append(itemNode(x, i)); });
  }

  function renderItems() {
    var s = S();

    fillList(
      $("list-today"),
      s.items.filter(function (x) { return matches(x, filter); }),
      filter === "Done" ? "Nothing ticked off yet" : "A clear pond",
      filter === "Done" ? "Finish something and it will show up here." : "Add the first thing above and Pip will keep an eye on it."
    );
    $("count-today").textContent = s.items.filter(function (x) { return !x.done; }).length + " open";

    var work = s.items.filter(function (x) { return WORK_KINDS.indexOf(x.kind) > -1; });
    fillList($("list-work"), work.filter(function (x) { return !x.done; }),
      "Nothing open", "Enjoy it while it lasts.");
    fillList($("list-work-done"), work.filter(function (x) { return x.done; }),
      "Nothing finished yet today", "That is allowed too.");
    $("count-work").textContent = work.filter(function (x) { return !x.done; }).length + " open";

    var well = s.items.filter(function (x) { return WELL_KINDS.indexOf(x.kind) > -1; });
    fillList($("list-well"), well, "Nothing to take or eat on the list",
      "Add medicine or a meal on the Today page and it will appear here.");
    $("count-well").textContent = well.filter(function (x) { return !x.done; }).length + " to go";
  }

  /** "team call at 4pm" / "standup tomorrow 9:30am" / "stretch in 20 minutes" */
  function guessTime(text) {
    var now = new Date();

    var inMins = text.match(/\bin\s+(\d{1,3})\s*(min|mins|minutes|m)\b/i);
    if (inMins) {
      var d0 = new Date(now.getTime() + (+inMins[1]) * 60000);
      return toLocalInput(d0);
    }
    var inHours = text.match(/\bin\s+(\d{1,2})\s*(h|hr|hrs|hour|hours)\b/i);
    if (inHours) {
      return toLocalInput(new Date(now.getTime() + (+inHours[1]) * 3600000));
    }

    var m = text.match(/\b(\d{1,2})(?::([0-5]\d))?\s*(am|pm)\b/i) ||
            text.match(/\bat\s+(\d{1,2})(?::([0-5]\d))?\b/i);
    if (!m) return "";
    var hour = +m[1];
    if (hour < 0 || hour > 23) return "";
    var mins = +(m[2] || 0);
    var ampm = (m[3] || "").toLowerCase();
    if (ampm === "pm" && hour < 12) hour += 12;
    if (ampm === "am" && hour === 12) hour = 0;
    if (!ampm && hour <= 7) hour += 12; // "at 4" on a working day means the afternoon

    var d = new Date();
    d.setHours(hour, mins, 0, 0);
    if (/\btomorrow\b/i.test(text) || d <= now) d.setDate(d.getDate() + 1);
    return toLocalInput(d);
  }

  function toLocalInput(d) {
    return U.todayKey(d) + "T" + U.hhmm(d);
  }

  function addItem() {
    var input = $("ci-title");
    var title = input.value.trim();
    if (!title) { input.focus(); return toast("Type something first, then press Add."); }

    S().items.unshift({
      id: U.uid(),
      title: title,
      kind: $("ci-kind").value,
      due: $("ci-due").value || guessTime(title),
      done: false,
      createdAt: Date.now()
    });

    input.value = "";
    $("ci-due").value = "";
    filter = "All";
    store.commit("items");
    render();
    input.focus();

    var added = S().items[0];
    toast(added.due ? "Added, with an alarm for " + U.fmtWhen(added.due) + "." : "Added.");
  }

  /* ================================================================ *
   * Water
   * ================================================================ */

  function renderPond() {
    var s = S();
    var goal = s.settings.waterGoal || 8;
    var glasses = s.water.glasses || 0;
    var pct = Math.min(glasses / goal, 1);

    var fill = $("pond-fill"), fill2 = $("pond-fill-2");
    if (fill) fill.style.top = (100 - pct * 100) + "%";
    if (fill2) fill2.style.top = (103 - pct * 100) + "%";
    $("pond-count").textContent = String(glasses);
    $("pond-goal").textContent = "of " + goal + " glasses";

    var note = $("water-note");
    if ((s.user || {}).hydrationLimit) {
      note.textContent = "Your doctor limits how much you drink, so Pip keeps quiet about water.";
    } else if (glasses >= goal) {
      note.textContent = "Goal reached. Beautifully done.";
    } else {
      note.textContent = (goal - glasses) + " to go. Small sips, often.";
    }
  }

  /* ================================================================ *
   * Reminders page
   * ================================================================ */

  function renderReminders() {
    var host = $("list-reminders");
    if (!host) return;
    host.textContent = "";
    var now = Date.now();

    if (!S().reminders.length) {
      var e = el("li", "empty");
      e.append(el("b", "", "No reminders yet"));
      e.append(el("span", "", "Add one, or restore the starter set."));
      host.append(e);
    }

    S().reminders.forEach(function (r) {
      var li = el("li", "reminder" + (r.active ? "" : " is-off"));

      li.append(el("div", "reminder__icon", r.icon || "⏰"));

      var body = el("div", "reminder__body");
      body.append(el("b", "", r.label));
      var small = el("small");
      small.append(document.createTextNode(R.describe(r)));
      if (r.active) {
        var next = R.nextDue(r, now);
        if (next) {
          small.append(document.createTextNode(" · "));
          small.append(el("span", "reminder__next", U.relative(next - now)));
        }
      }
      body.append(small);
      li.append(body);

      var edit = el("button", "btn btn--sm btn--ghost", "Edit");
      edit.type = "button";
      edit.setAttribute("aria-label", "Edit " + r.label);
      edit.addEventListener("click", function () { openReminder(r); });
      li.append(edit);

      var sw = el("button", "switch");
      sw.type = "button";
      sw.setAttribute("role", "switch");
      sw.setAttribute("aria-checked", String(!!r.active));
      sw.setAttribute("aria-label", "Turn " + r.label + (r.active ? " off" : " on"));
      sw.addEventListener("click", function () {
        r.active = !r.active;
        if (r.active) r.lastFired = Date.now();
        else R.dismiss(r.id);
        store.commit("reminders");
        render();
      });
      li.append(sw);

      host.append(li);
    });

    var badge = $("nav-count");
    var onCount = S().reminders.filter(function (r) { return r.active; }).length;
    badge.textContent = String(onCount);
    badge.hidden = onCount === 0;

    $("sw-sound").setAttribute("aria-checked", String(!!S().settings.sound));
    $("sw-notify").setAttribute("aria-checked", String(!!S().settings.notifications));
    $("work-start").value = S().settings.workStart;
    $("work-end").value = S().settings.workEnd;

    var state = $("notif-state");
    if (!("Notification" in window)) {
      state.textContent = "This browser cannot show desktop notifications.";
    } else if (Notification.permission === "denied") {
      state.textContent = "Blocked in your browser settings. Allow notifications for this site to switch it on.";
    } else {
      state.textContent = "Pip can pop up even when this tab is in the background.";
    }
  }

  /* ---- the reminder dialog ---- */

  var editing = null;

  function buildDayPicks() {
    var host = $("r-days");
    host.textContent = "";
    ["S", "M", "T", "W", "T", "F", "S"].forEach(function (letter, i) {
      var label = el("label");
      var cb = el("input");
      cb.type = "checkbox";
      cb.value = String(i);
      cb.setAttribute("aria-label", R.DAY_NAMES[i]);
      label.append(cb, el("span", "", letter));
      host.append(label);
    });
  }

  function openReminder(r) {
    editing = r || null;
    $("r-title").textContent = r ? "Edit reminder" : "New reminder";
    $("r-delete").hidden = !r;

    $("r-label").value = r ? r.label : "";
    $("r-icon").value = r ? (r.icon || "⏰") : "💧";
    $("r-mode").value = r ? r.mode : "interval";
    $("r-every").value = String(r ? r.every : 60);
    $("r-work").checked = r ? !!r.workHoursOnly : true;
    $("r-times").value = r ? (r.times || []).join(", ") : "13:00";
    $("r-message").value = r ? (r.message || "") : "";

    var days = r ? (r.days || []) : [1, 2, 3, 4, 5];
    $("r-days").querySelectorAll("input").forEach(function (cb) {
      cb.checked = days.indexOf(+cb.value) > -1;
    });

    syncReminderMode();
    $("dlg-reminder").showModal();
    setTimeout(function () { $("r-label").focus(); }, 60);
  }

  function syncReminderMode() {
    var mode = $("r-mode").value;
    $("r-interval").hidden = mode !== "interval";
    $("r-daily").hidden = mode !== "daily";
  }

  function saveReminder() {
    var label = $("r-label").value.trim();
    if (!label) return false;

    var times = $("r-times").value
      .split(",")
      .map(function (t) { return t.trim(); })
      .filter(Boolean)
      .map(function (t) {
        var p = t.split(":");
        var h = U.clamp(parseInt(p[0], 10) || 0, 0, 23);
        var m = U.clamp(parseInt(p[1], 10) || 0, 0, 59);
        return String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0");
      });

    var days = [];
    $("r-days").querySelectorAll("input").forEach(function (cb) {
      if (cb.checked) days.push(+cb.value);
    });

    var mode = $("r-mode").value;
    if (mode === "daily" && !times.length) { toast("Add at least one time, like 13:00."); return false; }
    if (mode === "daily" && !days.length) { toast("Pick at least one day."); return false; }

    var data = {
      label: label,
      icon: $("r-icon").value,
      mode: mode,
      every: +$("r-every").value || 60,
      times: times.length ? times : ["13:00"],
      days: days.length ? days : [1, 2, 3, 4, 5],
      workHoursOnly: $("r-work").checked,
      message: $("r-message").value.trim(),
      active: true
    };

    if (editing) {
      Object.assign(editing, data);
      editing.lastFired = Date.now();
      toast("Reminder updated.");
    } else {
      data.id = U.uid();
      data.kind = "custom";
      data.lastFired = Date.now();
      data.snoozeUntil = 0;
      S().reminders.push(data);
      toast("Pip will remind you. " + R.describe(data) + ".");
    }

    editing = null;
    store.commit("reminders");
    render();
    return true;
  }

  /* ================================================================ *
   * Shareable reminder packs
   *
   * A whole reminder set travels in the URL, so one person can set up a
   * sensible set for the team and send a link round. Nothing but the
   * reminders goes in it — no tasks, notes or personal details.
   * ================================================================ */

  var MAX_PACK = 30;

  function b64urlEncode(text) {
    var bytes = new TextEncoder().encode(text);
    var bin = "";
    bytes.forEach(function (b) { bin += String.fromCharCode(b); });
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function b64urlDecode(str) {
    var bin = atob(str.replace(/-/g, "+").replace(/_/g, "/"));
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  function packLink() {
    var slim = S().reminders.slice(0, MAX_PACK).map(function (r) {
      return {
        l: r.label, i: r.icon, m: r.mode, e: r.every,
        t: r.times, d: r.days, w: r.workHoursOnly ? 1 : 0, g: r.message || ""
      };
    });
    var base = location.href.split("#")[0].split("?")[0];
    return base + "#pack=" + b64urlEncode(JSON.stringify(slim));
  }

  /**
   * A pack comes from outside, so nothing in it is trusted: every field is
   * clamped to a sane type, length and range before it reaches the app.
   */
  function sanitisePack(raw) {
    if (!Array.isArray(raw)) return [];
    var clean = [];
    raw.slice(0, MAX_PACK).forEach(function (x) {
      if (!x || typeof x !== "object") return;
      var label = String(x.l == null ? "" : x.l).trim().slice(0, 80);
      if (!label) return;

      var times = (Array.isArray(x.t) ? x.t : [])
        .slice(0, 12)
        .map(function (v) { return String(v); })
        .filter(function (v) { return /^([01]\d|2[0-3]):[0-5]\d$/.test(v); });

      var days = (Array.isArray(x.d) ? x.d : [])
        .map(Number)
        .filter(function (n) { return Number.isInteger(n) && n >= 0 && n <= 6; });

      clean.push({
        id: U.uid(),
        label: label,
        icon: String(x.i == null ? "⏰" : x.i).slice(0, 4) || "⏰",
        kind: "custom",
        mode: x.m === "daily" ? "daily" : "interval",
        every: U.clamp(Math.round(Number(x.e) || 60), 5, 1440),
        times: times.length ? times : ["13:00"],
        days: days.length ? days : [1, 2, 3, 4, 5],
        workHoursOnly: !!x.w,
        message: String(x.g == null ? "" : x.g).trim().slice(0, 200),
        active: true,
        lastFired: Date.now(),
        snoozeUntil: 0
      });
    });
    return clean;
  }

  var pendingPack = null;

  function offerPack(encoded) {
    var incoming;
    try {
      incoming = sanitisePack(JSON.parse(b64urlDecode(encoded)));
    } catch (e) {
      toast("That shared link could not be read.");
      return;
    }
    if (!incoming.length) { toast("That shared link had no reminders in it."); return; }

    pendingPack = incoming;
    $("pack-intro").textContent = incoming.length === 1
      ? "Someone sent you a reminder. Adding it will not touch anything you already have."
      : "Someone sent you " + incoming.length + " reminders. Adding them will not touch anything you already have.";

    var host = $("pack-list");
    host.textContent = "";
    incoming.forEach(function (r) {
      var li = el("li", "reminder");
      li.append(el("div", "reminder__icon", r.icon));
      var body = el("div", "reminder__body");
      body.append(el("b", "", r.label));
      body.append(el("small", "", R.describe(r)));
      li.append(body);
      host.append(li);
    });

    $("dlg-pack").showModal();
  }

  function acceptPack() {
    if (!pendingPack) return;
    var n = pendingPack.length;
    S().reminders = S().reminders.concat(pendingPack);
    pendingPack = null;
    store.commit("reminders");
    render();
    SW.pet.react("happy");
    toast(n + (n === 1 ? " reminder added." : " reminders added."));
  }

  /* ================================================================ *
   * Notes
   * ================================================================ */

  var openNote = null;
  var deleteArmed = false;

  function noteTitle(n) {
    var first = (n.text || "").split("\n")[0].trim();
    return first ? first.slice(0, 28) : "Untitled";
  }

  function renderNotes() {
    var s = S();
    if (!s.notes.length) s.notes.push({ id: U.uid(), text: "", pinned: false, updatedAt: Date.now() });
    if (!openNote || s.notes.indexOf(openNote) === -1) openNote = s.notes[0];

    var q = ($("note-search").value || "").toLowerCase();
    var host = $("note-tabs");
    host.textContent = "";

    s.notes
      .slice()
      .sort(function (a, b) { return (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0); })
      .filter(function (n) { return !q || (n.text || "").toLowerCase().indexOf(q) > -1; })
      .forEach(function (n) {
        var b = el("button", "", (n.pinned ? "📌 " : "") + noteTitle(n));
        b.type = "button";
        if (n === openNote) b.setAttribute("aria-current", "true");
        b.addEventListener("click", function () { showNote(n); });
        host.append(b);
      });

    if (!host.children.length) {
      host.append(el("span", "hint", "No note matches “" + q + "”."));
    }

    if ($("pad").value !== (openNote.text || "")) $("pad").value = openNote.text || "";
    $("note-pin").textContent = openNote.pinned ? "Unpin" : "Pin";

    var words = (openNote.text || "").trim();
    words = words ? words.split(/\s+/).length : 0;
    $("note-count").textContent = words + (words === 1 ? " word" : " words") + " · saved as you type";
  }

  function showNote(n) {
    openNote = n;
    deleteArmed = false;
    $("note-del").textContent = "Delete";
    renderNotes();
    $("pad").focus();
  }

  /* ================================================================ *
   * Garden
   * ================================================================ */

  var CARE = {
    Work: [
      "Finished the thing that could not wait",
      "Checked my figures before sending",
      "Said no, or said later, to one thing"
    ],
    Body: ["Ate a proper meal", "Took any medicine due", "Stood up and moved"],
    Mind: ["Took one real break", "Wrote down a worry instead of carrying it"],
    People: ["Thanked or helped someone", "Messaged someone I care about"]
  };

  var MOODS = [
    ["😌", "Calm", "Lovely. Use this calm for the thing that matters most."],
    ["🙂", "Busy", "Busy is fine. One thing at a time, and keep your lunch."],
    ["😣", "Stressed", "That is a lot to carry. Breathe out slowly, then pick only the next small step."],
    ["🫠", "Overwhelmed", "Pause. You do not have to do it all this minute. Tell your manager or someone you trust what is too much. If this feeling keeps going, a counsellor or doctor can help."]
  ];

  function renderGarden() {
    var host = $("moods");
    if (!host.children.length) {
      MOODS.forEach(function (m) {
        var b = el("button", "btn", m[0] + " " + m[1]);
        b.type = "button";
        b.addEventListener("click", function () {
          $("mood-reply").textContent = m[2];
          host.querySelectorAll(".btn").forEach(function (x) { x.setAttribute("aria-pressed", "false"); });
          b.setAttribute("aria-pressed", "true");
        });
        host.append(b);
      });
    }

    var care = $("care");
    if (!care.children.length) {
      Object.keys(CARE).forEach(function (group) {
        care.append(el("h3", "sec", group));
        CARE[group].forEach(function (task) {
          var label = el("label", "tick");
          var cb = el("input");
          cb.type = "checkbox";
          cb.checked = S().care.done.indexOf(task) > -1;
          cb.addEventListener("change", function () {
            var done = S().care.done.filter(function (t) { return t !== task; });
            if (cb.checked) { done.push(task); store.reward(1, "care"); }
            S().care.done = done;
            store.commit("care");
            render();
          });
          label.append(cb, el("span", "", task));
          care.append(label);
        });
      });
    } else {
      // keep the boxes in step with the state
      var all = [];
      Object.keys(CARE).forEach(function (g) { all = all.concat(CARE[g]); });
      var boxes = care.querySelectorAll("input");
      boxes.forEach(function (cb, i) { cb.checked = S().care.done.indexOf(all[i]) > -1; });
    }

    var plants = $("plants");
    plants.textContent = "";
    Object.keys(CARE).forEach(function (group) {
      var items = CARE[group];
      var hits = items.filter(function (t) { return S().care.done.indexOf(t) > -1; }).length;
      var ratio = hits / items.length;
      var glyph = ratio === 1 ? "🌳" : ratio > 0.5 ? "🌷" : ratio > 0 ? "🌿" : "🌱";
      var d = el("div", "plant");
      d.append(el("b", "", glyph));
      d.append(el("span", "", group));
      plants.append(d);
    });

    renderWeek();

    var lvl = store.level();
    $("pet-level").textContent = S().settings.petName + " · level " + (lvl.level + 1);
    $("pet-blurb").textContent = lvl.next
      ? (lvl.next - lvl.xp) + " more kind acts and " + S().settings.petName + " grows again."
      : S().settings.petName + " is fully grown, and it is because of you.";
    $("streak").textContent = String(S().pet.streak || 0);
    $("garden-pet").innerHTML = SW.pet.svg(SW.pet.mood(), lvl.level);
  }

  /** The last seven days of water, so the Garden means something over time. */
  function renderWeek() {
    var host = $("week");
    if (!host) return;
    var goal = S().settings.waterGoal || 8;
    var hist = S().history || {};
    var today = U.todayKey();
    var peak = goal;

    var days = [];
    for (var i = 6; i >= 0; i--) {
      var d = new Date();
      d.setDate(d.getDate() - i);
      var key = U.todayKey(d);
      var rec = key === today
        ? { w: S().water.glasses || 0 }
        : (hist[key] || { w: 0 });
      peak = Math.max(peak, rec.w || 0);
      days.push({ key: key, date: d, glasses: rec.w || 0, isToday: key === today });
    }

    host.textContent = "";
    days.forEach(function (day) {
      var col = el("div", "week__day" + (day.isToday ? " is-today" : ""));

      var bar = el("div", "week__bar");
      var goalLine = el("div", "week__goal");
      goalLine.style.bottom = ((goal / peak) * 100) + "%";
      bar.append(goalLine);

      var fill = el("div", "week__fill");
      fill.style.height = Math.round((day.glasses / peak) * 100) + "%";
      bar.append(fill);
      col.append(bar);

      col.append(el("div", "week__val", String(day.glasses)));
      col.append(el("div", "week__label",
        day.date.toLocaleDateString([], { weekday: "narrow" })));

      bar.title = day.glasses + " of " + goal + " glasses on " +
        day.date.toLocaleDateString([], { weekday: "long", day: "numeric", month: "short" });
      host.append(col);
    });

    var hit = days.filter(function (d) { return d.glasses >= goal; }).length;
    $("week-note").textContent = hit
      ? hit + (hit === 1 ? " day" : " days") + " at goal"
      : "glasses a day";
  }

  /* ================================================================ *
   * Celebration
   * ================================================================ */

  var CONFETTI_COLOURS = ["#2f8f99", "#d9768f", "#d79a2b", "#4c8c5a", "#6a7fd0"];

  function celebrate(pieces) {
    var host = $("confetti");
    if (!host) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    var n = pieces || 44;
    for (var i = 0; i < n; i++) {
      var bit = document.createElement("i");
      bit.style.left = (Math.random() * 100) + "vw";
      bit.style.background = CONFETTI_COLOURS[i % CONFETTI_COLOURS.length];
      bit.style.animationDuration = (1.8 + Math.random() * 1.6) + "s";
      bit.style.animationDelay = (Math.random() * 0.5) + "s";
      bit.style.transform = "rotate(" + (Math.random() * 360) + "deg)";
      host.append(bit);
    }
    setTimeout(function () { host.textContent = ""; }, 4200);
  }

  /* ================================================================ *
   * Breathing and focus
   * ================================================================ */

  var celebratedFor = "";
  var lastLevel = null;
  var breathing = null;

  function stopBreathing(finished) {
    clearInterval(breathing);
    breathing = null;
    $("breath").classList.remove("is-running");
    $("breath-word").textContent = finished ? "Well done" : "Ready";
    $("btn-breathe").textContent = "Start the minute";
    if (finished) {
      toast("Welcome back.");
      store.reward(1, "breath");
      SW.pet.react("happy");
    }
  }

  /** One minute: six cycles of four counts in and six counts out. */
  function breathe() {
    if (breathing) return stopBreathing(false);

    var start = Date.now();
    var TOTAL = 60000;
    var CYCLE = 10000;

    $("breath").classList.add("is-running");
    $("btn-breathe").textContent = "Stop";

    var step = function () {
      var elapsed = Date.now() - start;
      if (elapsed >= TOTAL) return stopBreathing(true);
      var into = elapsed % CYCLE;
      var left = Math.ceil((TOTAL - elapsed) / 1000);
      $("breath-word").textContent =
        (into < 4000 ? "Breathe in" : "Breathe out") + " · " + left + "s";
    };
    step();
    breathing = setInterval(step, 200);
  }

  var focusTimer = null;
  function focusSession() {
    var btn = $("btn-focus");
    if (focusTimer) {
      clearInterval(focusTimer); focusTimer = null;
      btn.textContent = "🎯 Start 25-minute focus";
      toast("Focus stopped.");
      return;
    }
    var end = Date.now() + 25 * 60000;
    focusTimer = setInterval(function () {
      var left = Math.max(0, Math.round((end - Date.now()) / 1000));
      btn.textContent = "■ Stop focus · " + Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0");
      if (left <= 0) {
        clearInterval(focusTimer); focusTimer = null;
        btn.textContent = "🎯 Start 25-minute focus";
        store.reward(3, "focus");
        SW.pet.present({
          id: "focus-done", label: "Focus block finished", icon: "🎯", kind: "focus",
          mode: "once", message: "Twenty-five minutes done. Stand up, look out of a window, drink something.",
          active: true, times: [], days: [], every: 0, lastFired: 0, snoozeUntil: 0
        });
      }
    }, 1000);
  }

  /* ================================================================ *
   * Welcome card — an invitation, never a gate
   * ================================================================ */

  function renderWelcome() {
    var card = $("welcome");
    if (!card) return;
    if (S().settings.welcomed) { card.hidden = true; return; }
    card.hidden = false;
    $("welcome-pip").innerHTML = SW.pet.svg("happy", 1);
  }

  function dismissWelcome(quiet) {
    S().settings.welcomed = true;
    store.commit("settings");
    renderWelcome();
    if (!quiet) SW.pet.speak("Good. I will stay out of your way until something is due.", 6000);
  }

  /* ================================================================ *
   * Profile dialog
   * ================================================================ */

  function openProfile() {
    var u = S().user || {};
    $("me-title").textContent = u.name ? "Your details" : "Make it yours";
    $("f-name").value = u.name || "";
    $("f-role").value = u.role || "";
    $("f-dob").value = u.dob || "";
    $("f-diet").value = u.diet || "";
    $("f-health").value = u.health || "";
    $("f-limit").checked = !!u.hydrationLimit;
    $("f-petname").value = S().settings.petName || "Pip";
    $("welcome-pet").innerHTML = SW.pet.svg("happy", store.level().level);
    $("dlg-me").showModal();
    setTimeout(function () { $("f-name").focus(); }, 60);
  }

  function saveProfile() {
    // Every field here is optional, a name included. Someone who wants the
    // reminders and none of the personal touches gets exactly that.
    S().user = {
      name: $("f-name").value.trim(),
      role: $("f-role").value.trim(),
      dob: $("f-dob").value,
      diet: $("f-diet").value.trim(),
      health: $("f-health").value.trim(),
      hydrationLimit: $("f-limit").checked
    };
    S().settings.petName = $("f-petname").value.trim() || "Pip";

    // Respect a medical limit on fluids by switching water nudges off.
    S().reminders.forEach(function (r) {
      if (r.kind === "water") r.active = !S().user.hydrationLimit;
    });

    S().settings.welcomed = true;
    store.commit("user");
    greet();
    render();
    toast(S().user.name
      ? "Saved. Nice to meet you, " + S().user.name.split(" ")[0] + "."
      : "Saved. Only on this device.");
    return true;
  }

  /* ================================================================ *
   * Settings dialog
   * ================================================================ */

  function openSettings() {
    $("s-goal").value = String(S().settings.waterGoal || 8);
    applyTheme();
    $("dlg-settings").showModal();
  }

  function download() {
    var blob = new Blob([store.exportJSON()], { type: "application/json" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = "friendly-reminder-backup-" + U.todayKey() + ".json";
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    toast("Backup downloaded.");
  }

  function restore(file) {
    var reader = new FileReader();
    reader.onload = function () {
      try {
        store.importJSON(String(reader.result));
        openNote = null;
        greet(); render(); applyTheme();
        toast("Backup restored.");
      } catch (e) {
        toast("That file could not be read: " + e.message);
      }
    };
    reader.readAsText(file);
  }

  /* ================================================================ *
   * Render everything on the current page
   * ================================================================ */

  var renderQueued = false;
  /* ================================================================ *
   * Passcode
   *
   * An honest note, because this is the part people misread. The passcode
   * locks the SCREEN. It stops a colleague reading your health notes over
   * your shoulder, or someone picking up your unlocked laptop. It does NOT
   * encrypt anything: the data sits in localStorage in plain text, and a
   * person who knows how to open the browser's dev tools walks straight
   * past this. Real protection needs a server, and the whole point of this
   * app is that there isn't one. We still never store the passcode itself —
   * only a slow salted hash of it — because people reuse passwords.
   * ================================================================ */

  var ITER = 150000;

  function toHex(bytes) {
    return Array.prototype.map.call(bytes, function (b) {
      return ("0" + b.toString(16)).slice(-2);
    }).join("");
  }

  function canCrypto() {
    return !!(window.crypto && window.crypto.subtle && window.crypto.subtle.deriveBits);
  }

  /** Last resort when Web Crypto is missing (old browser, insecure origin). */
  function weakHash(pass, salt) {
    var h = 5381, s = salt + "|" + pass;
    for (var r = 0; r < 5000; r++) {
      for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    }
    return String(h >>> 0);
  }

  function derive(pass, saltHex) {
    if (!canCrypto()) return Promise.resolve({ hash: weakHash(pass, saltHex), weak: true });
    var salt = new Uint8Array(saltHex.match(/../g).map(function (x) { return parseInt(x, 16); }));
    return crypto.subtle
      .importKey("raw", new TextEncoder().encode(pass), "PBKDF2", false, ["deriveBits"])
      .then(function (key) {
        return crypto.subtle.deriveBits(
          { name: "PBKDF2", salt: salt, iterations: ITER, hash: "SHA-256" }, key, 256);
      })
      .then(function (bits) { return { hash: toHex(new Uint8Array(bits)), weak: false }; });
  }

  function randomSalt() {
    var b = new Uint8Array(16);
    if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(b);
    else for (var i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
    return toHex(b);
  }

  function setPasscode(pass) {
    var salt = randomSalt();
    return derive(pass, salt).then(function (r) {
      S().auth = { salt: salt, hash: r.hash, iter: ITER, weak: r.weak };
      store.commit("auth");
    });
  }

  function checkPasscode(pass) {
    var a = S().auth;
    if (!a) return Promise.resolve(false);
    return derive(pass, a.salt).then(function (r) { return r.hash === a.hash; });
  }

  /* ================================================================ *
   * The 3D entry scene
   * ================================================================ */

  function mountScene(sceneId, pipId) {
    var scene = $(sceneId);
    if (!scene) return;
    $(pipId).innerHTML = SW.pet.svg("happy", store.level().level);

    var stage = scene.querySelector(".scene__stage");
    var host = scene.closest(".gate") || scene;

    // Tilt the whole stage toward the pointer. Values are -1..1 so the CSS
    // can decide how many degrees that is worth.
    host.addEventListener("pointermove", function (e) {
      var r = host.getBoundingClientRect();
      stage.style.setProperty("--mx", ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
      stage.style.setProperty("--my", ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
    });
    host.addEventListener("pointerleave", function () {
      stage.style.setProperty("--mx", 0);
      stage.style.setProperty("--my", 0);
    });
  }

  /* ================================================================ *
   * Setup gate — mandatory on first run
   * ================================================================ */

  function badField(id, bad) {
    var n = $(id);
    if (n) n.classList.toggle("is-bad", !!bad);
  }

  function gateError(msg, focusId) {
    var box = $("gate-err");
    box.textContent = msg;
    box.hidden = !msg;
    if (focusId && $(focusId)) $(focusId).focus();
  }

  function showGate() {
    document.body.classList.add("is-gated");
    $("gate").hidden = false;
    mountScene("gate-scene", "gate-pip");
    setTimeout(function () { $("g-name").focus(); }, 120);

    ["g-diet", "g-health"].forEach(function (id) {
      var tick = $(id + "-none");
      tick.addEventListener("change", function () {
        $(id).disabled = tick.checked;
        if (tick.checked) { $(id).value = ""; badField(id, false); }
      });
    });
  }

  function submitGate(e) {
    e.preventDefault();
    var name = $("g-name").value.trim();
    var dob = $("g-dob").value;
    var role = $("g-role").value.trim();
    var diet = $("g-diet").value.trim();
    var health = $("g-health").value.trim();
    var dietNone = $("g-diet-none").checked;
    var healthNone = $("g-health-none").checked;
    var p1 = $("g-pass").value;
    var p2 = $("g-pass2").value;

    ["g-name", "g-dob", "g-role", "g-diet", "g-health", "g-pass", "g-pass2"]
      .forEach(function (id) { badField(id, false); });

    if (!name) { badField("g-name", 1); return gateError("Please put your name in.", "g-name"); }
    if (!dob) { badField("g-dob", 1); return gateError("Please put your date of birth in.", "g-dob"); }

    var born = new Date(dob);
    var age = (Date.now() - born.getTime()) / 31557600000;
    if (isNaN(born.getTime()) || age < 14 || age > 110) {
      badField("g-dob", 1);
      return gateError("That date of birth does not look right. Please check it.", "g-dob");
    }

    if (!role) { badField("g-role", 1); return gateError("Please say what you do here.", "g-role"); }
    if (!diet && !dietNone) {
      badField("g-diet", 1);
      return gateError("Fill in your diet notes, or tick “Nothing to note”.", "g-diet");
    }
    if (!health && !healthNone) {
      badField("g-health", 1);
      return gateError("Fill in the health box, or tick “Nothing to note”.", "g-health");
    }
    if (p1.length < 4) {
      badField("g-pass", 1);
      return gateError("Your passcode needs at least 4 characters.", "g-pass");
    }
    if (p1 !== p2) {
      badField("g-pass2", 1);
      return gateError("The two passcodes do not match.", "g-pass2");
    }

    gateError("");
    var btn = e.target.querySelector("button[type=submit]");
    btn.disabled = true;
    btn.textContent = "Setting up…";

    S().user = {
      name: name, role: role, dob: dob,
      diet: dietNone ? "" : diet,
      health: healthNone ? "" : health,
      hydrationLimit: false
    };
    S().settings.welcomed = true;

    setPasscode(p1).then(function () {
      document.body.classList.remove("is-gated");
      $("gate").hidden = true;
      greet();
      render();
      toast("All set, " + name.split(" ")[0] + ". Pip is watching the clock.");
      setTimeout(function () {
        SW.pet.react("arrive");
        SW.pet.speak("Hello " + name.split(" ")[0] + ". I am " + S().settings.petName +
                     ", and I will come and find you when something is due.", 8000);
      }, 600);
    })["catch"](function () {
      btn.disabled = false;
      btn.textContent = "Create my space →";
      gateError("Something went wrong setting the passcode. Please try again.");
    });
  }

  /* ================================================================ *
   * Lock screen
   * ================================================================ */

  function showLock() {
    document.body.classList.add("is-gated");
    $("lock").hidden = false;
    mountScene("lock-scene", "lock-pip");
    var u = S().user || {};
    if (u.name) $("lock-h").textContent = "Welcome back, " + u.name.split(" ")[0];
    setTimeout(function () { $("lock-pass").focus(); }, 120);
  }

  function submitLock(e) {
    e.preventDefault();
    var pass = $("lock-pass").value;
    var err = $("lock-err");
    var btn = e.target.querySelector("button[type=submit]");
    btn.disabled = true;
    btn.textContent = "Checking…";

    checkPasscode(pass).then(function (ok) {
      btn.disabled = false;
      btn.textContent = "Unlock";
      if (!ok) {
        err.textContent = "That is not the right passcode.";
        err.hidden = false;
        $("lock-pass").classList.add("is-bad");
        $("lock-pass").select();
        return;
      }
      err.hidden = true;
      $("lock-pass").value = "";
      $("lock-pass").classList.remove("is-bad");
      document.body.classList.remove("is-gated");
      $("lock").hidden = true;
      greet();
      render();
      setTimeout(function () {
        SW.pet.react("arrive");
        SW.pet.speak("Welcome back. " + nextReminderLine(), 7000);
      }, 500);
    });
  }

  function forgotPasscode() {
    var msg =
      "There is no way to recover your passcode.\n\n" +
      "Nothing is sent anywhere, so there is no server to email a reset link — " +
      "that is the trade for keeping your notes off the internet.\n\n" +
      "If you have a backup file you can restore it afterwards.\n\n" +
      "Clear everything on this device and start again?";
    if (!window.confirm(msg)) return;
    if (!window.confirm("Last check: this erases your tasks, notes, tracker and reminders on this computer. Continue?")) return;
    store.wipe();
    location.reload();
  }

  /* ================================================================ *
   * The notification prompt
   *
   * Notifications are the one switch that decides whether a reminder can
   * reach someone working in another tab. It used to live only in Settings,
   * which meant most people never found it — so it now asks for itself,
   * on Today, until it is either on or deliberately blocked.
   * ================================================================ */

  function renderNotifyNudge() {
    var box = $("notify-nudge");
    if (!box) return;

    if (!("Notification" in window)) { box.hidden = true; return; }

    var perm = Notification.permission;
    var on = !!S().settings.notifications && perm === "granted";

    if (on) { box.hidden = true; return; }

    box.hidden = false;
    box.classList.toggle("is-blocked", perm === "denied");

    if (perm === "denied") {
      $("notify-title").textContent = "Your browser is blocking notifications";
      $("notify-text").textContent =
        "Reminders can still find you inside this tab, but not outside it. To change " +
        "that, click the padlock beside the web address and allow notifications for " +
        "this site, then come back here.";
      $("notify-on").textContent = "I have allowed them";
    } else {
      $("notify-title").textContent = "Let " + S().settings.petName + " reach you in other tabs";
      $("notify-text").textContent =
        "Right now " + S().settings.petName + " can only tap you on the shoulder while this " +
        "tab is on screen. Switch desktop notifications on and your reminders reach you even " +
        "when you are working in another tab, another window, or another app.";
      $("notify-on").textContent = "Turn them on";
    }
  }

  function askForNotifications() {
    if (!("Notification" in window)) return;
    Notification.requestPermission().then(function (perm) {
      if (perm === "granted") {
        S().settings.notifications = true;
        store.commit("settings");
        render();   // keeps the Settings switch in step with the banner
        toast("Done. Reminders will now reach you in other tabs too.");
        try {
          new Notification("That is the idea", {
            body: "This is how a reminder will look when you are working elsewhere.",
            tag: "friendly-reminder", silent: true
          });
        } catch (e) { /* some browsers only allow this from a service worker */ }
      } else {
        toast("Your browser did not allow notifications.");
      }
      renderNotifyNudge();
    });
  }

  /* ================================================================ *
   * Tracker
   * ================================================================ */

  var trkTimer = null;

  function TR() {
    if (!S().tracker) S().tracker = { sessions: [], running: null };
    if (!Array.isArray(S().tracker.sessions)) S().tracker.sessions = [];
    return S().tracker;
  }

  function hms(ms) {
    var s = Math.max(0, Math.floor(ms / 1000));
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
    return [h, m, ss].map(function (n) { return ("0" + n).slice(-2); }).join(":");
  }

  function humanMins(ms) {
    var m = Math.round(ms / 60000);
    // Under a minute still deserves an honest label rather than "0 min".
    if (m < 1) return Math.max(1, Math.round(ms / 1000)) + " sec";
    if (m < 60) return m + " min";
    var h = Math.floor(m / 60), rest = m % 60;
    return rest ? h + " h " + rest + " min" : h + " h";
  }

  function trkStart() {
    var label = $("trk-label").value.trim();
    if (!label) {
      $("trk-label").classList.add("is-bad");
      $("trk-label").focus();
      toast("Say what you are working on first.");
      return;
    }
    $("trk-label").classList.remove("is-bad");
    TR().running = { label: label, start: Date.now() };
    store.commit("tracker");
    renderTracker();
    toast("Clock started on “" + label + "”.");
  }

  function trkStop() {
    var r = TR().running;
    if (!r) return;
    var ms = Date.now() - r.start;
    TR().running = null;
    // Ignore an accidental tap: under ten seconds is not a stretch of work.
    if (ms >= 10000) {
      TR().sessions.push({ id: U.uid(), label: r.label, start: r.start, end: Date.now(), ms: ms });
      if (TR().sessions.length > 2000) TR().sessions = TR().sessions.slice(-2000);
      store.reward(1);
      toast("Logged " + humanMins(ms) + " on “" + r.label + "”.");
    } else {
      toast("Too short to log — nothing saved.");
    }
    store.commit("tracker");
    renderTracker();
  }

  function trkAddByHand() {
    var label = $("trk-label").value.trim() ||
      window.prompt("What was the work?", "") || "";
    label = String(label).trim().slice(0, 60);
    if (!label) return;
    var mins = parseInt(window.prompt("How many minutes on “" + label + "”?", "30"), 10);
    if (!mins || mins < 1 || mins > 1440) return;
    var end = Date.now();
    TR().sessions.push({
      id: U.uid(), label: label, start: end - mins * 60000, end: end,
      ms: mins * 60000, byHand: true
    });
    store.commit("tracker");
    $("trk-label").value = "";
    renderTracker();
    toast("Added " + humanMins(mins * 60000) + " on “" + label + "”.");
  }

  function trkTick() {
    var r = TR().running;
    var clock = $("trk-clock");
    if (!clock) return;
    if (!r) { clock.textContent = "00:00:00"; return; }
    var ms = Date.now() - r.start;
    clock.textContent = hms(ms);
    // the ring sweeps once a minute, so it is visibly alive
    var ring = $("trk-ring");
    if (ring) ring.style.setProperty("--pct", ((ms / 60000) % 1) * 100);
  }

  function renderTracker() {
    if (!$("trk-clock")) return;
    var tr = TR();
    var running = tr.running;

    document.querySelector(".trk").classList.toggle("is-running", !!running);
    $("trk-go").textContent = running ? "■ Stop" : "▶ Start";
    $("trk-go").classList.toggle("btn--primary", !running);
    $("trk-go").classList.toggle("btn--danger", !!running);
    $("trk-on").textContent = running ? running.label : "Nothing running";
    $("trk-label").disabled = !!running;
    if (running) $("trk-label").value = running.label;
    trkTick();

    // anything still open on the Work list can be tracked directly
    var pick = $("trk-pick");
    if (pick) {
      var open = S().items.filter(function (i) {
        return !i.done && WORK_KINDS.indexOf(i.kind) > -1;
      });
      pick.textContent = "";
      var first = document.createElement("option");
      first.value = "";
      first.textContent = open.length ? "Choose a task\u2026" : "Nothing open on your Work list";
      pick.append(first);
      open.forEach(function (i) {
        var o = document.createElement("option");
        o.value = i.title;
        o.textContent = i.kind + " \u00b7 " + i.title;
        pick.append(o);
      });
      pick.disabled = !!running || !open.length;
    }

    // suggestions from what you have tracked before
    var seen = {};
    tr.sessions.slice(-120).forEach(function (s) { seen[s.label] = 1; });
    var dl = $("trk-suggest");
    dl.textContent = "";
    Object.keys(seen).slice(-20).forEach(function (l) {
      var o = document.createElement("option"); o.value = l; dl.append(o);
    });

    var today = U.todayKey();
    var todays = tr.sessions.filter(function (s) { return U.todayKey(new Date(s.start)) === today; });
    var todayMs = todays.reduce(function (a, s) { return a + s.ms; }, 0);

    var weekMs = 0, weekAgo = Date.now() - 7 * 864e5;
    tr.sessions.forEach(function (s) { if (s.start >= weekAgo) weekMs += s.ms; });

    var longest = todays.reduce(function (a, s) { return Math.max(a, s.ms); }, 0);

    // ---- stat tiles ----
    var stats = $("trk-stats");
    stats.textContent = "";
    [["Tracked today", humanMins(todayMs)],
     ["Stretches today", String(todays.length)],
     ["Longest stretch", longest ? humanMins(longest) : "—"],
     ["Last seven days", humanMins(weekMs)]
    ].forEach(function (p) {
      var c = el("div", "stat");
      c.append(el("b", "", p[1]));
      c.append(el("span", "", p[0]));
      stats.append(c);
    });

    // ---- today's log ----
    var log = $("trk-log");
    log.textContent = "";
    $("trk-daynote").textContent = todays.length ? humanMins(todayMs) + " in all" : "";
    if (!todays.length) {
      var empty = el("div", "empty");
      empty.append(el("b", "", "Nothing tracked yet today"));
      empty.append(el("p", "", "Type what you are doing above and press Start. Even two or three stretches a day builds a picture."));
      log.append(empty);
    } else {
      todays.slice().reverse().forEach(function (s) {
        var row = el("div", "trk__row");
        var left = el("div");
        left.append(el("b", "", s.label));
        var when = new Date(s.start).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) +
          " → " + new Date(s.end).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) +
          (s.byHand ? " · added by hand" : "");
        left.append(el("small", "", when));
        row.append(left);
        row.append(el("span", "trk__dur", humanMins(s.ms)));
        var del = el("button", "iconbtn", "×");
        del.type = "button";
        del.title = "Remove this entry";
        del.setAttribute("aria-label", "Remove " + s.label);
        del.addEventListener("click", function () {
          tr.sessions = tr.sessions.filter(function (x) { return x.id !== s.id; });
          store.commit("tracker");
          renderTracker();
          toast("Entry removed.");
        });
        row.append(del);
        log.append(row);
      });
    }

    renderHeat();
    renderTopWork();
  }

  /** Eight weeks of tracked time, densest squares are the busiest days. */
  function renderHeat() {
    var host = $("heat") || $("trk-heat");
    if (!host) return;
    var byDay = {};
    TR().sessions.forEach(function (s) {
      var k = U.todayKey(new Date(s.start));
      byDay[k] = (byDay[k] || 0) + s.ms;
    });

    var today = new Date();
    // wind back to the Monday of the current week, then back seven more weeks
    var start = new Date(today);
    var dow = (start.getDay() + 6) % 7;
    start.setDate(start.getDate() - dow - 7 * 7);

    host.textContent = "";
    var todayKey = U.todayKey();
    var busiest = 0, active = 0;
    Object.keys(byDay).forEach(function (k) { busiest = Math.max(busiest, byDay[k]); });

    for (var i = 0; i < 56; i++) {
      var d = new Date(start);
      d.setDate(start.getDate() + i);
      var k = U.todayKey(d);
      var ms = byDay[k] || 0;
      if (ms > 0) active++;
      var lvl = 0;
      if (ms > 0) lvl = Math.min(4, Math.ceil((ms / (busiest || 1)) * 4));
      var cell = el("div", "heat__cell" + (k === todayKey ? " is-today" : ""));
      cell.dataset.lvl = String(lvl);
      cell.title = (ms ? humanMins(ms) : "nothing tracked") + " on " +
        d.toLocaleDateString([], { weekday: "long", day: "numeric", month: "short" });
      host.append(cell);
    }
    $("trk-heatnote").textContent = active
      ? active + (active === 1 ? " day tracked" : " days tracked")
      : "nothing yet";
  }

  /** Which labels actually ate the week. */
  function renderTopWork() {
    var host = $("trk-bars");
    if (!host) return;
    var since = Date.now() - 7 * 864e5;
    var tot = {};
    TR().sessions.forEach(function (s) {
      if (s.start < since) return;
      tot[s.label] = (tot[s.label] || 0) + s.ms;
    });
    var rows = Object.keys(tot)
      .map(function (k) { return { label: k, ms: tot[k] }; })
      .sort(function (a, b) { return b.ms - a.ms; })
      .slice(0, 7);

    host.textContent = "";
    if (!rows.length) {
      var empty = el("div", "empty");
      empty.append(el("b", "", "No time tracked this week"));
      empty.append(el("p", "", "Once you have a few stretches logged, this shows where the hours really went."));
      host.append(empty);
      $("trk-topnote").textContent = "";
      return;
    }
    var peak = rows[0].ms;
    var all = rows.reduce(function (a, r) { return a + r.ms; }, 0);
    $("trk-topnote").textContent = humanMins(all) + " across " + rows.length +
      (rows.length === 1 ? " kind of work" : " kinds of work");

    rows.forEach(function (r) {
      var row = el("div", "trk__barrow");
      row.append(el("span", "", r.label));
      var track = el("div", "trk__track");
      var fill = el("div", "trk__barfill");
      fill.style.width = Math.max(4, Math.round((r.ms / peak) * 100)) + "%";
      track.append(fill);
      row.append(track);
      row.append(el("b", "", humanMins(r.ms)));
      host.append(row);
    });
  }

  function render() {
    if (renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(function () {
      renderQueued = false;
      renderStats();
      renderFilters();
      renderItems();
      renderPond();
      renderReminders();
      renderNotes();
      renderGarden();
      renderTracker();
      renderNotifyNudge();
      SW.pet.paint();
    });
  }

  /* ================================================================ *
   * Wiring
   * ================================================================ */

  function wire() {
    // gate + lock
    $("gate-form").addEventListener("submit", submitGate);
    $("lock-form").addEventListener("submit", submitLock);
    $("lock-forgot").addEventListener("click", forgotPasscode);
    $("lock-pass").addEventListener("input", function () {
      $("lock-err").hidden = true;
      $("lock-pass").classList.remove("is-bad");
    });

    // tracker
    $("trk-go").addEventListener("click", function () {
      if (TR().running) trkStop(); else trkStart();
    });
    $("trk-add").addEventListener("click", trkAddByHand);
    $("trk-pick").addEventListener("change", function () {
      if (!this.value) return;
      $("trk-label").value = this.value;
      $("trk-label").classList.remove("is-bad");
      this.selectedIndex = 0;
      $("trk-label").focus();
    });
    $("notify-on").addEventListener("click", askForNotifications);
    $("trk-label").addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !TR().running) { e.preventDefault(); trkStart(); }
    });
    if (!trkTimer) trkTimer = setInterval(trkTick, 1000);

    // routing
    window.addEventListener("hashchange", route);
    document.querySelectorAll("#nav .navlink, #tabbar a").forEach(function (a) {
      a.addEventListener("click", function () { SW.pet.hush(); });
    });

    // topbar
    $("btn-theme").addEventListener("click", function () {
      var dark = document.documentElement.dataset.theme === "dark";
      S().settings.theme = dark ? "light" : "dark";
      store.commit("settings");
      applyTheme();
    });
    $("btn-pet").addEventListener("click", function () {
      var dock = $("pet-dock");
      var hidden = dock.classList.toggle("is-hidden");
      $("btn-pet").setAttribute("aria-pressed", String(!hidden));
      toast(hidden ? "Pip is having a nap. Reminders still arrive." : "Pip is back.");
    });
    $("btn-profile").addEventListener("click", openProfile);
    $("btn-profile-m").addEventListener("click", openProfile);
    $("btn-settings-m").addEventListener("click", openSettings);

    // welcome card
    $("welcome-name").addEventListener("click", function () {
      dismissWelcome(true);
      openProfile();
    });
    $("welcome-skip").addEventListener("click", function () { dismissWelcome(); });
    $("btn-settings").addEventListener("click", openSettings);

    // composer
    $("ci-add").addEventListener("click", addItem);
    $("ci-title").addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); addItem(); }
    });

    // water
    $("btn-drink").addEventListener("click", function () {
      var n = R.addGlass();
      SW.pet.react("happy");
      render();
      if (n < (S().settings.waterGoal || 8)) toast("Sip logged.");
    });
    $("btn-undrink").addEventListener("click", function () {
      S().water.glasses = Math.max(0, (S().water.glasses || 0) - 1);
      store.commit("water");
      render();
    });
    $("btn-breathe").addEventListener("click", breathe);

    // reminders
    $("btn-add-reminder").addEventListener("click", function () { openReminder(null); });
    $("btn-test-reminder").addEventListener("click", function () {
      var active = S().reminders.filter(function (r) { return r.active; });
      var pick = active[Math.floor(Math.random() * active.length)];
      SW.pet.present(pick || {
        id: "demo", label: "This is how a reminder looks", icon: "🪷", kind: "demo",
        mode: "once", message: "Pip hops over, says one thing, and gets out of your way.",
        active: true, times: [], days: [], every: 0, lastFired: 0, snoozeUntil: 0
      });
    });
    $("btn-restore-reminders").addEventListener("click", function () {
      S().reminders = store.starterReminders();
      S().reminders.forEach(function (r) { r.lastFired = Date.now(); });
      store.commit("reminders");
      render();
      toast("Starter reminders are back.");
    });
    $("btn-share-reminders").addEventListener("click", function () {
      if (!S().reminders.length) return toast("There are no reminders to share yet.");
      $("share-link").value = packLink();
      $("share-count").textContent =
        S().reminders.length + " reminders travel in this link. It carries nothing else.";
      $("dlg-share").showModal();
      setTimeout(function () { $("share-link").select(); }, 60);
    });
    $("share-copy").addEventListener("click", function () {
      var box = $("share-link");
      box.select();
      var done = function () { toast("Link copied. Paste it to whoever needs it."); $("dlg-share").close(); };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(box.value).then(done, function () {
          toast("Select the link and copy it with Ctrl+C.");
        });
      } else {
        toast("Select the link and copy it with Ctrl+C.");
      }
    });
    $("dlg-pack").addEventListener("close", function () {
      if ($("dlg-pack").returnValue === "add") acceptPack();
      else pendingPack = null;
    });
    $("r-mode").addEventListener("change", syncReminderMode);

    $("dlg-reminder").addEventListener("close", function () {
      var v = $("dlg-reminder").returnValue;
      if (v === "save") {
        if (!saveReminder()) {
          setTimeout(function () { $("dlg-reminder").showModal(); }, 0);
        }
      } else if (v === "delete" && editing) {
        var name = editing.label;
        R.dismiss(editing.id);
        S().reminders.splice(S().reminders.indexOf(editing), 1);
        editing = null;
        store.commit("reminders");
        render();
        toast("“" + name + "” removed.");
      } else {
        editing = null;
      }
    });

    $("sw-sound").addEventListener("click", function () {
      S().settings.sound = !S().settings.sound;
      store.commit("settings");
      render();
      if (S().settings.sound) { R.unlockAudio(); R.chime(); }
    });

    $("sw-notify").addEventListener("click", function () {
      if (S().settings.notifications) {
        S().settings.notifications = false;
        store.commit("settings");
        render();
        return;
      }
      R.askPermission().then(function (result) {
        if (result === "granted") {
          S().settings.notifications = true;
          store.commit("settings");
          R.notify(S().settings.petName + " is ready", "This is how a reminder will look.");
          toast("Desktop notifications are on.");
        } else if (result === "denied") {
          toast("Your browser is blocking notifications for this site.");
        } else {
          toast("Notifications were not allowed.");
        }
        render();
      });
    });

    ["work-start", "work-end"].forEach(function (id) {
      $(id).addEventListener("change", function () {
        S().settings[id === "work-start" ? "workStart" : "workEnd"] = $(id).value || "09:30";
        store.commit("settings");
        greet();
        render();
      });
    });

    // notes
    $("pad").addEventListener("input", function () {
      if (!openNote) return;
      openNote.text = $("pad").value;
      openNote.updatedAt = Date.now();
      store.save();
      renderNotes();
    });
    $("note-search").addEventListener("input", renderNotes);
    $("note-new").addEventListener("click", function () {
      var n = { id: U.uid(), text: "", pinned: false, updatedAt: Date.now() };
      S().notes.unshift(n);
      $("note-search").value = "";
      store.commit("notes");
      showNote(n);
    });
    $("note-pin").addEventListener("click", function () {
      if (!openNote) return;
      openNote.pinned = !openNote.pinned;
      store.commit("notes");
      renderNotes();
      toast(openNote.pinned ? "Pinned." : "Unpinned.");
    });
    $("note-del").addEventListener("click", function () {
      if (!deleteArmed) {
        deleteArmed = true;
        $("note-del").textContent = "Tap again to delete";
        setTimeout(function () {
          deleteArmed = false;
          $("note-del").textContent = "Delete";
        }, 4000);
        return;
      }
      S().notes.splice(S().notes.indexOf(openNote), 1);
      openNote = null;
      store.commit("notes");
      renderNotes();
      toast("Note deleted.");
    });
    $("btn-focus").addEventListener("click", focusSession);

    // garden
    $("btn-logoff").addEventListener("click", function () {
      var open = S().items
        .filter(function (x) { return !x.done && x.kind !== "Note" && x.kind !== "Meal"; })
        .map(function (x) { return x.title; });
      $("logoff-msg").textContent = open.length
        ? "Still open: " + open.join(", ") + ". They are saved here, so they can wait in the app instead of in your head."
        : "Nothing open. Go home with a light heart.";
      store.reward(1, "logoff");
      SW.pet.react("happy");
      render();
    });

    // profile dialog
    $("dlg-me").addEventListener("close", function () {
      if ($("dlg-me").returnValue === "save") {
        if (!saveProfile()) setTimeout(function () { $("dlg-me").showModal(); }, 0);
      }
    });

    // settings dialog
    $("s-goal").addEventListener("change", function () {
      S().settings.waterGoal = +$("s-goal").value || 8;
      store.commit("settings");
      render();
    });
    document.querySelectorAll("#theme-pick .chip").forEach(function (b) {
      b.addEventListener("click", function () {
        S().settings.theme = b.dataset.theme;
        store.commit("settings");
        applyTheme();
      });
    });
    $("s-export").addEventListener("click", download);
    $("s-import").addEventListener("click", function () { $("s-file").click(); });
    $("s-file").addEventListener("change", function () {
      if (this.files && this.files[0]) restore(this.files[0]);
      this.value = "";
    });
    $("s-wipe").addEventListener("click", function () {
      if (!window.confirm("This erases every task, note and reminder stored in this browser. There is no undo. Carry on?")) return;
      store.wipe();
      location.reload();
    });

    // keyboard shortcuts
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !$("nudge").hidden) { SW.pet.close(); return; }
      var typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target.tagName || "")) ||
        document.querySelector("dialog[open]");
      if (typing) return;
      if (e.key === "n") { location.hash = "#today"; setTimeout(function () { $("ci-title").focus(); }, 80); e.preventDefault(); }
      if (e.key === "w") { $("btn-drink").click(); }
      if (e.key === "p") { $("pet").click(); }
    });

    // the engine talking back
    store.on("change", render);

    // The goal moment fires whichever way the glass was logged — the button
    // on Wellbeing, or Done on one of Pip's reminders.
    store.on("water", function (glasses) {
      var goal = S().settings.waterGoal || 8;
      if (glasses < goal || celebratedFor === U.todayKey()) return;
      celebratedFor = U.todayKey();
      celebrate();
      toast("That is the whole goal. Beautifully done.");
      SW.pet.speak("You did it. All " + goal + " glasses.", 7000);
    });

    store.on("pet", function () {
      var now = store.level().level;
      if (lastLevel === null) { lastLevel = now; return; }
      if (now > lastLevel) {
        lastLevel = now;
        celebrate(30);
        toast(S().settings.petName + " grew. Level " + (now + 1) + ".");
      }
      lastLevel = now;
    });
    store.on("reminder:queued", function (r) {
      if ($("nudge").hidden) SW.pet.present(r);
      else SW.pet.react("nudge");
    });
    store.on("newday", function () {
      greet();
      render();
      SW.pet.speak("A new day. Yesterday is filed away.", 7000);
    });
    store.on("tick", function () {
      // keep the "next up" line and relative times honest
      if (document.body.dataset.page === "reminders") renderReminders();
      greet();
    });
  }

  /* ================================================================ *
   * Boot
   * ================================================================ */

  function boot() {
    // A shared link arrives as #pack=…; take it out of the URL straight away
    // so a refresh does not offer the same set twice.
    var shared = location.hash.match(/^#pack=([A-Za-z0-9_-]+)$/);
    if (shared) {
      try { history.replaceState(null, "", location.pathname + location.search); }
      catch (e) { location.hash = ""; }
    }

    // Already at goal when the page opens? Then today's celebration has
    // been and gone; do not throw confetti again on the next glass.
    if ((S().water.glasses || 0) >= (S().settings.waterGoal || 8)) {
      celebratedFor = U.todayKey();
    }
    lastLevel = store.level().level;

    buildDayPicks();
    applyTheme();
    wire();
    greet();
    route();

    SW.pet.mount({
      dock: $("pet-dock"),
      pet: $("pet"),
      say: $("pet-say"),
      nudge: $("nudge")
    });

    R.start();

    // Three ways in. No passcode set yet means this is a first run, so the
    // setup gate goes up and nothing else happens until it is filled in.
    // A passcode on file means the lock screen. Pip only speaks once the
    // person is actually through.
    renderWelcome();

    if (!S().auth) {
      showGate();
    } else {
      showLock();
    }

    if (!document.body.classList.contains("is-gated")) {
      setTimeout(function () {
        SW.pet.react("arrive");
        SW.pet.speak("Welcome back. " + nextReminderLine(), 8000);
      }, 700);
    }

    document.addEventListener("click", R.unlockAudio, { once: true });

    if (shared) setTimeout(function () { offerPack(shared[1]); }, 400);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
