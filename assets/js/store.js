/* ==========================================================================
   Friendly Reminder — store
   Everything lives in this browser. No server, no account, no telemetry.
   ========================================================================== */
(function () {
  "use strict";

  // The app is called Friendly Reminder, but this storage key keeps its
  // original name on purpose: changing it would orphan the saved data of
  // anyone who already started using it. Users never see this string.
  var KEY = "stillwater.v1";
  var SW = (window.SW = window.SW || {});

  /* ---------------------------------------------------------------- *
   * Small helpers
   * ---------------------------------------------------------------- */

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function todayKey(d) {
    d = d || new Date();
    return (
      d.getFullYear() +
      "-" +
      String(d.getMonth() + 1).padStart(2, "0") +
      "-" +
      String(d.getDate()).padStart(2, "0")
    );
  }

  /** "14:05" for right now, or for a given Date. */
  function hhmm(d) {
    d = d || new Date();
    return (
      String(d.getHours()).padStart(2, "0") +
      ":" +
      String(d.getMinutes()).padStart(2, "0")
    );
  }

  /** Minutes since midnight from "14:05". */
  function minsOf(t) {
    var p = String(t || "").split(":");
    return (+p[0] || 0) * 60 + (+p[1] || 0);
  }

  /** "in 25 min", "in 2 h 10 min", "now". */
  function relative(ms) {
    if (ms <= 0) return "now";
    var m = Math.round(ms / 60000);
    if (m < 1) return "in under a minute";
    if (m < 60) return "in " + m + " min";
    var h = Math.floor(m / 60);
    var r = m % 60;
    if (h < 24) return "in " + h + " h" + (r ? " " + r + " min" : "");
    return "in " + Math.round(h / 24) + " days";
  }

  function fmtWhen(iso) {
    if (!iso) return "";
    var d = new Date(iso);
    if (isNaN(d)) return "";
    var sameDay = todayKey(d) === todayKey();
    return d.toLocaleString([], sameDay
      ? { hour: "numeric", minute: "2-digit" }
      : { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  }

  function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }

  /* ---------------------------------------------------------------- *
   * Defaults
   * ---------------------------------------------------------------- */

  /** The reminders every new person starts with. Each can be edited or removed. */
  function starterReminders() {
    return [
      {
        id: uid(), label: "Drink a glass of water", icon: "💧", kind: "water",
        mode: "interval", every: 60, times: ["10:00"], days: [1, 2, 3, 4, 5],
        message: "A glass of water now keeps the afternoon slump away.",
        active: true, workHoursOnly: true, lastFired: 0, snoozeUntil: 0
      },
      {
        id: uid(), label: "Stand up and stretch", icon: "🧘", kind: "move",
        mode: "interval", every: 90, times: ["11:00"], days: [1, 2, 3, 4, 5],
        message: "Roll your shoulders back, unclench your jaw, take one slow breath.",
        active: true, workHoursOnly: true, lastFired: 0, snoozeUntil: 0
      },
      {
        id: uid(), label: "Rest your eyes (20-20-20)", icon: "👀", kind: "eyes",
        mode: "interval", every: 30, times: ["11:00"], days: [1, 2, 3, 4, 5],
        message: "Look at something 20 feet away for 20 seconds. That is all.",
        active: true, workHoursOnly: true, lastFired: 0, snoozeUntil: 0
      },
      {
        id: uid(), label: "Lunch — away from the screen", icon: "🍲", kind: "meal",
        mode: "daily", every: 60, times: ["13:00"], days: [1, 2, 3, 4, 5],
        message: "Eat properly and somewhere other than your desk if you can.",
        active: true, workHoursOnly: false, lastFired: 0, snoozeUntil: 0
      },
      {
        id: uid(), label: "Wrap up and log off", icon: "🌇", kind: "wrap",
        mode: "daily", every: 60, times: ["17:30"], days: [1, 2, 3, 4, 5],
        message: "Write tomorrow's first task down, then close the laptop.",
        active: true, workHoursOnly: false, lastFired: 0, snoozeUntil: 0
      }
    ];
  }

  function defaults() {
    return {
      version: 1,
      createdAt: Date.now(),
      user: null, // {name, role, dob, diet, health, hydrationLimit}

      // Passcode for the screen lock: {salt, hash, iter, weak}. Never the
      // passcode itself. See the honest note in app.js — this locks the
      // screen, it does not encrypt anything.
      auth: null,

      // Work tracker: finished stretches of work, plus the one in flight.
      tracker: { sessions: [], running: null },
      settings: {
        theme: "auto",
        sound: true,
        notifications: false,
        petName: "Pip",
        welcomed: false,
        workStart: "09:30",
        workEnd: "18:30",
        waterGoal: 8
      },
      items: [
        { id: uid(), title: "Set up my week", kind: "Task", due: "", done: false },
        { id: uid(), title: "Share Friendly Reminder with the team", kind: "Task", due: "", done: false }
      ],
      reminders: starterReminders(),
      water: { date: todayKey(), glasses: 0 },
      notes: [{ id: uid(), text: "My first note #idea\n", pinned: false, updatedAt: Date.now() }],
      care: { date: todayKey(), done: [] },
      pet: { xp: 0, streak: 0, bestStreak: 0, lastGoodDay: "", moodWord: "settled" },
      history: {},
      day: todayKey()
    };
  }

  /* ---------------------------------------------------------------- *
   * Load / save
   * ---------------------------------------------------------------- */

  var state;

  function load() {
    var raw = null;
    try { raw = localStorage.getItem(KEY); } catch (e) { /* private mode */ }
    var base = defaults();
    if (!raw) return base;
    var saved;
    try { saved = JSON.parse(raw); } catch (e) { return base; }
    if (!saved || typeof saved !== "object") return base;

    // Shallow merge so new fields in future versions appear with sane values.
    // Copy into a fresh object: assigning onto `base` would overwrite the
    // defaults we still need for the nested merges below.
    var out = Object.assign({}, base, saved);
    out.settings = Object.assign({}, base.settings, saved.settings || {});
    out.pet = Object.assign({}, base.pet, saved.pet || {});
    out.water = Object.assign({}, base.water, saved.water || {});
    out.care = Object.assign({}, base.care, saved.care || {});
    if (!Array.isArray(out.items)) out.items = [];
    if (!Array.isArray(out.notes) || !out.notes.length) out.notes = base.notes;
    if (!Array.isArray(out.reminders)) out.reminders = starterReminders();
    if (!out.history || typeof out.history !== "object") out.history = {};
    out.tracker = Object.assign({}, base.tracker, saved.tracker || {});
    if (!Array.isArray(out.tracker.sessions)) out.tracker.sessions = [];
    out.reminders.forEach(function (r) {
      if (!Array.isArray(r.days)) r.days = [1, 2, 3, 4, 5];
      if (!Array.isArray(r.times)) r.times = ["10:00"];
      r.every = +r.every || 60;
    });
    return out;
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch (e) { /* storage full or blocked — the session still works */ }
  }

  /** Reset the things that are only true for one day. */
  function rollDay() {
    var t = todayKey();
    if (state.day === t) return false;

    // Did yesterday count as a good day? Half the water goal is enough.
    var goal = state.settings.waterGoal || 8;
    if (state.water.glasses >= Math.ceil(goal / 2)) {
      state.pet.streak = (state.pet.streak || 0) + 1;
      state.pet.bestStreak = Math.max(state.pet.bestStreak || 0, state.pet.streak);
    } else {
      state.pet.streak = 0;
    }

    state.day = t;
    state.water = { date: t, glasses: 0 };
    state.care = { date: t, done: [] };
    state.items.forEach(function (x) {
      if (x.kind === "Medicine" || x.kind === "Meal") x.done = false;
    });
    state.reminders.forEach(function (r) { r.snoozeUntil = 0; r.skippedToday = false; });
    save();
    return true;
  }

  state = load();
  rollDay();

  /* ---------------------------------------------------------------- *
   * Tiny event bus, so the UI can react to anything that changes
   * ---------------------------------------------------------------- */

  var listeners = {};
  function on(name, fn) {
    (listeners[name] = listeners[name] || []).push(fn);
  }
  function emit(name, payload) {
    (listeners[name] || []).forEach(function (fn) {
      try { fn(payload); } catch (e) { console.error(e); }
    });
  }

  /* ---------------------------------------------------------------- *
   * Mutations — every one saves and announces itself
   * ---------------------------------------------------------------- */

  /** Keep a small daily tally so the Garden can show the week. */
  function recordToday() {
    var k = todayKey();
    var h = state.history || (state.history = {});
    h[k] = {
      w: state.water.glasses || 0,
      d: state.items.filter(function (x) {
        return x.done && x.doneAt && todayKey(new Date(x.doneAt)) === k;
      }).length,
      c: (state.care.done || []).length
    };
    // Sixty days is plenty, and keeps the saved blob small.
    var keys = Object.keys(h).sort();
    while (keys.length > 60) { delete h[keys[0]]; keys.shift(); }
  }

  function commit(event, payload) {
    recordToday();
    save();
    emit("change", { event: event, payload: payload });
    if (event) emit(event, payload);
  }

  /** Pip gets a little happier each time you look after yourself. */
  function reward(points, why) {
    state.pet.xp = Math.max(0, (state.pet.xp || 0) + (points || 1));
    commit("pet", { points: points, why: why });
  }

  function level() {
    // 0-based tiers at 0, 10, 25, 50, 90, 150 xp
    var steps = [0, 10, 25, 50, 90, 150];
    var xp = state.pet.xp || 0;
    var l = 0;
    for (var i = 0; i < steps.length; i++) if (xp >= steps[i]) l = i;
    return { level: l, xp: xp, next: steps[l + 1] || null, floor: steps[l] };
  }

  /* ---------------------------------------------------------------- *
   * Export / import — so a whole setup moves between machines
   * ---------------------------------------------------------------- */

  function exportJSON() {
    return JSON.stringify(state, null, 2);
  }

  function importJSON(text) {
    var incoming = JSON.parse(text);
    if (!incoming || typeof incoming !== "object") throw new Error("Not a Friendly Reminder file.");
    if (!Array.isArray(incoming.items) && !Array.isArray(incoming.reminders)) {
      throw new Error("That file has no Friendly Reminder data in it.");
    }
    try { localStorage.setItem(KEY, JSON.stringify(incoming)); } catch (e) {}
    state = load();
    rollDay();
    commit("import");
  }

  function wipe() {
    try { localStorage.removeItem(KEY); } catch (e) {}
    state = defaults();
    save();
  }

  /* ---------------------------------------------------------------- *
   * Public surface
   * ---------------------------------------------------------------- */

  SW.store = {
    get state() { return state; },
    save: save,
    commit: commit,
    on: on,
    emit: emit,
    reward: reward,
    level: level,
    rollDay: rollDay,
    exportJSON: exportJSON,
    importJSON: importJSON,
    wipe: wipe,
    starterReminders: starterReminders,
    recordToday: recordToday
  };

  SW.util = {
    uid: uid,
    todayKey: todayKey,
    hhmm: hhmm,
    minsOf: minsOf,
    relative: relative,
    fmtWhen: fmtWhen,
    clamp: clamp
  };
})();
