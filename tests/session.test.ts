import { it, expect, vi, afterEach } from "vitest";
import { read, save } from "../src/store";
import { Session, quickTunings } from "../src/session";
import { presets, hz } from "../src/music";
import { AudioSession } from "../src/audio";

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
  const track = { stop, onended: () => {}, onmute: () => {} };
  const stream = { getTracks: () => [track], getAudioTracks: () => [track] };
  const get = vi.fn(async () => stream);
  vi.stubGlobal("navigator", {
    mediaDevices: { getUserMedia: get },
    wakeLock: { request: async () => ({ release }) },
  });
  let running = true;
  vi.stubGlobal(
    "AudioContext",
    class {
      state = running ? "running" : "suspended";
      sampleRate = 48000;
      close = close;
      resume() {
        return running ? Promise.resolve() : new Promise(() => {});
      }
      createAnalyser() {
        return { getFloatTimeDomainData() {} };
      }
      createMediaStreamSource() {
        return { connect() {} };
      }
    },
  );
  const result = vi.fn();
  const audio = new AudioSession(
    { sensitivity: "Normal", awake: true },
    result,
    vi.fn(),
  );
  return {
    audio,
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
