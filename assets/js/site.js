/* Landing-page demo only. The real app loads reminders.js and app.js too. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };

  /* ---- theme ---- */
  var media = window.matchMedia("(prefers-color-scheme: dark)");
  function setTheme(dark) {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    $("btn-theme").textContent = dark ? "☀️" : "🌙";
  }
  setTheme(media.matches);
  media.addEventListener("change", function (e) { setTheme(e.matches); });
  $("btn-theme").addEventListener("click", function () {
    setTheme(document.documentElement.dataset.theme !== "dark");
  });

  /* ---- sticky header hairline ---- */
  window.addEventListener("scroll", function () {
    $("site-head").classList.toggle("is-stuck", window.scrollY > 8);
  }, { passive: true });

  /* ---- reveal on scroll ---- */
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (e.isIntersecting) { e.target.classList.add("is-in"); io.unobserve(e.target); }
    });
  }, { rootMargin: "-40px" });
  document.querySelectorAll(".reveal").forEach(function (n) { io.observe(n); });

  /* ---- the demo bubble cycles through real reminders ---- */
  var SCRIPT = [
    { mood: "thirsty", icon: "💧", label: "Drink a glass of water",
      message: "A glass now keeps the afternoon slump away.", next: "Next: rest your eyes, in 18 min" },
    { mood: "settled", icon: "👀", label: "Rest your eyes",
      message: "Look at something 20 feet away for 20 seconds. That is all.", next: "Next: stand up and stretch, in 34 min" },
    { mood: "happy", icon: "🧘", label: "Stand up and stretch",
      message: "Roll your shoulders back, unclench your jaw, take one slow breath.", next: "Next: lunch, in 1 h 12 min" },
    { mood: "proud", icon: "💊", label: "Take your tablet",
      message: "Take it now and mark it off, so you know you did.", next: "Next: wrap up and log off, at 17:30" },
    { mood: "sleepy", icon: "🌇", label: "Wrap up and log off",
      message: "Write tomorrow's first task down, then close the laptop.", next: "Nothing else today. Go home." }
  ];

  var at = 0;
  var demoPet = $("demo-pet");

  function showStep(i) {
    var s = SCRIPT[i % SCRIPT.length];
    demoPet.innerHTML = SW.pet.svg(s.mood, 3);
    $("demo-label").textContent = s.label;
    $("demo-message").textContent = s.message;
    $("demo-next").textContent = s.next;
    // replay the hop
    var wrap = demoPet.parentElement;
    wrap.style.animation = "none";
    void wrap.offsetWidth;
    wrap.style.animation = "";
  }

  showStep(0);
  var auto = setInterval(function () { showStep(++at); }, 4200);

  function advance() {
    clearInterval(auto);
    showStep(++at);
  }
  $("demo-done").addEventListener("click", advance);
  $("demo-snooze").addEventListener("click", advance);

  /* ---- the grown-up Pip ---- */
  var MOODS = ["happy", "proud", "settled", "thirsty", "sleepy", "worried"];
  var moodAt = 0;
  var grown = $("pip-grown");
  grown.innerHTML = SW.pet.svg("happy", 5);
  $("pip-cycle").addEventListener("click", function () {
    moodAt = (moodAt + 1) % MOODS.length;
    grown.innerHTML = SW.pet.svg(MOODS[moodAt], 5);
    this.textContent = "Pip looks " + MOODS[moodAt];
  });
})();

/* The hero card leans toward the pointer. Values are -1..1 so the CSS
   decides how many degrees that is worth; the stage resets when the
   pointer leaves so the card settles back to square. */
(function () {
  var stage = document.getElementById("demo3d");
  if (!stage) return;
  if (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  var card = stage.querySelector(".demo3d__card");
  var hero = stage.closest(".hero") || stage;

  hero.addEventListener("pointermove", function (e) {
    var r = hero.getBoundingClientRect();
    card.style.setProperty("--mx", ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
    card.style.setProperty("--my", ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
  });
  hero.addEventListener("pointerleave", function () {
    card.style.setProperty("--mx", 0);
    card.style.setProperty("--my", 0);
  });
})();
