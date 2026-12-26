import { presets, valid, type Tuning } from "./music";
export const modes = ["Automatic", "Manual", "Chromatic"];
export const choices = {
  theme: ["System", "Light", "Dark"],
  startup: [...modes, "Last used mode"],
  notation: ["Auto", "Sharps", "Flats"],
  sensitivity: ["Automatic", "Low", "Normal", "High"],
  tolerance: [1, 2, 5],
};
export const defaults = {
  theme: "Dark",
  startup: "Automatic",
  lastMode: "Automatic",
  automaticMic: true,
  notation: "Auto",
  sensitivity: "Automatic",
  tolerance: 2,
  a: 440,
  remember: true,
  awake: false,
  frequency: true,
  deviation: true,
  reduced: false,
  confirm: false,
  active: presets[0].id,
};
const key = "resonance:v1";
export function read() {
  const state = {
    ...defaults,
    custom: [] as Tuning[],
    favorites: [] as string[],
    recent: [] as string[],
  };
  try {
    const raw = JSON.parse(localStorage.getItem(key) || "{}");
    if (!raw || typeof raw !== "object") return state;
    if (Array.isArray(raw.custom)) state.custom = raw.custom.filter(valid);
    const ids = new Set([...presets, ...state.custom].map((t) => t.id));
    for (const k of ["favorites", "recent"] as const)
      if (Array.isArray(raw[k]))
        state[k] = raw[k].filter((id: string) => ids.has(id));
    for (const [k, v] of Object.entries(defaults)) {
      if (typeof v === "boolean" && typeof raw[k] === "boolean")
        Object.assign(state, { [k]: raw[k] });
    }
    for (const [k, list] of Object.entries(choices))
      if ((list as unknown[]).includes(raw[k]))
        Object.assign(state, { [k]: raw[k] });
    if (Number.isInteger(raw.a) && raw.a >= 415 && raw.a <= 466)
      state.a = raw.a;
    // Preserve the original v1 key and migrate the two legacy startup controls.
    const legacy = modes.includes(raw.mode) ? raw.mode : defaults.startup;
    if (!choices.startup.includes(raw.startup))
      state.startup = raw.rememberMode === true ? "Last used mode" : legacy;
    state.lastMode =
      state.startup === "Last used mode"
        ? modes.includes(raw.lastMode)
          ? raw.lastMode
          : legacy
        : state.startup;
    if (state.remember && ids.has(raw.active)) state.active = raw.active;
  } catch {}
  return state;
}
export function save(s: ReturnType<typeof read>) {
  try {
    localStorage.setItem(key, JSON.stringify(s));
    return true;
  } catch {
    return false;
  }
}

export function resetPreferences(state: ReturnType<typeof read>) {
  Object.assign(state, defaults);
}
