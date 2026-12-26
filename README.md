# Resonance

**Precision in simplicity.** Open the tuner, tap **Start tuning**, and play one unmuted string at a time. The large note is labeled as a target until a pitch is measured. Tune up when flat and down when sharp. Stop tuning or leave the page to release the microphone.

- Automatic mode follows the nearest physical string. Tap any string to lock it in Manual. Chromatic follows the nearest equal-tempered note independently of the preset.
- Choose from 28 guitar, bass and ukulele tunings. Search, favorite, revisit recent tunings or duplicate a preset. Custom tunings preserve physical order for four to eight strings from B0 through C6.
- Play the selected reference with the speaker control. Chromatic +/− changes the reference by semitones while idle. Microphone readings pause during playback and briefly afterward.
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

All URLs are relative to the project. The worker precaches the complete build under a scope-specific content hash. New versions wait for old tabs and installed windows to close, then remove stale caches for this scope. After caching, launch, tuning, tones, library and settings work offline subject to browser permissions. Clearing site data or OS eviction can remove the cache and saved preferences. Reload online to restore the app.

Modern Safari, Chromium and Firefox need Web Audio and MediaDevices for tuning. Installation and wake lock support vary. Backgrounding stops audio. Return and tap **Start tuning** again after interruptions. If access was denied, change microphone permission in browser or system settings.

## Privacy and license

Audio is processed on-device. No recordings are kept or transmitted. Resonance collects no personal information and uses no analytics, ads, accounts, subscriptions or backend. Preferences, custom tunings, favorites and recent preset IDs use versioned localStorage. Reset preferences keeps your library.

MIT licensed. Runtime dependencies [Pitchy](https://github.com/ianprime0509/pitchy) and [fft.js](https://github.com/indutny/fft.js) are bundled locally with [MIT notices](public/licenses.txt). Development uses TypeScript, Vite and Vitest.

## Installed iPhone checklist — manual verification pending

- [ ] Install, launch standalone, check icon and portrait/landscape safe areas including the home indicator.
- [ ] Grant, deny and restore mic access. Confirm idle, stop, navigation and interruption release capture.
- [ ] Compare acoustic guitar strings against a trusted tuner. Check low E, bass B0, rapid changes, decay and automatic low/high E recognition.
- [ ] Lock Manual and try an octave and a badly mistuned string. Check Chromatic with accidentals and changed A4.
- [ ] Start and stop tones, check volume and feedback suppression, then check one chime per stable note.
- [ ] Relaunch in airplane mode. Verify microphone tuning, tones, presets and settings offline.
- [ ] Request wake lock where supported. Background, foreground and restart capture.
- [ ] Switch appearance and reduced motion. Create, edit, favorite and relaunch a reentrant custom tuning. Verify reset preserves it and deletion works.
