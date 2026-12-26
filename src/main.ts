import "./style.css";
import { AudioSession } from "./audio";
import { Indicator } from "./detector";
import { cents, hz, midi, nearest, note, presets, type Tuning } from "./music";
import { read, save, choices } from "./store";
import { el, icon, gauge, escape } from "./ui";
import { library, settings } from "./pages";

const state = read();
const all = () => [...presets, ...state.custom];
let tuning = all().find((t) => t.id === state.active)!;
let mode = state.lastMode,
  index = 0,
  chromatic = 69;
let lastConfirmation = -1,
  missingSince = 0;
const indicator = new Indicator();
const zone = gauge();
const audio = new AudioSession(measure, buttons);
const target = () => (mode === "Chromatic" ? chromatic : tuning.notes[index]);
const label = (m: number, t = tuning) =>
  note(
    m,
    state.notation === "Flats" ||
      (state.notation === "Auto" && mode !== "Chromatic" && !!t.flats),
  );
function persist() {
  if (!save(state))
    el("warning").textContent = "Storage unavailable. Changes are temporary.";
  const light =
    state.theme === "Light" ||
    (state.theme === "System" &&
      matchMedia("(prefers-color-scheme: light)").matches);
  document.body.classList.toggle("light", light);
  document.body.classList.toggle("reduced", state.reduced);
  document
    .querySelector("meta[name=theme-color]")!
    .setAttribute("content", light ? "#f5f5f0" : "#11191b");
  zone(state.tolerance);
}
matchMedia("(prefers-color-scheme: light)").addEventListener("change", persist);
function buttons() {
  const { active, reference } = audio;
  el("mic").innerHTML =
    icon(active ? "mic" : "off") +
    (active ? (reference ? "Paused" : "Mic on") : "Mic off");
  el("mic").classList.toggle("on", active && !reference);
  el("start").innerHTML =
    icon(active ? "stop" : "mic") + (active ? "Stop tuning" : "Start tuning");
  el("tone").innerHTML =
    icon(reference ? "stop" : "tone") +
    (reference ? "Stop tone" : "Reference tone");
}
function toggle() {
  if (audio.active) audio.close();
  else void audio.start(state.sensitivity, state.awake);
}
el("mic").onclick = el("start").onclick = toggle;
el("tone").onclick = () =>
  audio.reference
    ? audio.stopTone()
    : audio.play(hz(target(), state.a), state.volume);
