export const el = (id: string) => document.getElementById(id)!;
export const escape = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const paths = {
  info: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v6M12 7v.4",
  shield: "M12 2l9 4v6c0 5-4 9-9 10-5-1-9-5-9-10V6zM8 12l3 3 5-6",
  phone: "M8 2h8q3 0 3 3v14q0 3-3 3H8q-3 0-3-3V5q0-3 3-3M12 17v1",
  code: "M6 7l-4 5 4 5M15 5l-6 14M18 7l4 5-4 5",
  reset: "M3 4v6h6M3 10a9 9 0 1 1 2 8",
  Tuner:
    "M2 18a10 10 0 1 1 20 0M12 8v2M5 11l1.5 1.5M19 11l-1.5 1.5M12 17l3-5M10.5 18a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0",
  Tunings:
    "M5 3v5m0 4v9M12 3v10m0 4v4M19 3v3m0 4v11M3 10a2 2 0 1 0 4 0a2 2 0 1 0-4 0M10 15a2 2 0 1 0 4 0a2 2 0 1 0-4 0M17 8a2 2 0 1 0 4 0a2 2 0 1 0-4 0",
  Settings:
    "M10 2h4l.6 2.4 2.4 1.4 2.4-.7 2 3.5-1.8 1.8v3.2l1.8 1.8-2 3.5-2.4-.7-2.4 1.4L14 22h-4l-.6-2.4L7 18.2l-2.4.7-2-3.5 1.8-1.8v-3.2L2.6 8.6l2-3.5 2.4.7 2.4-1.4zM8.5 12a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0",
  down: "M6 9l6 6 6-6",
  fork: "M7 3v9a5 5 0 0 0 10 0V3M12 17v5",
  star: "M12 2l3 6.4 7 1-5 5 1.2 7L12 18l-6.2 3.4 1.2-7-5-5 7-1z",
  copy: "M9 9h12v12H9zM5 15H3V3h12v2",
  edit: "M4 16L17 3l4 4-13 13-5 1zM14 6l4 4",
};
export const icon = (name: keyof typeof paths) =>
  `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
export function gauge() {
  const point = (i: number, r: number) => [
    210 + Math.sin((i * Math.PI) / 125) * r,
    220 - Math.cos((i * Math.PI) / 125) * r,
  ];
  const arc = (i: number, r: number) =>
    `M${point(-i, r)} A${r} ${r} 0 0 1 ${point(i, r)}`;
  let svg = `<path d="${arc(50, 206)}" stroke="var(--line)" stroke-width="2"/><path id="zone" stroke="var(--green)" stroke-width="5"/>`;
  for (let i = -50; i <= 50; i++) {
    const major = i % 10 === 0;
    const [x, y] = point(i, 197);
    const [a, b] = point(i, major ? 175 : i % 5 ? 190 : 184);
    svg += `<line x1="${x}" y1="${y}" x2="${a}" y2="${b}" stroke="${i === 0 ? "var(--green)" : major ? "var(--text)" : "var(--muted)"}" stroke-width="${major ? 1.9 : i % 5 ? 0.8 : 1.3}" />`;
    if (major) {
      const [x, y] = point(i, 155);
      svg += `<text x="${x}" y="${y + 4}" fill="${i ? "currentColor" : "var(--green)"}">${i > 0 ? "+" : ""}${i}</text>`;
    }
  }
  el("dial").innerHTML =
    svg +
    `<text class="sign" x="26" y="207">♭</text><text class="sign" x="394" y="207">♯</text><g id="pointer"><rect x="207.5" y="20" width="5" height="31" rx="2.5"/></g>`;
  return (t: number) => el("zone").setAttribute("d", arc(t, 206));
}
