import "./style.css";
import { AudioSession, type MicState } from "./audio";
import { Session, quickTunings } from "./session";
import { note, presets, type Tuning } from "./music";
import { read, save, modes } from "./store";
import { el, icon, gauge, escape } from "./ui";
import { library } from "./pages";
import { settings, refreshPermission } from "./settings";

const state = read();
const all = () => [...presets, ...state.custom];
const session = new Session(
  all().find((t) => t.id === state.active)!,
  state,
);
let mode = state.lastMode,
  away = false;
const zone = gauge();
const audio = new AudioSession(state, measure, microphone);
const label = (m: number, t = session.tuning) =>
  note(
    m,
    state.notation === "Flats" || (state.notation === "Auto" && !!t.flats),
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
const micLabels: Record<MicState, string> = {
  idle: "Inactive",
  manual: "Mic off",
  recovering: "Resuming",
  starting: "Initializing",
  live: "Listening",
  blocked: "Activation needed",
  denied: "Permission required",
  unavailable: "Mic unavailable",
  interrupted: "Interrupted",
};
const hints: Record<MicState, string> = {
  idle: "",
  manual: "Tap below to begin listening",
  recovering: "Restoring audio…",
  starting: "Waiting for microphone",
  live: "Play a string",
  blocked: "Tap below to begin listening",
  denied: "Allow microphone access in site or device settings, then retry.",
  unavailable: "Check your microphone and use HTTPS.",
  interrupted: "Audio interrupted. Tap to reconnect.",
};
function microphone(state: MicState) {
  if (state !== "live") {
    session.reset();
    updateStrings();
  }
  el("mic").classList.toggle("on", state === "live");
  el("enable").textContent = ["unavailable", "interrupted", "denied"].includes(
    state,
  )
    ? "Retry microphone"
    : "Enable microphone";
  el("enable").hidden =
    !["manual", "blocked", "denied", "interrupted", "unavailable"].includes(
      state,
    ) ||
    !navigator.mediaDevices?.getUserMedia ||
    typeof AudioContext === "undefined";
  measure("");
}
function sync(gesture = false) {
  audio.sync(!el("tuner").hidden, !document.hidden && !away, gesture);
}
el("enable").onclick = () => sync(true);

el("modes").innerHTML = modes.map((m) => `<button>${m}</button>`).join("");
function selectMode(next: string) {
  mode = next;
  if (state.lastMode !== next) {
    state.lastMode = next;
    persist();
  }
  for (const b of el("modes").children)
    b.setAttribute("aria-pressed", String(b.textContent === mode));
  el("bank").hidden = mode === "Chromatic";
  el("tuner").classList.toggle("chromatic", mode === "Chromatic");
  write("detection", mode === "Manual" ? "Manual selection" : "Auto detection");
  updateStrings();
  measure("");
}
el("modes").onclick = (e) => {
  if (e.target instanceof HTMLButtonElement) selectMode(e.target.textContent!);
};
function strings() {
  const { notes } = session.tuning;
  el("strings").innerHTML = notes
    .map(
      (m, i) =>
        `<button data-index="${i}" aria-label="String ${notes.length - i}, ${label(m)}"><small>${notes.length - i}</small>${label(m).slice(0, -1)}<span></span></button>`,
    )
    .join("");
}
function updateStrings() {
  Array.from(el("strings").children).forEach((b, i) => {
    b.setAttribute("aria-pressed", String(session.index === i));
    b.classList.toggle("completed", session.completed.has(i));
    b.setAttribute(
      "aria-description",
      session.completed.has(i) ? "Tuned this session" : "",
    );
  });
}
el("strings").onclick = (e) => {
  const btn = (e.target as Element).closest("button");
  if (!btn) return;
  session.index = Number(btn.dataset.index);
  selectMode("Manual");
};
function write(id: string, value: string) {
  if (el(id).textContent !== value) el(id).textContent = value;
}
function measure(value: number | string) {
  const index = session.index,
    count = session.completed.size;
  const reading = session.measure(value, mode);
  if (index !== session.index || count !== session.completed.size)
    updateStrings();
  const detecting = value === "Detecting pitch";
  write("mic", detecting ? "Detecting" : micLabels[audio.state]);
  const pointer = el("pointer");
  pointer.style.opacity = reading ? "1" : "0";
  let message = detecting ? "Hold the note" : hints[audio.state];
  let color = "var(--muted)";
  const targetOnly = !reading && audio.state === "live" && mode !== "Chromatic";
  let name = targetOnly ? label(session.tuning.notes[session.index]) : "—";
  el("instrument").classList.toggle("neutral", !reading);
  if (reading) {
    const { pitch, target, delta, tuned, chime } = reading;
    name =
      mode === "Chromatic"
        ? note(pitch, state.notation === "Flats")
        : label(pitch);
    message = tuned
      ? "✓ In tune"
      : Math.abs(delta) <= state.tolerance
        ? "Checking pitch"
        : delta < 0
          ? "↑ Tune up"
          : "↓ Tune down";
    if (Math.abs(delta) > 50)
      message =
        mode === "Automatic" && Math.abs(delta) > 300
          ? "Outside tuning range"
          : message + " to " + label(target) + " · Off scale";
    color = tuned
      ? "var(--green)"
      : Math.abs(delta) <= state.tolerance
        ? "var(--accent)"
        : "var(--amber)";
    pointer.style.transform =
      "rotate(" + Math.max(-50, Math.min(50, delta)) * 1.44 + "deg)";
    if (chime && state.confirm) audio.chime();
  }
  if (el("pitch").textContent !== name)
    el("pitch").innerHTML =
      name !== "—"
        ? name.slice(0, -1) + "<sub>" + name.at(-1) + "</sub>"
        : name;
  write(
    "measures",
    targetOnly
      ? "Target note"
      : reading && state.frequency
        ? Number(value).toFixed(2) + " Hz"
        : "",
  );
  const d = reading?.delta ?? 0;
  write(
    "cents",
    reading && state.deviation
      ? (d >= 0.05 ? "+" : "") + (Math.abs(d) < 0.05 ? 0 : d).toFixed(1) + " ¢"
      : "",
  );
  write("status", message);
  el("instrument").style.setProperty("--signal", color);
}

const quick = el("quick"),
  preset = el("preset");
function dismiss(focus = false) {
  quick.inert = true;
  preset.setAttribute("aria-expanded", "false");
  if (focus) preset.focus({ preventScroll: true });
}
preset.onclick = () => {
  if (!quick.inert) return dismiss();
  const list = quickTunings(all(), state);
  quick.innerHTML =
    list
      .map(
        (t) =>
          `<button aria-pressed="${t.id === state.active}"><span>${escape(t.name)}<small>${t.notes.map((m) => label(m, t).slice(0, -1)).join(" ")}</small></span>${t.id === state.active ? "✓" : ""}</button>`,
      )
      .join("") + `<button>Browse all tunings <span>›</span></button>`;
  Array.from(quick.querySelectorAll("button")).forEach(
    (b, i) =>
      (b.onclick = () => {
        dismiss(true);
        if (list[i]) activate(list[i]);
        else show(1);
      }),
  );
  quick.style.setProperty(
    "--top",
    preset.getBoundingClientRect().bottom + 8 + "px",
  );
  quick.inert = false;
  quick.scrollTop = 0;
  preset.setAttribute("aria-expanded", "true");
  quick.querySelector("button")!.focus({ preventScroll: true });
};
for (const event of ["pointerdown", "focusin"])
  document.addEventListener(event, (e) => {
    if (!quick.inert && !(e.target as Element).closest(".selector")) dismiss();
  });
document.addEventListener("keydown", (e) => {
  if (quick.inert) return;
  if (e.key === "Escape") dismiss(true);
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    const buttons = Array.from(quick.querySelectorAll("button"));
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
    buttons[
      (i + (e.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length
    ].focus();
  }
});
window.addEventListener("resize", () => dismiss());
const pages = ["tuner", "library", "settings"];
const nav = document.querySelector("nav")!;
nav.innerHTML = (["Tuner", "Tunings", "Settings"] as const)
  .map((n, i) => `<button data-page="${i}">${icon(n)}${n}</button>`)
  .join("");
nav.onclick = (e) => {
  const b = (e.target as Element).closest("button");
  if (b && b.getAttribute("aria-current") !== "page")
    show(Number(b.dataset.page));
};
function activate(t: Tuning) {
  session.select(t);
  if (mode === "Chromatic") mode = "Automatic";
  persist();
  show(0);
}
const openLibrary = library(state, all, persist, activate);
function show(page: number, calibration = false) {
  document.querySelector("header")!.hidden = false;
  dismiss();
  pages.forEach((id, i) => {
    el(id).hidden = i !== page;
    nav.children[i].setAttribute("aria-current", page === i ? "page" : "false");
  });
  el("mic").hidden = page !== 0;
  if (page === 0) {
    const tuning = (session.tuning =
      all().find((t) => t.id === state.active) ?? presets[0]);
    if (session.index >= tuning.notes.length) session.index = 0;
    preset.innerHTML = `<span><small>${tuning.group} tuning</small><strong>${escape(tuning.name)}</strong></span>${icon("down")}`;
    strings();
    el("calibration").innerHTML = icon("fork") + "A4 · " + state.a + " Hz";
    selectMode(mode);
  }
  sync();
  if (page === 1) openLibrary();
  window.scrollTo(0, 0);
  if (page === 2)
    settings(
      state,
      persist,
      () => {
        session.reset();
        session.index = 0;
        mode = state.lastMode;
      },
      calibration,
    );
}
el("calibration").onclick = () => show(2, true);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) dismiss();
  else if (!el("settings").hidden) void refreshPermission();
  sync();
});
window.addEventListener("pagehide", () => {
  away = true;
  dismiss();
  sync();
});
window.addEventListener("pageshow", () => {
  away = false;
  sync();
});
persist();
show(0);
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker
    .register("./sw.js")
    .catch(() =>
      write("warning", "Offline installation failed. Reload online to retry."),
    );
}
