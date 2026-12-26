import { it, expect, vi, afterEach } from "vitest";
import { read, save, resetPreferences } from "../src/store";
import { Session, quickTunings } from "../src/session";
import { presets, hz } from "../src/music";
import { AudioSession, microphonePermission } from "../src/audio";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function setup() {
  vi.useFakeTimers();
  vi.stubGlobal("window", globalThis);
  const stop = vi.fn(),
    close = vi.fn(async () => {}),
    release = vi.fn(async () => {});
  const track = {
    muted: false,
    onunmute: () => {},
    stop,
    onended: () => {},
    onmute: () => {},
  };
  const stream = { getTracks: () => [track], getAudioTracks: () => [track] };
  const get = vi.fn(async () => stream);
  vi.stubGlobal("navigator", {
    mediaDevices: { getUserMedia: get },
    wakeLock: { request: async () => ({ release }) },
  });
  let running = true;
  let context: { state: string; onstatechange: () => void };
  vi.stubGlobal(
    "AudioContext",
    class {
      state = running ? "running" : "suspended";
      onstatechange = () => {};
      constructor() {
        context = this;
      }
      sampleRate = 48000;
      close = close;
      resume() {
        return running ? Promise.resolve() : new Promise(() => {});
      }
      createAnalyser() {
        return { getFloatTimeDomainData() {} };
      }
      createMediaStreamSource() {
        return { connect() {}, disconnect() {} };
      }
    },
  );
  const result = vi.fn();
  const preferences = {
    sensitivity: "Normal",
    awake: true,
    automaticMic: true,
  };
  const audio = new AudioSession(preferences, result, vi.fn());
  return {
    audio,
    preferences,
    context: () => context,
    get,
    stream,
    track,
    stop,
    close,
    result,
    release,
    block: (v: boolean) => {
      running = !v;
    },
  };
}

it("starts once on entry, keeps one loop through preset changes and releases on navigation and hide", async () => {
  const { audio, get, result, release, stop, close } = setup();
  audio.sync(true, true);
  audio.sync(true, true);
  expect(audio.state).toBe("starting");
  await vi.advanceTimersByTimeAsync(99);
  audio.sync(true, true);
  expect(get).toHaveBeenCalledTimes(1);
  expect(result).toHaveBeenCalledTimes(3);
  expect(audio.state).toBe("live");
  audio.sync(false, true);
  expect(vi.getTimerCount()).toBe(0);
  expect(release).toHaveBeenCalledOnce();
  audio.sync(true, true);
  await vi.advanceTimersByTimeAsync(1);
  audio.sync(true, false);
  expect(close).toHaveBeenCalledTimes(2);
  expect(stop).toHaveBeenCalledTimes(2);
  audio.sync(true, true);
  await vi.advanceTimersByTimeAsync(1);
  expect(audio.state).toBe("live");
});
it("stops late grants off-page and shares a pending prompt across rapid re-entry", async () => {
  const { audio, stop, get } = setup();
  audio.sync(true, true);
  audio.sync(false, true);
  await vi.advanceTimersByTimeAsync(0);
  expect(stop).toHaveBeenCalledOnce();
  expect(audio.state).toBe("idle");
  audio.sync(true, true);
  audio.sync(false, true);
  audio.sync(true, true);
  await vi.advanceTimersByTimeAsync(0);
  expect(get).toHaveBeenCalledTimes(2);
  expect(audio.state).toBe("live");
  expect(vi.getTimerCount()).toBe(1);
});
it("avoids re-prompting after denial and supports explicit retry", async () => {
  const { audio, get } = setup();
  get.mockRejectedValueOnce(new DOMException("Denied", "NotAllowedError"));
  audio.sync(true, true);
  await vi.advanceTimersByTimeAsync(0);
  audio.sync(false, true);
  audio.sync(true, true);
  await vi.advanceTimersByTimeAsync(0);
  expect(audio.state).toBe("denied");
  expect(get).toHaveBeenCalledOnce();
  audio.sync(true, true, true);
  await vi.advanceTimersByTimeAsync(0);
  expect(audio.state).toBe("live");
});
it("handles a pending resume, gesture activation and bounded interruption recovery", async () => {
  const { audio, block, track, stop, get } = setup();
  block(true);
  audio.sync(true, true);
  await vi.advanceTimersByTimeAsync(1100);
  expect(audio.state).toBe("blocked");
  expect(stop).toHaveBeenCalledOnce();
  block(false);
  audio.sync(true, true, true);
  await vi.advanceTimersByTimeAsync(0);
  expect(audio.state).toBe("live");
  track.onended();
  await vi.advanceTimersByTimeAsync(550);
  expect(audio.state).toBe("live");
  track.muted = true;
  track.onmute();
  await vi.advanceTimersByTimeAsync(2000);
  expect(audio.state).toBe("interrupted");
  expect(get).toHaveBeenCalledTimes(3);
  expect(vi.getTimerCount()).toBe(0);
});

