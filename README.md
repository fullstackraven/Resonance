# Resonance

**Precision in simplicity.** Open the tuner and play one unmuted string at a time. The visible Tuner requests the microphone by default. Turn off **Settings → Automatic microphone** for tap-to-listen on each visit. If your browser needs a gesture, tap **Enable microphone**. During silence the needle disappears and any displayed note is labeled as a target. Tune up when flat and down when sharp.

- Automatic mode follows the nearest physical string. Tap any string to lock it in Manual. Chromatic follows the nearest equal-tempered note independently of the preset.
- Choose from 28 guitar, bass and ukulele tunings. Search, favorite, revisit recent tunings or duplicate a preset. Custom tunings preserve physical order for four to eight strings from B0 through C6.
- Tap the tuning name for recent, favorite and common presets without interrupting listening. **Browse all tunings** opens the full library. Green dots mark strings tuned earlier in this session. The gauge shows current pitch.
- Adjust A4 from 415 to 466 Hz, select ±1/2/5 cents, change sensitivity and notation, or use the optional chime and screen wake request. Dark is the default. Light and System are available.

## Develop and verify

Use Node.js 24 LTS and npm.

```sh
npm ci
npm run dev
# Before shipping
npm run check
npm test
npm audit --omit=dev
npm run build
npm run preview
```

Use localhost or HTTPS for microphone access. The production build in `dist/` includes a generated service worker. Use preview to check offline behavior. Vite development mode skips registration.

## Signal path

Vanilla TypeScript, HTML, CSS and SVG keep the UI independent of the Web Audio analysis loop. The analyser reads the next power of two covering at least 80 ms at the actual sample rate (4096 samples at 44.1/48 kHz, 8192 at 96 kHz). This captures more than two cycles of low B while allowing a new estimate every 33 ms. CSS interpolates needle motion.

A configurable RMS gate, DC removal and a 0.15 ms moving average precede Pitchy's McLeod Pitch Method. A high relative peak threshold favors the full period over a strong partial. Estimates below 0.87 clarity or outside 27–1200 Hz are rejected. Large jumps require another consistent frame. A quieter integer multiple during decay is held back. Close readings use exponential smoothing, string changes have an 18-cent margin, and confirmation requires two consecutive readings inside tolerance. Comparisons use the full calibrated frequency including octave.

Vitest prints absolute cent errors and processing time for deterministic signals at 44.1, 48 and 96 kHz. The pluck test reports synthetic input duration to the first reading within two cents on a 33 ms schedule. Device capture, scheduling, output and display latency require hardware measurements.

**Limits.** This is monophonic. Mute adjacent strings. A pure isolated harmonic can be acoustically indistinguishable from a higher fundamental. Use Manual for uncertain strings. Phone microphones may attenuate deep bass, and browsers can apply voice processing despite requested constraints. Room noise, attacks and weak sustains can delay acquisition.

## Publish and install

1. In GitHub **Settings → Pages → Build and deployment**, select **GitHub Actions** as the source.
2. Merge to the default branch or run **Verify and publish Resonance** there. Pull requests run checks and build only. The deployment uses the standard Pages token and OIDC. No custom secrets or server are needed.
3. Open [Resonance on Pages](https://fullstackraven.github.io/Resonance/) in iPhone Safari. Choose **Share → Add to Home Screen**, enable **Open as Web App** if offered, and tap **Add**. Launch the installed copy online once and allow microphone access when starting.

All URLs are relative to the project. The worker precaches the complete build under a scope-specific content hash. New versions wait for old tabs and installed windows to close, then remove stale caches for this scope. After caching, launch, tuning, library and settings work offline subject to browser permissions. Clearing site data or OS eviction can remove the cache and saved preferences. Reload online to restore the app.

Modern Safari, Chromium and Firefox need Web Audio and MediaDevices for tuning. Installation and wake lock support vary. Leaving the Tuner or backgrounding the app stops capture and releases the wake lock. Automatic microphone controls new requests on return. A pending permission prompt is shared across quick navigation, and a late grant off the Tuner is stopped. A brief mute or context interruption pauses analysis for up to two seconds while the same stream recovers. An ended track gets one automatic retry per visit when enabled. The app closes the context on exit because keeping it suspended cannot preserve browser authorization.

**Settings → Permission** shows the browser's current answer, or **System managed** if querying is unsupported. The automatic preference cannot guarantee a lasting grant. iOS may ask again and the installed app may have different permissions from Safari. If denied, restore access in site or device settings and tap **Retry microphone**.

**Startup mode** applies on launch. Users who enabled Resume last mode inherit Last used mode. Other users inherit their previous default. **Settings → About Resonance** contains privacy, offline instructions, dependency notices and a confirmed reset that keeps the tuning library.

To update an installed copy, open it online, close all Resonance windows and reopen. The existing local storage key is unchanged. The optional in-tune chime briefly suppresses analysis to prevent self-detection.

## Privacy and license

Audio is processed on-device. No recordings are kept or transmitted. Resonance collects no personal information and uses no analytics, ads, accounts, subscriptions or backend. Preferences, custom tunings, favorites and recent preset IDs use versioned localStorage. Reset preferences keeps your library.

MIT licensed. Runtime dependencies [Pitchy](https://github.com/ianprime0509/pitchy) and [fft.js](https://github.com/indutny/fft.js) are bundled locally with [MIT notices](public/licenses.txt). Development uses TypeScript, Vite and Vitest.

## Installed iPhone checklist — manual verification pending

- [ ] Launch from the Home Screen. Check automatic capture, **Enable microphone** when needed, and recovery after denying and restoring permission.
- [ ] Tune an acoustic guitar against a trusted tuner. Check low E, sharp, flat and in-tune readings. Mute the string and check that silence clears measurements and the needle.
- [ ] Visit Tunings and Settings in turn. Confirm capture stops on each and resumes on Tuner. Background, lock, interrupt and reopen the app. Check wake lock where supported.
- [ ] Open the quick menu, dismiss it outside, switch presets while listening and try **Browse all tunings**.
- [ ] Verify green session dots, retuning a string out of tolerance, and resets after switching presets, calibration or backgrounding.
- [ ] Check Automatic, Manual, Chromatic and the optional chime. Check both appearances and safe areas in portrait and landscape, including the tab bar.
- [ ] Relaunch in airplane mode and tune offline. Verify custom tunings, favorites and preferences survive an update.
- [ ] Watch the iOS microphone indicator on entering Settings. Note its duration and whether returning to the Tuner, locking or reopening prompts again. Check for duplicate requests during one activation.
- [ ] Disable Automatic microphone and relaunch. Confirm activation requires a tap. Re-enable it and verify capture resumes only on the Tuner.
- [ ] Check grouped row spacing, all switches and menus, System appearance, and each startup mode after a fresh launch. Change A4 and check pitch against that calibration.
- [ ] Open About and its disclosures offline. Cancel reset, then confirm it. Verify capture stays off in About, preferences return to defaults, custom tunings, favorites and recents remain, and the footer clears the tab bar.
