/* ==========================================================================
   Friendly Reminder — Pip, the virtual pet
   Pip lives in the corner, hops in when something is due, and says it out
   loud rather than buried in a list.
   ========================================================================== */
(function () {
  "use strict";

  var SW = (window.SW = window.SW || {});
  var store = SW.store;

  /* ---------------------------------------------------------------- *
   * The drawing
   * ---------------------------------------------------------------- */

  var MOUTHS = {
    settled: "M50 72 Q60 80 70 72",
    happy:   "M46 70 Q60 86 74 70 Q60 78 46 70",
    proud:   "M46 70 Q60 86 74 70 Q60 78 46 70",
    thirsty: "M55 72 Q60 66 65 72 Q60 80 55 72",
    sleepy:  "M52 74 L68 74",
    worried: "M50 78 Q60 70 70 78"
  };

  // Several Pips can be on one page (the dock, the garden, a dialog). Each
  // needs its own gradient id, or they all point at the first one — and if
  // that one happens to sit in a hidden section, nothing paints at all.
  var gradSeq = 0;

  /**
   * @param {string} mood  key of MOUTHS
   * @param {number} lvl   0-5, decides what Pip has grown
   */
  function svg(mood, lvl) {
    var gid = "pipBody" + (++gradSeq);
    var mouth = MOUTHS[mood] || MOUTHS.settled;
    var sleepy = mood === "sleepy";
    var lvlN = lvl || 0;

    // Pip earns a lily pad, then a flower, then a little crown of leaves.
    var extras = "";
    if (lvlN >= 2) {
      extras += '<ellipse cx="60" cy="99" rx="46" ry="8" fill="var(--moss)" opacity=".35"/>';
    }
    if (lvlN >= 3) {
      extras += '<g transform="translate(92 14) rotate(18)">' +
        '<path d="M0 0 C10 -6 18 2 10 9 C3 15 -4 8 0 0Z" fill="var(--moss)"/>' +
        '</g>';
    }
    if (lvlN >= 4) {
      extras += '<g transform="translate(24 10)">' +
        '<circle r="5.5" fill="var(--lily)"/>' +
        '<circle r="2.4" fill="var(--sun)"/>' +
        '</g>';
    }
    if (lvlN >= 5) {
      extras += '<g opacity=".9">' +
        '<path d="M106 40 l2.6 5.6 5.6 2.6 -5.6 2.6 -2.6 5.6 -2.6-5.6 -5.6-2.6 5.6-2.6Z" fill="var(--sun)"/>' +
        '</g>';
    }

    return '' +
      '<svg viewBox="0 0 120 108" role="img" aria-hidden="true" focusable="false">' +
        '<defs>' +
          '<radialGradient id="' + gid + '" cx="35%" cy="25%">' +
            '<stop offset="0%" stop-color="var(--lily)" stop-opacity=".55"/>' +
            '<stop offset="100%" stop-color="var(--lily)"/>' +
          '</radialGradient>' +
        '</defs>' +
        extras +
        /* eye bumps */
        '<circle cx="38" cy="30" r="20" fill="url(#' + gid + ')"/>' +
        '<circle cx="82" cy="30" r="20" fill="url(#' + gid + ')"/>' +
        /* body */
        '<ellipse cx="60" cy="68" rx="50" ry="34" fill="url(#' + gid + ')"/>' +
        /* belly */
        '<ellipse cx="60" cy="78" rx="30" ry="19" fill="#ffffff" opacity=".28"/>' +
        /* feet */
        '<ellipse cx="26" cy="97" rx="13" ry="7" fill="var(--lily)"/>' +
        '<ellipse cx="94" cy="97" rx="13" ry="7" fill="var(--lily)"/>' +
        /* eyes */
        '<circle cx="38" cy="28" r="12" fill="#fff"/>' +
        '<circle cx="82" cy="28" r="12" fill="#fff"/>' +
        '<circle cx="' + (38 + 2) + '" cy="' + (sleepy ? 32 : 29) + '" r="' + (sleepy ? 3 : 6) + '" fill="#16343a"/>' +
        '<circle cx="' + (82 + 2) + '" cy="' + (sleepy ? 32 : 29) + '" r="' + (sleepy ? 3 : 6) + '" fill="#16343a"/>' +
        '<circle cx="43" cy="25" r="2.2" fill="#fff"/>' +
        '<circle cx="87" cy="25" r="2.2" fill="#fff"/>' +
        /* blinking lids */
        '<g class="pet-eye-lid">' +
          '<circle cx="38" cy="28" r="12.5" fill="var(--lily)"/>' +
          '<circle cx="82" cy="28" r="12.5" fill="var(--lily)"/>' +
        '</g>' +
        /* cheeks */
        '<ellipse cx="26" cy="68" rx="8" ry="5.5" fill="#ff8fa8" opacity=".4"/>' +
        '<ellipse cx="94" cy="68" rx="8" ry="5.5" fill="#ff8fa8" opacity=".4"/>' +
        /* mouth */
        '<path d="' + mouth + '" fill="none" stroke="#16343a" stroke-width="3.2" stroke-linecap="round"/>' +
        (sleepy ? '<text x="98" y="22" font-size="15" fill="var(--ink-soft)">z</text>' : '') +
      '</svg>';
  }

  /* ---------------------------------------------------------------- *
   * Mood — read off how the day is going
   * ---------------------------------------------------------------- */

  function mood() {
    var s = store.state;
    var hour = new Date().getHours();
    var goal = s.settings.waterGoal || 8;
    var glasses = s.water.glasses || 0;

    if (hour >= 22 || hour < 6) return "sleepy";
    if (hour >= 11 && glasses === 0) return "thirsty";
    if (glasses >= goal) return "proud";
    if ((s.pet.streak || 0) >= 3) return "happy";
    var openTasks = s.items.filter(function (x) { return !x.done && x.kind !== "Note"; }).length;
    if (openTasks >= 8) return "worried";
    return "settled";
  }

  var MOOD_WORD = {
    settled: "settled", happy: "cheerful", proud: "proud of you",
    thirsty: "thirsty", sleepy: "sleepy", worried: "a bit worried"
  };

  /* ---------------------------------------------------------------- *
   * Idle chatter — what Pip says when you tap it
   * ---------------------------------------------------------------- */

  var CHATTER = [
    "That tickles.",
    "Shoulders down. Unclench your jaw.",
    "One thing at a time is still progress.",
    "You are allowed to take the slow route.",
    "Rest counts as work. I checked.",
    "Breathe out longer than you breathe in.",
    "Whatever it is, it will fit in tomorrow too.",
    "I am proud of you, and I am a frog, so that is objective."
  ];
  var chatterAt = 0;

  /* ---------------------------------------------------------------- *
   * Mount and control
   * ---------------------------------------------------------------- */

  var el = {};      // dom references
  var sayTimer = null;
  var current = null; // reminder on screen in the nudge card

  function mount(opts) {
    el.dock = opts.dock;
    el.pet = opts.pet;
    el.say = opts.say;
    el.nudge = opts.nudge;

    paint();

    el.pet.addEventListener("click", function () {
      SW.reminders.unlockAudio();
      // If something is waiting, a tap brings it up rather than small talk.
      if (SW.reminders.peek()) return present(SW.reminders.peek());
      react("happy");
      speak(CHATTER[chatterAt++ % CHATTER.length], 6000);
    });

    store.on("change", paint);
    store.on("newday", paint);
  }

  /** Redraw Pip in whatever mood it is in now. */
  function paint() {
    if (!el.pet) return;
    var m = mood();
    var lvl = store.level().level;
    if (el.pet.dataset.mood === m && el.pet.dataset.lvl === String(lvl)) return;
    el.pet.dataset.mood = m;
    el.pet.dataset.lvl = String(lvl);
    el.pet.innerHTML = svg(m, lvl);
    el.pet.setAttribute(
      "aria-label",
      store.state.settings.petName + " the frog looks " + (MOOD_WORD[m] || m) + ". Tap to talk."
    );
  }

  function react(kind) {
    if (!el.pet) return;
    var cls = kind === "happy" ? "is-happy" : kind === "arrive" ? "is-arriving" : "is-nudging";
    el.pet.classList.remove("is-happy", "is-arriving", "is-nudging");
    void el.pet.offsetWidth; // restart the animation
    el.pet.classList.add(cls);
    setTimeout(function () { el.pet.classList.remove(cls); }, 2200);
  }

  /** A short line in the speech bubble. */
  function speak(text, ms) {
    if (!el.say) return;
    el.say.innerHTML = "";
    el.say.append(document.createTextNode(text));
    el.say.hidden = false;
    clearTimeout(sayTimer);
    if (ms) sayTimer = setTimeout(hush, ms);
  }

  function hush() {
    if (el.say) el.say.hidden = true;
  }

  /* ---------------------------------------------------------------- *
   * The reminder card
   * ---------------------------------------------------------------- */

  function present(r) {
    if (!r || !el.nudge) return;
    current = r;
    hush();

    var name = store.state.settings.petName;
    var extra = SW.reminders.depth() - 1;

    el.nudge.innerHTML = "";

    var head = node("div", "nudge__head");
    head.append(node("div", "nudge__icon", r.icon || "💧"));
    var headText = node("div", "grow");
    headText.append(node("h2", "", r.label));
    headText.append(node("p", "", name + " hopped over to remind you"));
    head.append(headText);
    el.nudge.append(head);

    if (r.message) el.nudge.append(node("div", "nudge__body", r.message));

    var row = node("div", "row");
    row.append(
      button(doneLabel(r), "btn btn--primary", function () {
        SW.reminders.markDone(r);
        react("happy");
        SW.ui.toast(praise(r));
        close();
      })
    );
    row.append(
      button("Snooze 10 min", "btn", function () {
        SW.reminders.snooze(r, 10);
        speak("No rush. I will come back in ten.", 4500);
        close();
      })
    );
    if (r.mode !== "once") {
      row.append(
        button("Not today", "btn btn--quiet", function () {
          SW.reminders.skip(r);
          close();
        })
      );
    }
    el.nudge.append(row);

    if (extra > 0) {
      el.nudge.append(
        node("p", "nudge__queue", extra + (extra === 1 ? " more reminder is" : " more reminders are") + " waiting behind this one.")
      );
    }

    el.nudge.hidden = false;
    react("arrive");
    SW.reminders.chime();
    SW.reminders.notify(name + ": " + r.label, r.message || "");

    // Move focus so a keyboard or screen reader user lands on it.
    var first = el.nudge.querySelector("button");
    if (first) first.focus({ preventScroll: true });
  }

  function doneLabel(r) {
    if (r.kind === "water") return "Done — glass logged";
    if (r.kind === "item") return "Mark it done";
    return "Done";
  }

  function praise(r) {
    if (r.kind === "water") return "Logged. Your pond is filling up.";
    if (r.kind === "move") return "Good. Your back thanks you.";
    if (r.kind === "eyes") return "Eyes rested. Back to it.";
    return "Lovely. One less thing to carry.";
  }

  function close() {
    if (el.nudge) {
      el.nudge.hidden = true;
      el.nudge.innerHTML = "";
    }
    // If more are stacked up, show the next one after a breath.
    var next = SW.reminders.peek();
    current = null;
    if (next) setTimeout(function () { present(next); }, 1400);
  }

  /* ---------------------------------------------------------------- *
   * Little DOM helpers
   * ---------------------------------------------------------------- */

  function node(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function button(text, cls, fn) {
    var b = node("button", cls, text);
    b.type = "button";
    b.addEventListener("click", fn);
    return b;
  }

  SW.pet = {
    mount: mount,
    paint: paint,
    svg: svg,
    mood: mood,
    react: react,
    speak: speak,
    hush: hush,
    present: present,
    close: close,
    get current() { return current; }
  };
})();
