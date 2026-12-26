import { Detector } from "./detector";

// Query only. No capture or inference from previous successful streams.
export async function microphonePermission() {
  if (!navigator.mediaDevices?.getUserMedia) return "Unavailable";
  try {
    const status = await navigator.permissions?.query({
      name: "microphone" as PermissionName,
    });
    if (status?.state === "granted") return "Allowed";
    if (status?.state === "denied") return "Denied";
    if (status?.state === "prompt") return "Not granted";
  } catch {
    /* WebKit versions without microphone queries */
  }
  return "System managed";
}

export type MicState =
  | "idle"
  | "manual"
  | "recovering"
  | "starting"
  | "live"
  | "blocked"
  | "denied"
  | "unavailable"
  | "interrupted";

export class AudioSession {
  state: MicState = "idle";
  private wanted = false;
  private manual = false;
  private automatic = false;
  private source?: MediaStreamAudioSourceNode;
  private frame?: () => void;
  private detector?: Detector;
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
    private preferences: {
      sensitivity: string;
      awake: boolean;
      automaticMic: boolean;
    },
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
    const available = onTuner && visible;
    if (!available || this.preferences.automaticMic !== this.automatic)
      this.manual = false;
    this.automatic = this.preferences.automaticMic;
    if (gesture && available) this.manual = true;
    const wanted = available && (this.automatic || this.manual);
    if (!wanted) {
      this.wanted = false;
      const state = !available
        ? "idle"
        : !navigator.mediaDevices?.getUserMedia ||
            typeof AudioContext === "undefined"
          ? "unavailable"
          : "manual";
      if (this.state !== state) this.release(state);
      return;
    }
    if (!gesture && wanted === this.wanted) return;
    this.wanted = wanted;
    this.recovered = false;

    if (this.stream) return;
    if (this.pending) return this.set("starting");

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
      if (this.denied && !gesture) {
        const permission = await microphonePermission();
        if (!this.wanted) return;
        if (permission !== "Allowed") return this.set("denied");
      }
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
      track.onended = this.interrupt;
      if (track.readyState === "ended") return this.interrupt();
      const ctx = this.context ?? this.resume();
      const check = () => {
        if (ctx !== this.context || !this.wanted) return;
        if (track.readyState === "ended" || ctx.state === "closed")
          return this.interrupt();
        if (ctx.state === "running" && !track.muted) {
          if (this.state === "live") return;
          clearTimeout(this.timeout);
          try {
            this.frame ??= this.prepare(ctx, stream);
            this.timer = window.setInterval(this.frame, 33);
            this.set("live");
          } catch {
            this.release("unavailable");
          }
        } else if (this.state === "live") {
          // Brief route changes and WebKit interruptions do not invalidate a live track.
          clearInterval(this.timer);
          this.detector?.reset();
          this.set("recovering");
          if (ctx.state !== "running") void ctx.resume().catch(() => {});
          this.timeout = window.setTimeout(
            () => this.release("interrupted"),
            2000,
          );
        }
      };
      ctx.onstatechange = track.onmute = track.onunmute = check;
      // resume() can remain pending indefinitely under autoplay policies.
      this.timeout = window.setTimeout(
        () => this.release(track.muted ? "interrupted" : "blocked"),
        1000,
      );
      check();
    } catch (error) {
      const name = (error as DOMException).name;
      this.denied = name === "NotAllowedError";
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
    if (!this.recovered && this.wanted && this.preferences.automaticMic) {
      this.recovered = true;
      this.timeout = window.setTimeout(() => {
        if (!this.pending && this.state === "interrupted")
          void this.acquire(false);
      }, 500);
    }
  };

  private prepare(ctx: AudioContext, stream: MediaStream) {
    const detector = (this.detector = new Detector(ctx.sampleRate));
    const analyser = ctx.createAnalyser();
    analyser.fftSize = detector.size;
    this.source = ctx.createMediaStreamSource(stream);
    this.source.connect(analyser);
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
    return () => {
      if (this.state !== "live" || ctx !== this.context) return;
      if (performance.now() < this.quietUntil) {
        detector.reset();
        if (this.quietUntil - performance.now() < 220)
          this.result("Play a string");
        return;
      }
      analyser.getFloatTimeDomainData(samples);
      this.result(detector.process(samples, this.preferences.sensitivity));
    };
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
    this.detector = undefined;
    this.frame = undefined;
    this.source?.disconnect();
    this.source = undefined;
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
