# BioSync MIDI — BrainWave Music Therapy

A zero-install browser app that turns **biometric data into music**. A biometric engine produces heart-rate, stress, focus and EEG-band (alpha/beta/theta/delta) readings, which drive a Web Audio synth and drum machine and can be rendered into a **real, downloadable Standard MIDI File**.

> The biometric signal is currently **simulated** in `biometricProcessor.js`; the processing → music → MIDI pipeline is real and ready for a sensor feed (e.g. ESP32 pulse/EEG over WebSerial or WebSocket).

<!-- Screenshot: add a capture of the running app at docs/screenshot.png and uncomment the line below -->
<!-- ![Screenshot](docs/screenshot.png) -->

## Features

- **Audio engine** (Web Audio): synthesized kick/snare/hi-hat/"bio" pads, 4–32 step sequencer, BPM and volume control
- **Biometric monitor:** live heart rate, stress, focus, alpha waves; therapy modes (relax, focus, energy, stress relief)
- **Biometric → music:** emotion picks the key and chords, brainwave balance picks the scale, pulse drives the rhythm
- **MIDI export:** writes a valid format-1 `.mid` (tempo, melody, drums on channel 10, harmony) you can drop into any DAW
- **Recording:** capture the audio output (WebM/Ogg) via MediaRecorder
- Real-time frequency **visualizer**, session stats, session export/import (JSON), keyboard shortcuts

## Getting started

No build step. Either open `index.html` directly, or serve the folder:

```bash
npm start            # serves on http://localhost:8080 (uses npx serve)
```

Click **Initialize Audio Engine** (browsers need a tap before audio can start), then **Play**, the drum pads, or **Generate MIDI → Download .mid**.

Keyboard: `Space` play/stop · `R` record · `M` generate MIDI · `B` biometric music · `1–4` pads.

## Tests

```bash
npm install
npm test             # headless (jsdom) smoke test: app loads, biometrics tick, MIDI file is valid
```

## Tech stack

Vanilla JavaScript (ES2020) · Web Audio API · MediaRecorder · hand-written SMF/MIDI encoder · jsdom + node:test for CI

## Project structure

```
index.html              UI (all controls wired to the modules below)
audioEngine.js          Web Audio synth, drums, sequencer, recorder, analyser
biometricProcessor.js   biometric simulation, stress/focus/emotion scoring
midiGenerator.js        biometrics → melody/rhythm/harmony → .mid bytes
app.js                  controller: events, visualizer, shortcuts, sessions
docs/USER_MANUAL.md     long-form manual
```

## Status

**Working.** Fixed in this pass: the page now loads the real app (the previous `index.html` was a bare audio test), "Generate MIDI" crashed (`Assignment to constant variable`), MIDI events were written out of order (corrupt delta times), recordings were mislabelled as `.wav`, changing the step count silenced the sequencer, and BPM changes didn't apply while playing.

**Next steps:** real sensor input (Web Bluetooth heart-rate strap, Muse EEG, or ESP32), and a step-grid editor for the sequencer.

## License

MIT — see [LICENSE](LICENSE). © Jonathan Wiese / SonicScape Media.
