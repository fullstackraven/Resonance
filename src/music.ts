export const sharp = "C C♯ D D♯ E F F♯ G G♯ A A♯ B".split(" ");
const flat = "C D♭ D E♭ E F G♭ G A♭ A B♭ B".split(" ");
export const hz = (m: number, a = 440) => a * 2 ** ((m - 69) / 12);
export const midi = (f: number, a = 440) =>
  Math.round(69 + 12 * Math.log2(f / a));
export const cents = (f: number, target: number) =>
  1200 * Math.log2(f / target);
export const note = (m: number, flats = false) =>
  (flats ? flat : sharp)[m % 12] + (Math.floor(m / 12) - 1);
export type Tuning = {
  id: string;
  name: string;
  group: string;
  notes: number[];
  flats?: boolean;
};
function group(group: string, rows: string): Tuning[] {
  return rows.split("\n").map((row) => {
    const [name, list] = row.split("|");
    return {
      group,
      name,
      id: group + "-" + name,
      flats: list.includes("b"),
      notes: list.split(" ").map((n) => {
        const offset = n.includes("#") ? 1 : n.includes("b") ? -1 : 0;
        return (+n.at(-1)! + 1) * 12 + sharp.indexOf(n[0]) + offset;
      }),
    };
  });
}
export const presets = [
  ...group(
    "Guitar",
    `Standard|E2 A2 D3 G3 B3 E4
Half Step Down|Eb2 Ab2 Db3 Gb3 Bb3 Eb4
Full Step Down|D2 G2 C3 F3 A3 D4
Drop D|D2 A2 D3 G3 B3 E4
Drop C♯|C#2 G#2 C#3 F#3 A#3 D#4
Drop C|C2 G2 C3 F3 A3 D4
Drop B|B1 F#2 B2 E3 G#3 C#4
Drop A|A1 E2 A2 D3 F#3 B3
Double Drop D|D2 A2 D3 G3 B3 D4
Open D|D2 A2 D3 F#3 A3 D4
Open E|E2 B2 E3 G#3 B3 E4
Open G|D2 G2 D3 G3 B3 D4
Open A|E2 A2 E3 A3 C#4 E4
Open C|C2 G2 C3 G3 C4 E4
DADGAD|D2 A2 D3 G3 A3 D4
DADGAD Half Step Down|C#2 G#2 C#3 F#3 G#3 C#4
All Fourths|E2 A2 D3 G3 C4 F4
Nashville|E3 A3 D4 G4 B3 E4`,
  ),
  ...group(
    "Bass",
    `Four-string Standard|E1 A1 D2 G2
Four-string Drop D|D1 A1 D2 G2
Four-string Half Step Down|Eb1 Ab1 Db2 Gb2
Four-string Full Step Down|D1 G1 C2 F2
Five-string Standard|B0 E1 A1 D2 G2
Six-string Standard|B0 E1 A1 D2 G2 C3`,
  ),
  ...group(
    "Ukulele",
    `Standard High G|G4 C4 E4 A4
Standard Low G|G3 C4 E4 A4
D Tuning|A4 D4 F#4 B4
Baritone|D3 G3 B3 E4`,
  ),
];
export function nearest(
  f: number,
  notes: number[],
  a: number,
  current: number,
) {
  const distance = (i: number) => Math.abs(cents(f, hz(notes[i], a)));
  return notes.reduce(
    (best, _, i) =>
      distance(i) + (best === current ? 18 : 0) < distance(best) ? i : best,
    current,
  );
}
export function valid(t: Tuning) {
  return (
    t?.group === "Custom" &&
    typeof t.id === "string" &&
    /^custom-[\w-]+$/.test(t.id) &&
    typeof t.name === "string" &&
    !!t.name.trim() &&
    t.name.length <= 48 &&
    Array.isArray(t.notes) &&
    t.notes.length >= 4 &&
    t.notes.length <= 8 &&
    t.notes.every((m) => Number.isInteger(m) && m >= 23 && m <= 84)
  );
}
