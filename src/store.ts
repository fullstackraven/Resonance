import { presets, valid, type Tuning } from "./music";
export const choices = {
  theme: ["Dark", "Light", "System"],
  mode: ["Automatic", "Manual", "Chromatic"],
  notation: ["Auto", "Sharps", "Flats"],
  sensitivity: ["Automatic", "Low", "Normal", "High"],
  tolerance: [1, 2, 5],
};
export const defaults = {
  theme: "Dark",
  mode: "Automatic",
  lastMode: "Automatic",
  rememberMode: false,
  notation: "Auto",
  sensitivity: "Automatic",
  tolerance: 2,
  a: 440,
  volume: 30,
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
    if (Number.isInteger(raw.volume) && raw.volume >= 0 && raw.volume <= 100)
      state.volume = raw.volume;
    if (state.rememberMode && choices.mode.includes(raw.lastMode))
      state.lastMode = raw.lastMode;
    else state.lastMode = state.mode;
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
