(() => {
  "use strict";

  const KEY = "luqman-reduced-motion";
  const root = document.documentElement;
  const systemReduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");

  const bar = document.querySelector("#progress-bar");
  const hero = document.querySelector("#hero");
  const sequence = document.querySelector("#sequence");
  const stage = sequence && sequence.querySelector(".seq-stage");
  const panels = sequence && sequence.querySelector("#seq-panels");
  const projects = sequence ? Array.from(sequence.querySelectorAll(".project")) : [];
  const steps = sequence ? Array.from(sequence.querySelectorAll(".seq-steps button")) : [];
  const toggles = Array.from(document.querySelectorAll(".motion-toggle"));
  const reveals = Array.from(document.querySelectorAll("[data-progress]"));

  const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
  const pointer = { x: 0, y: 0 };
  const eased = { x: 0, y: 0 };

  let stored = null;
  try { stored = localStorage.getItem(KEY); } catch (_) {}
  let reduced = stored === null ? systemReduced.matches : stored === "true";
  let explicit = stored !== null;
  let frameId = 0;
  let frameTimer = 0;
  let active = -1;

  const pinned = () => Boolean(sequence && sequence.classList.contains("is-pinned"));

  function schedule() {
    if (frameId || frameTimer) return;
    frameId = requestAnimationFrame(frame);
    frameTimer = window.setTimeout(() => {
      if (frameId) cancelAnimationFrame(frameId);
      frameId = 0;
      frameTimer = 0;
      frame();
    }, 32);
  }

  function setActive(index) {
    if (index === active) return;
    active = index;
    projects.forEach((project, i) => {
      project.classList.toggle("is-active", i === index);
      project.classList.toggle("is-past", i < index);
    });
    steps.forEach((step, i) => {
      const selected = i === index;
      if (selected) step.setAttribute("aria-current", "step");
      else step.removeAttribute("aria-current");
      step.setAttribute("aria-selected", String(selected));
      step.tabIndex = selected ? 0 : -1;
    });
    syncProjectA11y();
  }

  function syncProjectA11y() {
    const hideInactive = pinned();
    projects.forEach((project, i) => {
      if (hideInactive && i !== active) project.setAttribute("aria-hidden", "true");
      else project.removeAttribute("aria-hidden");
      project.inert = hideInactive && i !== active;
    });
  }

  /* The only animation loop. It runs on demand and stops once values settle. */
  function frame() {
    if (frameTimer) clearTimeout(frameTimer);
    frameTimer = 0;
    frameId = 0;

    // Read
    const viewport = window.innerHeight;
    const max = root.scrollHeight - viewport;
    const page = max > 0 ? clamp(window.scrollY / max) : 0;
    const heroRect = hero && hero.getBoundingClientRect();
    const revealRects = reveals.map((element) => element.getBoundingClientRect());
    let sequenceProgress = null;
    if (pinned() && stage) {
      const travel = sequence.offsetHeight - stage.offsetHeight;
      sequenceProgress = travel > 0 ? clamp(-sequence.getBoundingClientRect().top / travel) : 0;
    }

    // Write
    if (bar) bar.style.transform = `scaleX(${page})`;

    if (!reduced) {
      if (heroRect && heroRect.bottom > 0 && heroRect.height > 0) {
        eased.x += (pointer.x - eased.x) * 0.09;
        eased.y += (pointer.y - eased.y) * 0.09;
        hero.style.setProperty("--mx", eased.x.toFixed(4));
        hero.style.setProperty("--my", eased.y.toFixed(4));
        hero.style.setProperty("--scroll", clamp(-heroRect.top / heroRect.height).toFixed(4));
        if (Math.abs(pointer.x - eased.x) > 0.002 || Math.abs(pointer.y - eased.y) > 0.002) schedule();
      }
      reveals.forEach((element, i) => {
        const rect = revealRects[i];
        const distance = Math.max(1, Math.min(rect.height, viewport) * 0.7);
        element.style.setProperty("--enter", clamp((viewport - rect.top) / distance).toFixed(4));
      });
    }

    if (sequenceProgress !== null && projects.length) {
      const position = sequenceProgress * projects.length;
      const index = Math.min(projects.length - 1, Math.floor(position));
      setActive(index);
      stage.style.setProperty("--local", clamp(position - index).toFixed(4));
      steps.forEach((step, i) => step.style.setProperty("--fill", clamp(position - i).toFixed(4)));
    }
  }

  /* Pin only when every project fits inside the stage; otherwise keep the list. */
  function layout() {
    if (!sequence || !stage || !panels || !projects.length) return;
    if (reduced) {
      sequence.classList.remove("is-pinned");
      syncProjectA11y();
      return;
    }
    sequence.classList.add("is-pinned");
    if (active < 0) setActive(0);
    const room = panels.clientHeight;
    const tooTall = projects.some((project) => project.offsetHeight > room + 1);
    const tooWide = stage.scrollWidth > stage.clientWidth + 1;
    if (tooTall || tooWide) sequence.classList.remove("is-pinned");
    syncProjectA11y();
  }

  function setReduced(value) {
    reduced = value;
    root.classList.toggle("is-reduced", value);
    root.classList.toggle("motion-on", !value && explicit);
    toggles.forEach((button) => button.setAttribute("aria-pressed", String(value)));
    if (value) {
      pointer.x = pointer.y = eased.x = eased.y = 0;
      if (hero) ["--mx", "--my", "--scroll"].forEach((name) => hero.style.removeProperty(name));
      reveals.forEach((element) => element.style.removeProperty("--enter"));
    }
    layout();
    schedule();
  }

  toggles.forEach((button) => {
    button.hidden = false;
    button.addEventListener("click", () => {
      explicit = true;
      try { localStorage.setItem(KEY, String(!reduced)); } catch (_) {}
      setReduced(!reduced);
      button.scrollIntoView({ block: "nearest", behavior: "auto" });
    });
  });

  steps.forEach((step, index) => {
    step.addEventListener("click", () => {
      if (!pinned() || !stage) return;
      setActive(index);
      const travel = sequence.offsetHeight - stage.offsetHeight;
      const start = window.scrollY + sequence.getBoundingClientRect().top;
      window.scrollTo({
        top: start + travel * ((index + 0.5) / projects.length),
        behavior: reduced ? "auto" : "smooth"
      });
    });
    step.addEventListener("keydown", (event) => {
      let next = null;
      if (event.key === "ArrowRight" || event.key === "ArrowDown") next = (index + 1) % steps.length;
      if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = (index - 1 + steps.length) % steps.length;
      if (event.key === "Home") next = 0;
      if (event.key === "End") next = steps.length - 1;
      if (next === null) return;
      event.preventDefault();
      steps[next].focus();
      steps[next].click();
    });
  });

  if (hero) {
    hero.addEventListener("pointermove", (event) => {
      if (reduced || !finePointer.matches || event.pointerType !== "mouse") return;
      const rect = hero.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointer.x = clamp((event.clientX - rect.left) / rect.width) - 0.5;
      pointer.y = clamp((event.clientY - rect.top) / rect.height) - 0.5;
      schedule();
    }, { passive: true });
    hero.addEventListener("pointerleave", () => {
      pointer.x = pointer.y = 0;
      schedule();
    }, { passive: true });
  }

  if (systemReduced.addEventListener) {
    systemReduced.addEventListener("change", (event) => {
      if (!explicit) setReduced(event.matches);
    });
  }

  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", () => { layout(); schedule(); }, { passive: true });
  window.addEventListener("load", () => { layout(); schedule(); });
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => { layout(); schedule(); });
  }

  setReduced(reduced);
})();