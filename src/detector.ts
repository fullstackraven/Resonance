import { PitchDetector } from "pitchy";
import { cents } from "./music";
export class Detector {
  size: number;
  private detector: PitchDetector<Float32Array>;
  private filtered: Float32Array;
  private previous = 0;
  private stable = 0;
  private level = 0;
  private floor = 0.0004;
  constructor(private rate: number) {
    this.size = 2 ** Math.ceil(Math.log2(rate * 0.08));
    this.filtered = new Float32Array(this.size);
    this.detector = PitchDetector.forFloat32Array(this.size);
    this.detector.clarityThreshold = 0.975;
  }
  reset() {
    this.previous = this.stable = 0;
  }
  process(buffer: Float32Array, sensitivity = "Automatic"): number | string {
    let sum = 0,
      power = 0;
    for (let i = 0; i < buffer.length; i++) {
      sum += buffer[i];
      power += buffer[i] ** 2;
    }
    const mean = sum / buffer.length;
    const rms = Math.sqrt(Math.max(0, power / buffer.length - mean ** 2));
    const threshold =
      ({ Low: 0.012, Normal: 0.003, High: 0.0007 } as Record<string, number>)[
        sensitivity
      ] ?? Math.max(0.001, this.floor * 2);
    if (rms < threshold) {
      this.floor += 0.1 * (Math.min(0.004, rms) - this.floor);
      this.reset();
      return rms < 0.0002 ? "Play a string" : "Signal too weak";
    }
    // Short moving average attenuates high-frequency noise without cutting bass.
    const width = Math.round(this.rate * 0.00015);
    let total = 0;
    for (let i = buffer.length - 1; i >= 0; i--) {
      total += buffer[i];
      if (i + width < buffer.length) total -= buffer[i + width];
      if (i + width <= buffer.length)
        this.filtered[i + width - 1] = total / width - mean;
    }
    for (let i = 0; i < width - 1; i++)
      this.filtered[i] = this.filtered[width - 1];
    const [f, q] = this.detector.findPitch(this.filtered, this.rate);
    if (q < 0.87 || !(f >= 27 && f <= 1200) || !Number.isFinite(q)) {
      this.floor += 0.1 * (Math.min(0.004, rms) - this.floor);
      this.reset();
      return "Detecting pitch";
    }
    // A quieter overtone taking over during decay is not a new pluck.
    // Keep the last fundamental until silence or a fresh rise in level.
    if (this.stable) {
      const multiple = Math.round(f / this.stable);
      if (
        multiple >= 2 &&
        multiple <= 6 &&
        Math.abs(cents(f, this.stable * multiple)) < 20 &&
        rms < this.level * 0.8
      ) {
        this.level = Math.max(this.level * 0.98, rms);
        this.previous = 0;
        return "Detecting pitch";
      }
    }
    const jump = Math.abs(cents(f, this.previous)) > 35;
    this.previous = f;
    if (jump) {
      this.stable = 0;
      return "Detecting pitch";
    }
    this.level = rms;
    this.stable =
      this.stable && Math.abs(cents(f, this.stable)) < 12
        ? 0.55 * f + 0.45 * this.stable
        : f;
    return this.stable;
  }
}
export class Indicator {
  private frames = 0;
  update(c: number, tolerance: number) {
    this.frames = Math.abs(c) <= tolerance ? this.frames + 1 : 0;
    return this.frames >= 2;
  }
  reset() {
    this.frames = 0;
  }
}
