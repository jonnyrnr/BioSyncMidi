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

**[▶ Open the live app](https://jonnyrnr.github.io/BioSyncMidi/)** · sound starts on your first tap (any button or pad)

</div>

<p align="center"><img src="docs/demo.gif" alt="BioSync MIDI demo" width="820"></p>

A zero-install browser app. A biometric engine produces heart-rate, stress, focus and EEG-band (alpha/beta/theta/delta) readings; those choose the key, scale, chords and rhythm of a generative piece you can hear live and export as a `.mid` for any DAW.

No sensor needed. Pick a signal source:

| Source | What drives the music |
|---|---|
| **Simulated** | a slow random walk of heart rate and EEG bands |
| **Manual sliders** | heart rate (40–180), stress and focus, so you can steer it by hand |
| **Microphone (breath)** | your breath or voice level raises heart rate and stress |
| **Camera pulse** | fingertip over the phone's rear camera (flash turns on where supported): red-channel photoplethysmography counts real heartbeats |

## ✨ Features

- **Sound on first tap**: the AudioContext is created and resumed on the first tap or key press anywhere (browser autoplay rules), with an iOS unlock; every play call resumes it too.
- **Step sequencer**: tap cells on a 4-row grid (kick, snare, hat, bio), 8/16/32 steps, lookahead scheduling for steady timing, playhead highlight, new pattern and clear.
- **Pads**: synthesized kick (pitch sweep), snare and hi-hat (filtered noise) and a pitched bio voice; pointer-down triggering for low latency, keys 1–4.
- **Bio music (live)**: one note per heartbeat, the scale follows your state (calm = major pentatonic, stressed = minor, focused = dorian), filter brightness follows alpha, a pad chord every 4 beats. Optional: lock the sequencer tempo to heart rate.
- **MIDI out (optional)**: connect a Web MIDI device (Chrome/Edge/Android) and pads, steps and bio music send notes (drums on channel 10). Without Web MIDI, everything still plays in the browser.
- **MIDI file**: generate a 30-second format-1 `.mid` from the current signal, **preview the actual notes in the file**, and download it.
- **Recording** to WebM/Ogg, JSON session export/import, frequency visualizer.
- Headless jsdom smoke test in CI; Playwright click test with a real autoplay policy (see below).

## 🧠 How it works

```mermaid
flowchart LR
  S[Signal source<br/>sim · sliders · mic · camera pulse] --> BP[biometricProcessor.js<br/>HR · stress · focus · EEG bands]
  BP --> MG[midiGenerator.js<br/>key · scale · chords · rhythm]
  BP --> AE[audioEngine.js<br/>Web Audio synth + sequencer]
  MG --> SMF[(.mid file<br/>format 1)]
  MG --> AE
  AE --> OUT[🔊 speakers / MediaRecorder]
  APP[app.js controller<br/>UI · visualizer · shortcuts] --- BP & MG & AE
```

```text
index.html              UI, all controls wired to the modules below
audioEngine.js          Web Audio synth, drums, sequencer, bio music, Web MIDI out, recorder
biometricProcessor.js   signal sources (sim, manual, mic, camera PPG), stress/focus/emotion scoring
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
