import { version } from "../package.json";
import { microphonePermission } from "./audio";
import { choices, resetPreferences, type read } from "./store";
import { el, icon } from "./ui";
import "./settings.css";

type State = ReturnType<typeof read>;
const right = icon("down");
const info = icon("info");
const notes = {
  permission: {
    title: "Microphone permission",
    text: "Resonance remembers whether to start listening automatically. Your browser and operating system control microphone access. iOS may ask again when you reopen Resonance. Safari may let you adjust microphone access in Website Settings. A Home Screen app may have separate permissions.",
  },
  privacy: {
    title: "Privacy",
    text: "Microphone audio is processed on your device. Resonance never saves recordings or sends audio anywhere. No accounts, analytics or advertising. Preferences and custom tunings stay in local storage. Your browser and operating system manage microphone permission.",
  },
  install: {
    title: "Installation & offline use",
    text: "On iPhone, open Resonance in Safari. Tap Share, then Add to Home Screen. Enable Open as Web App if offered and tap Add. Open the installed app online once to cache it. You can then tune offline while the cache is available. Your browser may still require a tap or microphone permission.",
  },
  licenses: {
    title: "Open-source licenses",
    text: "Resonance is built with TypeScript and Vite. Pitchy and fft.js are bundled locally under the MIT license.",
  },
};

export async function refreshPermission() {
  const value = document.getElementById("permissionValue");
  if (value) value.textContent = await microphonePermission();
}

function toggle(
  s: State,
  key: keyof State,
  title: string,
  detail = "",
  disabled = false,
) {
  return `<label class="setting"><span>${title}${detail ? `<small>${detail}</small>` : ""}</span>
 <input type="checkbox" role="switch" id="${key}" ${s[key] ? "checked" : ""} ${disabled ? "disabled" : ""}></label>`;
}
function chosen(key: keyof typeof choices, value: string | number) {
  if (key === "tolerance")
    return ["Precision ±1¢", "Standard ±2¢", "Relaxed ±5¢"][
      choices.tolerance.indexOf(Number(value))
    ];
  return value === "Auto" ? "Automatic" : String(value);
}
function pick(s: State, key: keyof typeof choices, title: string) {
  const labels = [
    "Precision · ±1 cent",
    "Standard · ±2 cents",
    "Relaxed · ±5 cents",
  ];
  return `<label class="setting choice"><span>${title}</span>
 <span class="value" aria-hidden="true"><span id="${key}Value">${chosen(key, s[key])}</span>${right}</span>
 <select id="${key}" aria-label="${title}">${choices[key].map((v, i) => `<option value="${v}" ${v === s[key] ? "selected" : ""}>${key === "tolerance" ? labels[i] : chosen(key, v)}</option>`).join("")}</select></label>`;
}

