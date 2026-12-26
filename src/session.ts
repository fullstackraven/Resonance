import { Indicator } from "./detector";
import { cents, hz, midi, nearest, type Tuning } from "./music";
import type { read } from "./store";

type Preferences = ReturnType<typeof read>;

export function quickTunings(all: Tuning[], state: Preferences) {
  const byId = new Map(all.map((t) => [t.id, t]));
  const active = byId.get(state.active)!;
  const common = [
    "Standard",
    "Drop D",
    "Half Step Down",
    "Open G",
    "DADGAD",
  ].map((n) => "Guitar-" + n);
  const related = all.filter((t) => t.group === active.group).map((t) => t.id);
  const ids = new Set([
    active.id,
    ...state.recent,
    ...state.favorites,
    ...(active.group === "Guitar" ? common : []),
    ...related,
    ...common,
  ]);
  return Array.from(ids)
    .flatMap((id) => byId.get(id) ?? [])
    .slice(0, 6);
}

export class Session {
  index = 0;
  completed = new Set<number>();
  private indicator = new Indicator();
  private previous = -1;
  private confirmed = -1;
  private missingSince = 0;
  constructor(
    public tuning: Tuning,
    private state: Preferences,
  ) {}

  select(t: Tuning) {
    if (t.id !== this.tuning.id) this.reset();
    this.tuning = t;
    this.index = 0;
    this.state.active = t.id;
    this.state.recent = [
      t.id,
      ...this.state.recent.filter((id) => id !== t.id),
    ].slice(0, 6);
  }
  reset() {
    this.completed.clear();
    this.confirmed = -1;
    this.indicator.reset();
  }
  measure(value: number | string, mode: string) {
    if (typeof value === "string") {
      this.indicator.reset();
      this.missingSince ||= performance.now();
      if (performance.now() - this.missingSince > 650) this.confirmed = -1;
      return null;
    }
    this.missingSince = 0;
    const { a, tolerance } = this.state;
    const { notes } = this.tuning;
    if (mode === "Automatic") this.index = nearest(value, notes, a, this.index);
    const pitch = midi(value, a);
    const chromatic = mode === "Chromatic";
    const target = chromatic ? pitch : notes[this.index];
    // Physical strings with the same pitch still need separate confirmation.
    const key = chromatic ? pitch : this.index;
    if (key !== this.previous) this.indicator.reset();
    this.previous = key;
    const delta = cents(value, hz(target, a));
    const tuned = this.indicator.update(delta, tolerance);
    const chime = tuned && this.confirmed !== key;
    if (tuned) this.confirmed = key;
    if (Math.abs(delta) > 10) this.confirmed = -1;
    if (!chromatic) {
      if (tuned) this.completed.add(this.index);
      else if (Math.abs(delta) > tolerance + 2)
        this.completed.delete(this.index);
    }
    return { pitch, target, delta, tuned, chime };
  }
}