it("ranks unique active, recent, favorite and instrument-specific choices", () => {
  const s = read();
  s.active = presets[18].id;
  s.recent = [s.active, presets[3].id];
  s.favorites = [presets[3].id, presets[4].id];
  const list = quickTunings(presets, s);
  expect(list.slice(0, 3)).toEqual([presets[18], presets[3], presets[4]]);
  expect(new Set(list).size).toBe(6);
  expect(list.slice(3).every((t) => t.group === "Bass")).toBe(true);
});
it("tracks physical strings only on stable readings and clears history separately from live feedback", () => {
  const s = read(),
    session = new Session(presets[0], s);
  const play = (f: number | string) => session.measure(f, "Automatic");
  expect(play("Play a string")).toBeNull();
  expect(play(hz(64))?.tuned).toBe(false);
  expect(session.completed.size).toBe(0);
  expect(play(hz(64))?.tuned).toBe(true);
  expect(play("Signal too weak")).toBeNull();
  expect([...session.completed]).toEqual([5]);
  play(hz(64) * 1.01);
  expect(session.completed.size).toBe(0);
  play(hz(40));
  play(hz(40));
  session.select(presets[3]);
  expect(s.active).toBe(presets[3].id);
  expect(s.recent[0]).toBe(s.active);
  expect(session.completed.size).toBe(0);
  expect(play(hz(38))?.target).toBe(38);
  expect(play(hz(38))?.tuned).toBe(true);
  session.reset();
  expect(session.completed.size).toBe(0);
  expect(play(hz(38))?.tuned).toBe(false);
});
it("retains v1 library and settings while dropping obsolete volume", () => {
  const custom = {
    group: "Custom",
    name: "My tuning",
    id: "custom-1",
    notes: [67, 60, 64, 69],
  };
  const keep = {
    custom: [custom],
    active: custom.id,
    recent: [custom.id],
    favorites: [custom.id],
    a: 432,
    theme: "Light",
    confirm: true,
  };
  let data = JSON.stringify({ ...keep, volume: 88 });
  vi.stubGlobal("localStorage", {
    getItem: () => data,
    setItem: (_: string, v: string) => (data = v),
  });
  save(read());
  expect(JSON.parse(data)).toMatchObject(keep);
  expect(JSON.parse(data)).not.toHaveProperty("volume");
});