export function settings(
  s: State,
  save: () => void,
  resetSession: () => void,
  directCalibration = false,
) {
  const page = el("settings");
  const header = document.querySelector("header")!;
  let position = 0;
  function screen(html: string, back?: () => void, parent = "Settings") {
    header.hidden = !!back;
    page.onchange = null;
    page.innerHTML =
      (back ? `<button id="back">${right}${parent}</button>` : "") + html;
    if (back) el("back").onclick = back;
    window.scrollTo(0, 0);
    const title = page.querySelector("h2")!;
    title.tabIndex = -1;
    title.focus({ preventScroll: true });
  }
  function restore(id: string) {
    root();
    window.scrollTo(0, position);
    el(id).focus({ preventScroll: true });
  }
  function root() {
    screen(`<h2>Settings</h2>
  <h3>Appearance</h3>
  <div class="group themes" role="group" aria-label="Appearance">
    ${choices.theme.map((theme) => `<button aria-pressed="${s.theme === theme}">${theme}</button>`).join("")}
  </div>
  <h3>Microphone</h3>
  <div class="group">
    ${toggle(s, "automaticMic", "Automatic microphone", "Listen when the tuner opens.")}
    ${pick(s, "sensitivity", "Sensitivity")}
    <button class="setting" id="permission">Permission<span class="value muted"><span id="permissionValue">System managed</span>${info}</span></button>
  </div>
  <h3>Tuning</h3>
  <div class="group">
    <button class="setting" id="pitchSettings">A4 calibration<span class="value forward accent">${s.a} Hz ${right}</span></button>
    ${pick(s, "tolerance", "Tuning precision")}
    ${pick(s, "startup", "Startup mode")}
    ${pick(s, "notation", "Note notation")}
    ${toggle(s, "remember", "Remember tuning")}
  </div>
  <h3>Display</h3>
  <div class="group">
    ${toggle(s, "awake", "Keep screen awake", navigator.wakeLock ? "" : "Unavailable on this device", !navigator.wakeLock)}
    ${toggle(s, "frequency", "Show frequency")}
    ${toggle(s, "deviation", "Show cents")}
    ${toggle(s, "reduced", "Reduce motion")}
  </div>
  <h3>Audio Feedback</h3>
  <div class="group">${toggle(s, "confirm", "In-tune chime", "Play a sound when a string is tuned.")}</div>
  <h3>General</h3>
  <div class="group"><button class="setting" id="about">${info}About Resonance<span class="value forward muted">${version} ${right}</span></button></div>
  <p class="motto">Precision in simplicity.</p>`);
    void refreshPermission();
    const themes = page.querySelectorAll<HTMLButtonElement>(".themes button");
    themes.forEach(
      (b) =>
        (b.onclick = () => {
          s.theme = b.textContent!;
          themes.forEach((other) =>
            other.setAttribute("aria-pressed", String(b === other)),
          );
          save();
        }),
    );
    page.onchange = (e) => {
      const input = e.target;
      if (input instanceof HTMLInputElement)
        Object.assign(s, { [input.id]: input.checked });
      if (input instanceof HTMLSelectElement) {
        const key = input.id as keyof typeof choices;
        const value = key === "tolerance" ? Number(input.value) : input.value;
        Object.assign(s, { [key]: value });
        el(key + "Value").textContent = chosen(key, value);
      }
      save();
    };
    el("permission").onclick = () => {
      position = scrollY;
      showInfo("permission");
    };
    el("about").onclick = () => {
      position = scrollY;
      about();
    };
    el("pitchSettings").onclick = () => {
      position = scrollY;
      calibration();
    };
  }
  function calibration() {
    screen(
      `<h2>Calibration</h2>
    <div class="group reference">
     <h3>Reference pitch</h3>
     <output for="a" id="frequencyValue">${s.a} Hz</output>
     <div class="stepper"><button id="minus" aria-label="Decrease by one hertz">−</button>A4<button id="plus" aria-label="Increase by one hertz">+</button></div>
     <div class="scale">415<input type="range" id="a" min="415" max="466" step="1" aria-label="A4 frequency in hertz" value="${s.a}">466</div>
     <button id="resetA">Reset to 440 Hz</button>
    </div>
    <p>A4 sets the reference frequency for every note in Resonance. Standard concert pitch is 440 Hz.</p>`,
      () => restore("pitchSettings"),
    );
    const slider = el("a") as HTMLInputElement;
    function set(value: number) {
      slider.value = String(value);
      s.a = slider.valueAsNumber;
      el("frequencyValue").textContent = s.a + " Hz";
      save();
    }
    slider.oninput = () => set(slider.valueAsNumber);
    el("minus").onclick = () => set(s.a - 1);
    el("plus").onclick = () => set(s.a + 1);
    el("resetA").onclick = () => set(440);
  }
  function about() {
    screen(
      `<div class="brand">
   <img src="./icons/180.png" width="78" height="78" alt="">
   <h2 aria-label="About Resonance">Resonance</h2>
   <p>Version ${version}</p><p>Precision in simplicity.</p>
  </div>
  <div class="group details">
   <button class="setting" id="privacy">${icon("shield")}Privacy<span class="value forward">${right}</span></button>
   <button class="setting" id="install">${icon("phone")}Installation &amp; offline use<span class="value forward">${right}</span></button>
   <button class="setting" id="licenses">${icon("code")}Open-source licenses<span class="value forward">${right}</span></button>
   <button class="setting destructive" id="resetPrefs">${icon("reset")}Reset preferences</button>
  </div>
  <p class="motto">No ads. No subscriptions. Just tuning.</p>
  <dialog aria-labelledby="confirmTitle" aria-describedby="confirmText">
    <h3 id="confirmTitle">Reset preferences?</h3>
    <p id="confirmText">Restore appearance, microphone, tuning, display and chime defaults. Automatic microphone will be on next time you open Tuner. Custom tunings, favorites and recent tunings will be kept.</p>
    <button id="cancelReset" autofocus>Cancel</button><button class="destructive" id="confirmReset">Reset preferences</button>
  </dialog>`,
      () => restore("about"),
    );
    for (const key of ["privacy", "install", "licenses"] as const)
      el(key).onclick = () => showInfo(key);
    const dialog = page.querySelector("dialog")!;
    el("resetPrefs").onclick = () => dialog.showModal();
    el("cancelReset").onclick = () => dialog.close();
    el("confirmReset").onclick = () => {
      resetPreferences(s);
      resetSession();
      save();
      dialog.close();
    };
  }
  function showInfo(key: keyof typeof notes) {
    const item = notes[key];
    screen(
      `<h2>${item.title}</h2><p>${item.text}</p>${key === "licenses" ? '<pre id="notices"></pre>' : ""}`,
      key === "permission"
        ? () => restore("permission")
        : () => {
            about();
            el(key).focus();
          },
      key === "permission" ? "Settings" : "About Resonance",
    );
    if (key === "licenses") {
      const target = el("notices");
      fetch("./licenses.txt")
        .then((r) => {
          if (!r.ok) throw new Error();
          return r.text();
        })
        .then((text) => (target.textContent = text))
        .catch(
          () =>
            (target.innerHTML =
              '<a href="./licenses.txt">Read license notices</a>'),
        );
    }
  }
  if (directCalibration) calibration();
  else root();
}
