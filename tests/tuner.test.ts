import { it, expect, vi } from "vitest";
import { hz, midi, cents, nearest, presets, valid, note } from "../src/music";
import { Detector, Indicator } from "../src/detector";
import { defaults, read, save } from "../src/store";
it("uses calibrated equal temperament in both directions", () => {
  expect(hz(40)).toBeCloseTo(82.407, 3);
  expect(midi(329.63)).toBe(64);
  expect(note(23)).toBe("B0");
  expect(hz(57, 432)).toBe(216);
  expect(midi(415, 415)).toBe(69);
  expect(cents(880, 440)).toBe(1200);
  expect(cents(439, 440)).toBeCloseTo(-3.94);
});
it("matches all physical string sequences", () => {
  expect(presets.map((t) => t.notes.join(" "))).toEqual(
    `40 45 50 55 59 64
39 44 49 54 58 63
38 43 48 53 57 62
38 45 50 55 59 64
37 44 49 54 58 63
36 43 48 53 57 62
35 42 47 52 56 61
33 40 45 50 54 59
38 45 50 55 59 62
38 45 50 54 57 62
40 47 52 56 59 64
38 43 50 55 59 62
40 45 52 57 61 64
36 43 48 55 60 64
38 45 50 55 57 62
37 44 49 54 56 61
40 45 50 55 60 65
52 57 62 67 59 64
28 33 38 43
26 33 38 43
27 32 37 42
26 31 36 41
23 28 33 38 43
23 28 33 38 43 48
67 60 64 69
55 60 64 69
69 62 66 71
50 55 59 64`.split("\n"),
  );
});
function wave(
  d: Detector,
  rate: number,
  f: number,
  harmonic = false,
  noise = 0,
  phase = 0,
) {
  let seed = 21;
  return Float32Array.from({ length: d.size }, (_, i) => {
    const x = (2 * Math.PI * f * i) / rate + phase;
    seed = (seed * 16807) % 2147483647;
    return (
      (harmonic
        ? 0.06 * Math.sin(x) + 0.25 * Math.sin(2 * x) + 0.09 * Math.sin(3 * x)
        : 0.25 * Math.sin(x)) +
      noise * (seed / 2147483647 - 0.5)
    );
  });
}
it("measures clean, harmonic dominant and noisy inputs", () => {
  for (const [kind, h, n] of [
    ["sine", false, 0],
    ["harmonics", true, 0],
    ["noise", false, 0.04],
  ] as const) {
    const errors: number[] = [];
    let elapsed = 0;
    for (const rate of [44100, 48000, 96000]) {
      const d = new Detector(rate);
      for (const m of [23, 26, 28, 33, 40, 45, 50, 55, 59, 64, 69, 71, 84]) {
        for (const offset of [-17, 0, 13]) {
          const f = hz(m) * 2 ** (offset / 1200);
          d.reset();
          d.process(wave(d, rate, f, h, n));
          const input = wave(d, rate, f, h, n, 1);
          const start = performance.now();
          const value = d.process(input);
          elapsed += performance.now() - start;
          expect(typeof value, kind + " " + rate + " " + f).toBe("number");
          errors.push(Math.abs(cents(Number(value), f)));
        }
      }
    }
    console.log(
      kind,
      errors.length,
      "max cents",
      Math.max(...errors),
      "mean cents",
      errors.reduce((a, b) => a + b) / errors.length,
      "ms/frame",
      elapsed / errors.length,
    );
    expect(Math.max(...errors)).toBeLessThan(2);
  }
});
it("rejects silence, noise, weak signals and isolated jumps", () => {
  const d = new Detector(48000);
  for (const input of [
    new Float32Array(d.size),
    wave(d, 48000, 0, false, 0.1),
    wave(d, 48000, 110).map((x) => x * 0.0001),
    wave(d, 48000, 220),
  ])
    expect(typeof d.process(input)).toBe("string");
  expect(Number(d.process(wave(d, 48000, 220)))).toBeCloseTo(220, 1);
  expect(typeof d.process(wave(d, 48000, 440))).toBe("string");
});
it("distinguishes octaves, limits switching and requires sustained tolerance", () => {
  const s = presets[0].notes;
  expect(nearest(hz(64), s, 440, 0)).toBe(5);
  expect(nearest(Math.sqrt(hz(40) * hz(45)) * 1.001, s, 440, 0)).toBe(0);
  const indicator = new Indicator();
  for (const offset of [-5, 0, 5, 1200, 1902]) {
    const c = cents(hz(40) * 2 ** (offset / 1200), hz(40));
    expect(indicator.update(c, 2)).toBe(false);
    expect(indicator.update(c, 2)).toBe(offset === 0);
  }
});
it("validates custom data and restores local preferences safely", () => {
  const custom = {
    id: "custom-test",
    group: "Custom",
    name: "Test",
    notes: [67, 60, 64, 69],
  };
  expect(valid(custom)).toBe(true);
  for (const notes of [
    [22, 60, 64, 69],
    [67, 60, 64, 97],
    [40, 45],
    [50.5, 60, 62, 70],
  ])
    expect(valid({ ...custom, notes })).toBe(false);
  let data = "{";
  vi.stubGlobal("localStorage", {
    getItem: () => data,
    setItem: (_: string, v: string) => (data = v),
  });
  expect(read().a).toBe(440);
  save({ ...read(), a: 432, custom: [custom] });
  expect(read()).toMatchObject({ a: 432, custom: [custom] });
  data = '{"a":800,"theme":null,"custom":[{}]}';
  expect(read()).toMatchObject(defaults);
  vi.unstubAllGlobals();
});
it("acquires a sustained synthetic pluck from silence on a 33 ms analysis schedule", () => {
  for (const m of [23, 40, 64]) {
    const d = new Detector(48000);
    const f = hz(m);
    let acquired = 0;
    for (let ms = 33; ms <= 231; ms += 33) {
      const frame = Float32Array.from({ length: d.size }, (_, i) => {
        const t = (ms * 48 - d.size + i) / 48000;
        return t < 0
          ? 0
          : Math.exp(-t * 2) *
              (0.2 * Math.sin(2 * Math.PI * f * t) +
                0.3 * Math.sin(4 * Math.PI * f * t));
      });
      const result = d.process(frame);
      if (typeof result === "number" && Math.abs(cents(result, f)) <= 2) {
        acquired = ms;
        break;
      }
    }
    console.log(note(m), acquired, "ms of synthetic input");
    expect(acquired).toBeGreaterThan(0);
    expect(acquired).toBeLessThanOrEqual(198);
  }
});
it("suppresses a fading fourth harmonic crossing onto the high E string", () => {
  const d = new Detector(48000);
  const low = wave(d, 48000, hz(40));
  d.process(low);
  expect(Number(d.process(low))).toBeCloseTo(hz(40), 1);
  const high = wave(d, 48000, hz(64));
  for (const scale of [0.5, 0.4, 0.3])
    expect(d.process(high.map((x) => x * scale))).toBe("Detecting pitch");
  d.process(high);
  expect(Number(d.process(high))).toBeCloseTo(hz(64), 1);
});