it("only captures on a gesture in manual mode and releases when disabled", async () => {
  const { audio, preferences, get, stop } = setup();
  preferences.automaticMic = false;
  audio.sync(true, true);
  expect(audio.state).toBe("manual");
  expect(get).not.toHaveBeenCalled();
  audio.sync(true, true, true);
  await vi.advanceTimersByTimeAsync(0);
  audio.sync(true, true);
  expect(audio.state).toBe("live");
  audio.sync(true, false);
  audio.sync(true, true);
  expect(get).toHaveBeenCalledOnce();
  expect(stop).toHaveBeenCalledOnce();
  preferences.automaticMic = true;
  audio.sync(true, true);
  await vi.advanceTimersByTimeAsync(0);
  preferences.automaticMic = false;
  audio.sync(true, true);
  expect(stop).toHaveBeenCalledTimes(2);
  expect(vi.getTimerCount()).toBe(0);
});
it("resumes the same stream after a muted track or interrupted context", async () => {
  const { audio, get, track, context, result, stop } = setup();
  audio.sync(true, true);
  await vi.advanceTimersByTimeAsync(0);
  track.muted = true;
  track.onmute();
  await vi.advanceTimersByTimeAsync(300);
  expect(result).not.toHaveBeenCalled();
  track.muted = false;
  track.onunmute();
  expect(audio.state).toBe("live");
  context().state = "interrupted";
  context().onstatechange();
  expect(audio.state).toBe("recovering");
  context().state = "running";
  context().onstatechange();
  await vi.advanceTimersByTimeAsync(99);
  expect(result).toHaveBeenCalledTimes(3);
  expect(get).toHaveBeenCalledOnce();
  expect(stop).not.toHaveBeenCalled();
  audio.sync(false, true);
  expect(stop).toHaveBeenCalledOnce();
});
it("reports only browser-provided authorization without opening a stream", async () => {
  const { get } = setup();
  expect(await microphonePermission()).toBe("System managed");
  const query = vi.fn().mockRejectedValueOnce(new TypeError());
  vi.stubGlobal("navigator", {
    mediaDevices: { getUserMedia: get },
    permissions: { query },
  });
  expect(await microphonePermission()).toBe("System managed");
  for (const [state, text] of [
    ["granted", "Allowed"],
    ["prompt", "Not granted"],
    ["denied", "Denied"],
  ]) {
    query.mockResolvedValueOnce({ state });
    expect(await microphonePermission()).toBe(text);
  }
  expect(get).not.toHaveBeenCalled();
});
it("migrates both legacy startup controls and preserves the active session until reload", () => {
  let data = JSON.stringify({
    mode: "Manual",
    rememberMode: true,
    lastMode: "Chromatic",
  });
  vi.stubGlobal("localStorage", {
    getItem: () => data,
    setItem: (_: string, v: string) => (data = v),
  });
  expect(read()).toMatchObject({
    startup: "Last used mode",
    lastMode: "Chromatic",
    automaticMic: true,
  });
  data = JSON.stringify({
    mode: "Manual",
    rememberMode: false,
    lastMode: "Chromatic",
  });
  const state = read();
  expect(state.startup).toBe("Manual");
  state.startup = "Automatic";
  state.automaticMic = false;
  save(state);
  expect(state.lastMode).toBe("Manual");
  expect(read()).toMatchObject({
    startup: "Automatic",
    lastMode: "Automatic",
    automaticMic: false,
  });
});
it("applies saved calibration and resets ordinary settings without removing the library", () => {
  let data = "{}";
  vi.stubGlobal("localStorage", {
    getItem: () => data,
    setItem: (_: string, v: string) => (data = v),
  });
  const custom = {
    group: "Custom",
    name: "Four",
    id: "custom-1",
    notes: [67, 60, 64, 69],
  };
  const library = {
    custom: [custom],
    recent: [custom.id],
    favorites: [custom.id],
  };
  save({
    ...read(),
    ...library,
    a: 432,
    automaticMic: false,
    theme: "Light",
    tolerance: 5,
  });
  const state = read();
  expect(new Session(presets[0], state).measure(432, "Chromatic")?.delta).toBe(
    0,
  );
  resetPreferences(state);
  save(state);
  expect(read()).toMatchObject({
    ...library,
    a: 440,
    automaticMic: true,
    theme: "Dark",
    tolerance: 2,
  });
});
