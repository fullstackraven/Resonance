import { Detector } from "./detector";

export type MicState =
  | "idle"
  | "starting"
  | "live"
  | "blocked"
  | "denied"
  | "unavailable"
  | "interrupted";

export class AudioSession {
  state: MicState = "idle";
  private wanted = false;
  private pending = false;
  private denied = false;
  private recovered = false;
  private context?: AudioContext;
  private stream?: MediaStream;
  private timer = 0;
  private timeout = 0;
  private lock?: WakeLockSentinel;
  private quietUntil = 0;

  constructor(
    private preferences: { sensitivity: string; awake: boolean },
    private result: (value: number | string) => void,
    private change: (state: MicState) => void,
  ) {}

  private set(state: MicState) {
    this.state = state;
    this.change(state);
  }

  // All page and visibility events converge here. A permission prompt cannot
  // be cancelled, so re-entry adopts the single pending request.
  sync(onTuner: boolean, visible: boolean, gesture = false) {
    const wanted = onTuner && visible;
    if (!gesture && wanted === this.wanted) return;
    this.wanted = wanted;
    this.recovered = false;
    if (!wanted) return this.release("idle");
    if (this.state === "live") return;
    if (this.pending) return this.set("starting");
    if (this.denied && !gesture) return this.set("denied");
    void this.acquire(gesture);
  }

  private async acquire(gesture: boolean) {
    if (
      !navigator.mediaDevices?.getUserMedia ||
      typeof AudioContext === "undefined"
    )
      return this.set("unavailable");
    clearTimeout(this.timeout);
    this.pending = true;
    this.set("starting");
    try {
      // A retry must resume synchronously in the user gesture on WebKit.
      if (gesture) this.resume();
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      this.denied = false;
      if (!this.wanted) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      this.stream = stream;
      const track = stream.getAudioTracks()[0];
      track.onended = track.onmute = this.interrupt;
      if (track.readyState === "ended") return this.interrupt();
      const ctx = this.context ?? this.resume();
      const check = () => {
        if (ctx !== this.context) return;
        if (ctx.state === "running" && !track.muted) {
          if (this.state === "starting") {
            clearTimeout(this.timeout);
            try {
              this.listen(ctx, stream);
            } catch {
              this.release("unavailable");
            }
          }
        } else if (this.state === "live") this.interrupt();
      };
      ctx.onstatechange = check;
      track.onunmute = check;
      // resume() can remain pending indefinitely under autoplay policies.
      this.timeout = window.setTimeout(() => this.release("blocked"), 1000);
      check();
    } catch (error) {
      const name = (error as DOMException).name;
      if (name === "NotAllowedError") this.denied = true;
      if (this.wanted)
        this.release(
          this.denied
            ? "denied"
            : name === "InvalidStateError"
              ? "blocked"
              : "unavailable",
        );
    } finally {
      this.pending = false;
    }
  }

  private resume() {
    const ctx = (this.context = new AudioContext());
    void ctx.resume().catch(() => {
      if (ctx === this.context && this.stream && this.state === "starting")
        this.release("blocked");
    });
    return ctx;
  }

  private checkDevice = () => {
    if (this.stream?.getAudioTracks()[0]?.readyState === "ended")
      this.interrupt();
  };

  private interrupt = () => {
    this.release("interrupted");
    // One recovery attempt per foreground session, never a prompt loop.
    if (!this.recovered && this.wanted) {
      this.recovered = true;
      this.timeout = window.setTimeout(() => {
        if (!this.pending && this.state === "interrupted")
          void this.acquire(false);
      }, 500);
    }
  };

  private listen(ctx: AudioContext, stream: MediaStream) {
    const detector = new Detector(ctx.sampleRate);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = detector.size;
    ctx.createMediaStreamSource(stream).connect(analyser);
    const samples = new Float32Array(detector.size);
    if (this.preferences.awake)
      navigator.wakeLock
        ?.request("screen")
        .then((lock) => {
          if (ctx !== this.context) return lock.release();
          this.lock = lock;
        })
        .catch(() => {});
    navigator.mediaDevices.addEventListener?.("devicechange", this.checkDevice);
    this.timer = window.setInterval(() => {
      if (performance.now() < this.quietUntil) {
        detector.reset();
        if (this.quietUntil - performance.now() < 220)
          this.result("Play a string");
        return;
      }
      analyser.getFloatTimeDomainData(samples);
      this.result(detector.process(samples, this.preferences.sensitivity));
    }, 33);
    this.set("live");
  }

  chime() {
    const ctx = this.context;
    if (!ctx || this.state !== "live" || performance.now() < this.quietUntil)
      return;
    const tone = ctx.createOscillator(),
      gain = ctx.createGain(),
      now = ctx.currentTime;
    tone.frequency.value = 880;
    tone.connect(gain).connect(ctx.destination);
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.03, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.00001, now + 0.15);
    tone.onended = () => {
      tone.disconnect();
      gain.disconnect();
    };
    tone.start();
    tone.stop(now + 0.16);
    this.quietUntil = performance.now() + 400;
  }

  private release(state: MicState) {
    clearTimeout(this.timeout);
    clearInterval(this.timer);
    navigator.mediaDevices?.removeEventListener?.(
      "devicechange",
      this.checkDevice,
    );
    this.quietUntil = 0;
    this.stream?.getTracks().forEach((t) => {
      t.onended = t.onmute = t.onunmute = null;
      t.stop();
    });
    this.stream = undefined;
    void this.lock?.release().catch(() => {});
    this.lock = undefined;
    if (this.context) {
      this.context.onstatechange = null;
      void this.context.close().catch(() => {});
      this.context = undefined;
    }
    this.set(state);
  }
}
