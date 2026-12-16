/* ==========================================================================
   Friendly Reminder — reminder engine
   Decides what is due, when the next one lands, and keeps a queue so Pip
   never shouts two things at once.
   ========================================================================== */
(function () {
  "use strict";

  var SW = (window.SW = window.SW || {});
  var U = SW.util;
  var store = SW.store;

  var TICK = 15000;        // check four times a minute
  var GRACE = 45 * 60000;  // a daily reminder missed by less than this still fires
  var DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  var queue = [];          // reminders waiting to be shown
  var timer = null;
  var audioCtx = null;

  /* ---------------------------------------------------------------- *
   * Working hours
   * ---------------------------------------------------------------- */

  function inWorkWindow(r, now) {
    var s = store.state.settings;
    var mins = now.getHours() * 60 + now.getMinutes();
    var from = U.minsOf(s.workStart || "09:30");
    var to = U.minsOf(s.workEnd || "18:30");
    var dayOk = !r.days || !r.days.length || r.days.indexOf(now.getDay()) > -1;
    if (!dayOk) return false;
    if (from <= to) return mins >= from && mins <= to;
    return mins >= from || mins <= to; // a window that crosses midnight
  }

  /* ---------------------------------------------------------------- *
   * Is it due right now?
   * ---------------------------------------------------------------- */

  function isDue(r, nowMs) {
    if (!r.active) return false;
    var now = new Date(nowMs);

    // A snooze that has run out always wins — you asked to be asked again.
    if (r.snoozeUntil && nowMs >= r.snoozeUntil && r.snoozeUntil > (r.lastFired || 0)) {
      return true;
    }
    if (r.snoozeUntil && nowMs < r.snoozeUntil) return false;

    if (r.mode === "interval") {
      if (r.workHoursOnly && !inWorkWindow(r, now)) return false;
      var since = nowMs - (r.lastFired || 0);
      return since >= (r.every || 60) * 60000;
    }

    // Daily: fire on any of today's times that has passed and not yet fired.
    if ((r.days || []).indexOf(now.getDay()) === -1) return false;
    if (r.skippedToday) return false;
    for (var i = 0; i < (r.times || []).length; i++) {
      var slot = atTime(now, r.times[i]).getTime();
      if (nowMs >= slot && nowMs - slot <= GRACE && (r.lastFired || 0) < slot) return true;
    }
    return false;
  }

  function atTime(dayDate, t) {
    var d = new Date(dayDate);
    var p = String(t).split(":");
    d.setHours(+p[0] || 0, +p[1] || 0, 0, 0);
    return d;
  }

  /* ---------------------------------------------------------------- *
   * When is it next due? (display only)
   * ---------------------------------------------------------------- */

  function nextDue(r, nowMs) {
    nowMs = nowMs || Date.now();
    if (!r.active) return null;
    if (r.snoozeUntil && nowMs < r.snoozeUntil) return r.snoozeUntil;

    if (r.mode === "interval") {
      var base = (r.lastFired || nowMs) + (r.every || 60) * 60000;
      if (base < nowMs) base = nowMs;
      if (!r.workHoursOnly) return base;
      // Walk forward in 5-minute steps until it lands inside working hours.
      var probe = new Date(base);
      for (var i = 0; i < 2016; i++) { // up to a week of 5-minute steps
        if (inWorkWindow(r, probe)) return probe.getTime();
        probe = new Date(probe.getTime() + 5 * 60000);
      }
      return base;
    }

    var best = null;
    for (var d = 0; d < 8; d++) {
      var day = new Date(nowMs);
      day.setDate(day.getDate() + d);
      if ((r.days || []).indexOf(day.getDay()) === -1) continue;
      for (var j = 0; j < (r.times || []).length; j++) {
        var ts = atTime(day, r.times[j]).getTime();
        if (ts > nowMs && ts > (r.lastFired || 0)) {
          if (best === null || ts < best) best = ts;
        }
      }
      if (best !== null) break;
    }
    return best;
  }

  /** "Every 60 min, working hours" / "13:00 on Mon–Fri" */
  function describe(r) {
    if (r.mode === "interval") {
      var every = r.every >= 60 && r.every % 60 === 0
        ? (r.every / 60) + (r.every === 60 ? " hour" : " hours")
        : r.every + " min";
      return "Every " + every + (r.workHoursOnly ? ", working hours only" : ", all day");
    }
    var days = r.days || [];
    var when;
    if (days.length === 7) when = "every day";
    else if (days.length === 5 && days.indexOf(0) === -1 && days.indexOf(6) === -1) when = "Mon to Fri";
    else if (!days.length) when = "no days picked";
    else when = days.slice().sort().map(function (d) { return DAY_NAMES[d]; }).join(", ");
    return (r.times || []).join(", ") + " · " + when;
  }

  /* ---------------------------------------------------------------- *
   * Sound and system notifications
   * ---------------------------------------------------------------- */

  function unlockAudio() {
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === "suspended") audioCtx.resume();
    } catch (e) { /* no audio available */ }
  }

  /** Two soft notes, like a finger on a glass. */
  function chime() {
    if (!store.state.settings.sound) return;
    unlockAudio();
    if (!audioCtx) return;
    [0, 0.19].forEach(function (offset, i) {
      var o = audioCtx.createOscillator();
      var g = audioCtx.createGain();
      o.type = "sine";
      o.frequency.value = i ? 988 : 660;
      var t = audioCtx.currentTime + offset;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.13, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
      o.connect(g).connect(audioCtx.destination);
      o.start(t);
      o.stop(t + 1.2);
    });
  }

  function notify(title, body) {
    if (!store.state.settings.notifications) return;
    try {
      if (!("Notification" in window) || Notification.permission !== "granted") return;
      var n = new Notification(title, {
        body: body,
        tag: "friendly-reminder",
        silent: true
      });
      n.onclick = function () { window.focus(); n.close(); };
    } catch (e) { /* some browsers block this outside a service worker */ }
  }

  function askPermission() {
    if (!("Notification" in window)) return Promise.resolve("unsupported");
    if (Notification.permission === "granted") return Promise.resolve("granted");
    if (Notification.permission === "denied") return Promise.resolve("denied");
    return Notification.requestPermission();
  }

  /* ---------------------------------------------------------------- *
   * The queue
   * ---------------------------------------------------------------- */

  function enqueue(r) {
    if (queue.some(function (q) { return q.id === r.id; })) return;
    queue.push(r);
    store.emit("reminder:queued", r);
  }

  function peek() { return queue[0] || null; }
  function depth() { return queue.length; }

  function dismiss(id) {
    queue = queue.filter(function (q) { return q.id !== id; });
  }

  /* ---------------------------------------------------------------- *
   * Acting on a reminder
   * ---------------------------------------------------------------- */

  function markDone(r) {
    r.lastFired = Date.now();
    r.snoozeUntil = 0;
    r.doneCount = (r.doneCount || 0) + 1;
    dismiss(r.id);
    if (r.kind === "water") addGlass(true);

    // A reminder that came from a dated to-do ticks that to-do off.
    if (r.itemId) {
      var item = store.state.items.filter(function (x) { return x.id === r.itemId; })[0];
      if (item) item.done = true;
    }

    store.reward(2, "reminder");
    store.commit("reminder:done", r);
  }

  function snooze(r, mins) {
    r.snoozeUntil = Date.now() + (mins || 10) * 60000;
    r.lastFired = Date.now();
    dismiss(r.id);
    store.commit("reminder:snoozed", r);
  }

  function skip(r) {
    r.lastFired = Date.now();
    r.snoozeUntil = 0;
    if (r.mode === "daily") r.skippedToday = true;
    dismiss(r.id);
    store.commit("reminder:skipped", r);
  }

  /** Shared by the pond button and the water reminder. */
  function addGlass(quiet) {
    var s = store.state;
    s.water.glasses = (s.water.glasses || 0) + 1;
    if (!quiet) store.reward(1, "water");
    store.commit("water", s.water.glasses);
    return s.water.glasses;
  }

  /* ---------------------------------------------------------------- *
   * Dated to-do items get alarms too
   * ---------------------------------------------------------------- */

  function checkItems(nowMs) {
    var fired = [];
    store.state.items.forEach(function (x) {
      if (!x.due || x.done || x.rang) return;
      var ts = new Date(x.due).getTime();
      if (isNaN(ts) || ts > nowMs) return;
      if (nowMs - ts > GRACE) { x.rang = true; return; } // too stale to interrupt
      x.rang = true;
      fired.push(x);
    });
    if (fired.length) {
      store.save();
      fired.forEach(function (x) {
        enqueue({
          id: "item-" + x.id,
          label: x.title,
          icon: iconFor(x.kind),
          kind: "item",
          itemId: x.id,
          mode: "once",
          message: x.kind === "Medicine"
            ? "Take it now and mark it off, so you know you did."
            : "This was due about now.",
          active: true,
          times: [], days: [], every: 0, lastFired: 0, snoozeUntil: 0
        });
      });
    }
  }

  function iconFor(kind) {
    return {
      Task: "✅", Project: "📁", Query: "❓",
      Medicine: "💊", Meal: "🍲", Note: "📝"
    }[kind] || "✅";
  }

  /* ---------------------------------------------------------------- *
   * Tick
   * ---------------------------------------------------------------- */

  function tick() {
    var now = Date.now();
    if (store.rollDay()) store.emit("newday");
    store.state.reminders.forEach(function (r) {
      if (isDue(r, now)) enqueue(r);
    });
    checkItems(now);
    store.emit("tick", now);
    if (queue.length) store.emit("reminder:due", peek());
  }

  function start() {
    // Stagger the very first round of interval reminders so a new person is
    // not greeted by five nudges at once.
    var now = Date.now();
    var offset = 0;
    store.state.reminders.forEach(function (r) {
      if (r.mode === "interval" && !r.lastFired) {
        r.lastFired = now - Math.max(0, (r.every - 3 - offset) * 60000);
        offset += 4;
      }
    });
    store.save();

    if (timer) clearInterval(timer);
    timer = setInterval(tick, TICK);
    tick();

    // A laptop waking from sleep should catch up immediately.
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden) tick();
    });
    window.addEventListener("focus", tick);
  }

  SW.reminders = {
    start: start,
    tick: tick,
    isDue: isDue,
    nextDue: nextDue,
    describe: describe,
    peek: peek,
    depth: depth,
    dismiss: dismiss,
    markDone: markDone,
    snooze: snooze,
    skip: skip,
    addGlass: addGlass,
    chime: chime,
    notify: notify,
    askPermission: askPermission,
    unlockAudio: unlockAudio,
    iconFor: iconFor,
    DAY_NAMES: DAY_NAMES
  };
})();
