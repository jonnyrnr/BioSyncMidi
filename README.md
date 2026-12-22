<div align="center">
<img src="docs/banner.svg" alt="BioSync MIDI" width="100%">

<a href="https://jonnyrnr.github.io/BioSyncMidi/"><img alt="demo live" src="https://img.shields.io/badge/demo-live-ff6fae?style=for-the-badge&logo=githubpages&logoColor=fff"></a>
<a href="https://github.com/jonnyrnr/BioSyncMidi/actions"><img alt="deploy" src="https://img.shields.io/github/actions/workflow/status/jonnyrnr/BioSyncMidi/pages.yml?style=for-the-badge&label=build"></a>
<a href="LICENSE"><img alt="license MIT" src="https://img.shields.io/badge/license-MIT-22c55e?style=for-the-badge"></a>

<img alt="JavaScript" src="https://img.shields.io/badge/JavaScript-F7DF1E?style=flat-square&logo=javascript&logoColor=000">
<img alt="Web Audio" src="https://img.shields.io/badge/Web_Audio-ff6f00?style=flat-square&logo=webaudio&logoColor=fff">
<img alt="MIDI" src="https://img.shields.io/badge/MIDI-ffcc00?style=flat-square&logo=midi&logoColor=000">
<img alt="HTML5" src="https://img.shields.io/badge/HTML5-E34F26?style=flat-square&logo=html5&logoColor=fff">
<img alt="Node.js" src="https://img.shields.io/badge/Node.js-339933?style=flat-square&logo=nodedotjs&logoColor=fff">

### BrainWave Music Therapy: heart rate, stress and EEG bands drive a Web Audio synth, then render to a real Standard MIDI File.

**[▶ Open the live app](https://jonnyrnr.github.io/BioSyncMidi/)** · click **Initialize Audio Engine** first (browsers need a tap before sound)

</div>

<p align="center"><img src="docs/demo.gif" alt="BioSync MIDI demo" width="820"></p>

A zero-install browser app. A biometric engine produces heart-rate, stress, focus and EEG-band (alpha/beta/theta/delta) readings; those choose the key, scale, chords and rhythm of a generative piece you can hear live and export as a `.mid` for any DAW.

> The biometric signal is **simulated** today (`biometricProcessor.js`). The processing → music → MIDI pipeline is real and ready for a sensor feed (BLE heart-rate strap, Muse EEG, or an ESP32 over WebSerial).

## ✨ Features

- **Audio engine** (Web Audio): synthesized kick / snare / hi-hat / "bio" pads, 4–32 step sequencer, live BPM and volume
- **Biometric monitor**: heart rate, stress, focus, alpha waves; therapy modes Relax · Focus · Energy · Stress relief
- **Biometrics → music**: emotion picks key and chords, brainwave balance picks the scale, pulse drives the rhythm
- **MIDI export**: hand-written encoder for valid format-1 `.mid` (tempo, melody, drums on ch 10, harmony), verified with `mido`
- **Recording**: capture the audio output (WebM/Ogg) with MediaRecorder
- Real-time frequency visualizer, session stats, JSON session export/import, keyboard shortcuts
- Headless jsdom smoke test in CI

## 🧠 How it works

```mermaid
flowchart LR
  S[Sensor feed<br/>simulated today] --> BP[biometricProcessor.js<br/>HR · stress · focus · EEG bands]
  BP --> MG[midiGenerator.js<br/>key · scale · chords · rhythm]
  BP --> AE[audioEngine.js<br/>Web Audio synth + sequencer]
  MG --> SMF[(.mid file<br/>format 1)]
  MG --> AE
  AE --> OUT[🔊 speakers / MediaRecorder]
  APP[app.js controller<br/>UI · visualizer · shortcuts] --- BP & MG & AE
```

```text
index.html              UI, all controls wired to the modules below
audioEngine.js          Web Audio synth, drums, sequencer, recorder, analyser
biometricProcessor.js   biometric simulation, stress/focus/emotion scoring
midiGenerator.js        biometrics → melody/rhythm/harmony → .mid bytes
app.js                  controller: events, visualizer, shortcuts, sessions
docs/USER_MANUAL.md     long-form manual
```

## 🚀 Run it

No build step: open `index.html`, or serve the folder.
```bash
git clone https://github.com/jonnyrnr/BioSyncMidi.git && cd BioSyncMidi
npm start        # http://localhost:8080
npm install && npm test   # headless smoke test: app loads, biometrics tick, MIDI is valid
```
Keyboard: `Space` play/stop · `R` record · `M` generate MIDI · `B` biometric music · `1–4` pads. Full manual: [docs/USER_MANUAL.md](docs/USER_MANUAL.md).

## 🗺️ Roadmap

- [ ] Web Bluetooth heart-rate strap input
- [ ] Muse / OpenBCI EEG input
- [ ] ESP32 pulse sensor over WebSerial
- [ ] Step-grid editor for the sequencer
- [ ] Web MIDI out to hardware synths

## 📄 License

MIT © Jonathan Wiese ([@jonnyrnr](https://github.com/jonnyrnr)). See [LICENSE](LICENSE).
