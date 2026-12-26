import { Detector } from "./detector";

export class AudioSession {
  private context?: AudioContext;
  private stream?: MediaStream;
  private timer = 0;
  private generation = 0;
  private oscillator?: OscillatorNode;
  private gain?: GainNode;
  private quietUntil = 0;
  private lock?: WakeLockSentinel;
  active = false;
  reference = false;
  constructor(
    private result: (value: number | string) => void,
    private change: () => void,
  ) {}
  private activate() {
    const ctx = (this.context ??= new AudioContext());
    ctx.onstatechange = () => {
      if (ctx === this.context && ctx.state !== "running")
        this.close("Audio interrupted · Tap to retry");
    };
    return ctx;
  }
  async start(sensitivity: string, awake: boolean) {
    if (this.active) return;
    this.stopTone();
    this.active = true;
    const token = ++this.generation;
    this.change();
    this.result("Allow microphone access");
    try {
      if (!navigator.mediaDevices?.getUserMedia)
        return this.close("Microphone unavailable · Use HTTPS");
      const ctx = this.activate();
      const ready = ctx.resume();
      ready.catch(() => {
        if (token === this.generation) this.close("Tap to resume audio");
      });
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      if (token !== this.generation) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      this.stream = stream;
      await ready;
      if (token !== this.generation) return;
      const track = stream.getAudioTracks()[0];
      const check = () => {
        if (track.readyState === "ended" || track.muted)
          this.close("Mic interrupted · Tap to retry");
      };
      track.onended = check;
      track.onmute = check;
      navigator.mediaDevices.addEventListener?.("devicechange", check);
      this.removeListener = () =>
        navigator.mediaDevices.removeEventListener?.("devicechange", check);
      if (awake)
        navigator.wakeLock
          ?.request("screen")
          .then((lock) => {
            if (token !== this.generation) void lock.release();
            else this.lock = lock;
          })
          .catch(() => {});
      const detector = new Detector(ctx.sampleRate);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = detector.size;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const samples = new Float32Array(detector.size);
      if (!this.reference) this.result("Play a string");
      this.timer = window.setInterval(() => {
        if (this.reference || performance.now() < this.quietUntil) {
          detector.reset();
          return;
        }
        analyser.getFloatTimeDomainData(samples);
        this.result(detector.process(samples, sensitivity));
      }, 33);
    } catch (error) {
      if (token === this.generation)
        this.close(
          error instanceof DOMException && error.name === "NotAllowedError"
            ? "Allow mic access in browser settings"
            : "Microphone unavailable · Retry",
        );
    }
  }
  private removeListener = () => {};
  play(f: number, volume: number, chime = false) {
    if (this.oscillator) return;
    try {
      const ctx = this.activate();
      void ctx.resume().catch(() => {
        if (ctx === this.context) this.close("Audio unavailable");
      });
      const osc = (this.oscillator = ctx.createOscillator());
      const gain = (this.gain = ctx.createGain());
      osc.frequency.value = f;
      osc.connect(gain).connect(ctx.destination);
      const now = ctx.currentTime;
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(volume * 0.002, now + 0.025);
      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
        if (this.oscillator !== osc) return;
        this.oscillator = this.gain = undefined;
        this.reference = false;
        this.quietUntil = performance.now() + 240;
        if (!this.active) {
          this.dispose();
          this.result("");
        } else if (!chime) this.result("Play a string");
        this.change();
      };
      osc.start();
      if (chime) {
        gain.gain.exponentialRampToValueAtTime(0.00001, now + 0.15);
        osc.stop(now + 0.16);
        this.quietUntil = Infinity;
      } else {
        this.reference = true;
        this.result("Reference tone");
        this.change();
      }
    } catch {
      this.close("Audio unavailable");
    }
  }
  stopTone() {
    if (!this.oscillator || !this.context || !this.gain) return;
    const now = this.context.currentTime;
    this.gain.gain.cancelScheduledValues(now);
    this.gain.gain.setTargetAtTime(0, now, 0.009);
    this.oscillator.stop(now + 0.05);
  }
  private dispose() {
    if (this.context) {
      this.context.onstatechange = null;
      void this.context.close().catch(() => {});
      this.context = undefined;
    }
  }
  close(message = "") {
    ++this.generation;
    clearInterval(this.timer);
    this.removeListener();
    this.removeListener = () => {};
    this.stream?.getTracks().forEach((t) => {
      t.onended = t.onmute = null;
      t.stop();
    });
    this.stream = undefined;
    void this.lock?.release().catch(() => {});
    this.lock = undefined;
    this.quietUntil = 0;
    this.active = this.reference = false;
    this.oscillator?.disconnect();
    this.oscillator = this.gain = undefined;
    this.dispose();
    this.change();
    this.result(message);
  }
}