function selectMode(next: string) {
  audio.stopTone();
  mode = next;
  if (state.lastMode !== next) {
    state.lastMode = next;
    persist();
  }
  lastConfirmation = -1;
  el("modes").innerHTML = choices.mode
    .map((m) => `<button aria-pressed="${mode === m}">${m}</button>`)
    .join("");
  strings();
  measure(audio.active ? "Play a string" : "");
}
el("modes").onclick = (e) => {
  if (e.target instanceof HTMLButtonElement) {
    selectMode(e.target.textContent!);
    el("modes")
      .querySelector<HTMLButtonElement>("[aria-pressed=true]")
      ?.focus();
  }
};
function strings() {
  const row = el("strings");
  if (mode === "Chromatic") {
    row.innerHTML = `<button aria-label="Previous semitone" data-step="-1">−</button><span id="chromatic">Reference · ${label(chromatic)}</span><button aria-label="Next semitone" data-step="1">+</button>`;
    return;
  }
  row.innerHTML = tuning.notes
    .map(
      (m, i) =>
        `<button data-index="${i}" aria-label="String ${tuning.notes.length - i}, ${label(m)}" aria-pressed="${index === i}">${label(m).slice(0, -1)}<small>${tuning.notes.length - i}</small></button>`,
    )
    .join("");
}
el("strings").onclick = (e) => {
  const btn = (e.target as Element).closest("button");
  if (!btn) return;
  if (btn.dataset.step) {
    chromatic = Math.max(
      23,
      Math.min(84, chromatic + Number(btn.dataset.step)),
    );
    selectMode(mode);
  } else {
    index = Number(btn.dataset.index);
    selectMode("Manual");
  }
  el("strings")
    .querySelector<HTMLButtonElement>(
      btn.dataset.step
        ? `[data-step="${btn.dataset.step}"]`
        : "[aria-pressed=true]",
    )
    ?.focus();
};
function write(id: string, value: string) {
  if (el(id).textContent !== value) el(id).textContent = value;
}
function measure(value: number | string) {
  let message = "",
    color = "var(--accent)",
    delta = 0,
    details = "",
    pitch = target();
  if (typeof value === "string") {
    indicator.reset();
    if (!missingSince) missingSince = performance.now();
    if (!audio.active) lastConfirmation = -1;
    if (performance.now() - missingSince > 650) lastConfirmation = -1;
    message = value || "Ready to tune";
    details = "Target note";
  } else {
    missingSince = 0;
    if (mode === "Automatic") {
      const next = nearest(value, tuning.notes, state.a, index);
      if (index !== next) {
        index = next;
        indicator.reset();
        Array.from(el("strings").children).forEach((b, i) =>
          b.setAttribute("aria-pressed", String(i === index)),
        );
      }
    }
    pitch = midi(value, state.a);
    if (mode === "Chromatic" && chromatic !== pitch) {
      chromatic = pitch;
      indicator.reset();
      write("chromatic", "Reference · " + label(pitch));
    }
    delta = cents(value, hz(target(), state.a));
    const tuned = indicator.update(delta, state.tolerance);
    const far = Math.abs(delta) > 50;
    message = tuned
      ? "In tune"
      : Math.abs(delta) <= state.tolerance
        ? "Checking pitch"
        : delta < 0
          ? "↑ Tune up"
          : "↓ Tune down";
    if (far)
      message =
        mode === "Automatic" && Math.abs(delta) > 300
          ? "Outside tuning range"
          : message + " to " + label(target()) + " · Off scale";
    color = tuned ? "var(--green)" : "var(--amber)";
    details = [
      state.frequency ? value.toFixed(2) + " Hz" : "",
      state.deviation
        ? (delta >= 0.05 ? "+" : "") +
          (Math.abs(delta) < 0.05 ? 0 : delta).toFixed(1) +
          " ¢"
        : "",
    ]
      .filter(Boolean)
      .join("  ·  ");
    if (tuned && state.confirm && lastConfirmation !== target()) {
      lastConfirmation = target();
      audio.play(880, state.volume * 0.5, true);
    }
    if (Math.abs(delta) > 10) lastConfirmation = -1;
  }
  const name = label(pitch);
  if (el("pitch").textContent !== name)
    el("pitch").innerHTML =
      name.slice(0, -1) + "<sub>" + name.at(-1) + "</sub>";
  write("measures", details);
  write("status", message);
  el("instrument").style.setProperty("--signal", color);
  el("pointer").style.transform =
    "rotate(" + Math.max(-50, Math.min(50, delta)) * 1.44 + "deg)";
}
const pages = ["tuner", "library", "settings"];
const nav = document.querySelector("nav")!;
nav.innerHTML = (["Tuner", "Tunings", "Settings"] as const)
  .map((n, i) => `<button data-page="${i}">${icon(n)}${n}</button>`)
  .join("");
nav.onclick = (e) => {
  const b = (e.target as Element).closest("button");
  if (b) show(Number(b.dataset.page));
};
function activate(t: Tuning) {
  tuning = t;
  index = 0;
  state.active = t.id;
  state.recent = [t.id, ...state.recent.filter((id) => id !== t.id)].slice(
    0,
    6,
  );
  if (mode === "Chromatic") mode = "Automatic";
  persist();
  show(0);
}
const openLibrary = library(state, all, persist, activate);
function show(page: number) {
  audio.close();
  pages.forEach((id, i) => {
    el(id).hidden = i !== page;
    nav.children[i].setAttribute("aria-current", page === i ? "page" : "false");
  });
  el("mic").hidden = page !== 0;
  if (page === 0) {
    tuning = all().find((t) => t.id === state.active) ?? presets[0];
    if (index >= tuning.notes.length) index = 0;
    el("preset").innerHTML =
      icon("guitar") +
      "<span>" +
      escape(tuning.id === presets[0].id ? "Standard tuning" : tuning.name) +
      "</span>" +
      icon("down");
    el("calibration").innerHTML = icon("fork") + "A4 · " + state.a + " Hz";
    selectMode(mode);
  }
  if (page === 1) openLibrary();
  if (page === 2)
    settings(state, persist, () => {
      mode = state.lastMode = state.mode;
      index = 0;
    });
  window.scrollTo(0, 0);
}
el("preset").onclick = () => show(1);
el("calibration").onclick = () => {
  show(2);
  el("a").focus();
};
document.addEventListener("visibilitychange", () => {
  if (document.hidden) audio.close();
});
window.addEventListener("pagehide", () => audio.close());
persist();
show(0);
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker
    .register("./sw.js")
    .catch(() =>
      write("warning", "Offline installation failed. Reload online to retry."),
    );
}
