/**
 * Audio engine for BioSync MIDI (BrainWave Music Therapy)
 * Web Audio synth drums + tones, a lookahead step sequencer, a biometric-driven
 * generative "Bio Music" mode, recording, and optional Web MIDI output.
 *
 * Browsers start audio "suspended" until the user taps something (autoplay policy).
 * The engine creates/resumes its AudioContext on the first tap or key press anywhere
 * on the page, and every play call also resumes it, so sound always starts on click.
 * © 2024 Jonathan Wiese @soniscapeMedia
 */

const DRUM_NOTES = { kick: 36, snare: 38, hihat: 42, biometric: 76 }; // General MIDI drum map (ch 10)

class MidiOut {
    constructor() { this.access = null; this.output = null; this.status = 'off'; }
    get supported() { return typeof navigator !== 'undefined' && !!navigator.requestMIDIAccess; }
    async connect() {
        if (!this.supported) { this.status = 'unsupported'; throw new Error('Web MIDI is not supported in this browser (try Chrome, Edge or Opera on desktop/Android). Sound still plays here.'); }
        try { this.access = await navigator.requestMIDIAccess({ sysex: false }); }
        catch (e) { this.status = 'denied'; throw new Error('MIDI permission was denied. Sound still plays here.'); }
        this.access.onstatechange = () => this.onchange && this.onchange();
        const outs = this.outputs();
        this.output = outs[0] || null;
        this.status = this.output ? 'connected' : 'no-outputs';
        return outs;
    }
    outputs() { return this.access ? Array.from(this.access.outputs.values()) : []; }
    select(id) { this.output = this.outputs().find(o => o.id === id) || null; this.status = this.output ? 'connected' : 'no-outputs'; }
    note(note, velocity = 100, durMs = 150, channel = 0) {
        if (!this.output) return false;
        const n = Math.max(0, Math.min(127, Math.round(note))), v = Math.max(1, Math.min(127, Math.round(velocity)));
        try {
            this.output.send([0x90 | channel, n, v]);
            this.output.send([0x80 | channel, n, 0], (typeof performance !== 'undefined' ? performance.now() : 0) + durMs);
            return true;
        } catch (e) { return false; }
    }
    panic() { if (this.output) for (let ch = 0; ch < 16; ch++) try { this.output.send([0xB0 | ch, 123, 0]); } catch (e) {} }
}

class AudioEngine {
    constructor() {
        this.audioContext = null;
        this.masterGain = null;
        this.analyser = null;
        this.dataArray = null;
        this.isInitialized = false;
        this.isPlaying = false;
        this.bpm = 120;
        this.volume = 0.6;
        this.currentStep = 0;
        this.steps = 16;
        this.sequence = AudioEngine.defaultPattern(16);
        this.noiseBuffer = null;
        this.recording = false;
        this.mediaRecorder = null;
        this.recordedChunks = [];
        this.midi = new MidiOut();
        this.onStep = null;          // UI callback(stepIndex)
        this.onState = null;         // UI callback(stateText)
        this.notesPlayed = 0;        // for tests / status
        this._timer = null;
        this._nextTime = 0;
        this.bio = { on: false, timer: null, next: 0, beat: 0, getData: null };
        this._installUnlock();
    }

    static defaultPattern(n) {
        return Array.from({ length: n }, (_, i) => ({
            kick: i % 8 === 0 || i % 16 === 10,
            snare: i % 8 === 4,
            hihat: i % 2 === 0,
            biometric: i % 16 === 14,
            note: null,
        }));
    }

    /** Create (once) and resume the AudioContext. Safe to call from any click handler. */
    ensure() {
        const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
        if (!AC) { this._status('Audio: this browser has no Web Audio support'); return false; }
        if (!this.audioContext) {
            try {
                this.audioContext = new AC({ latencyHint: 'interactive' });
            } catch (e) { this._status('Audio: could not start (' + e.message + ')'); return false; }
            const ctx = this.audioContext;
            this.masterGain = ctx.createGain();
            this.masterGain.gain.value = this.volume;
            const comp = ctx.createDynamicsCompressor();
            comp.threshold.value = -12; comp.ratio.value = 4;
            this.analyser = ctx.createAnalyser();
            this.analyser.fftSize = 256;
            this.dataArray = new Uint8Array(this.analyser.frequencyBinCount);
            this.bus = ctx.createGain();
            this.bus.connect(this.analyser);
            this.analyser.connect(this.masterGain);
            this.masterGain.connect(comp);
            comp.connect(ctx.destination);
            this.recordDest = ctx.createMediaStreamDestination ? ctx.createMediaStreamDestination() : null;
            if (this.recordDest) comp.connect(this.recordDest);
            // white-noise buffer for snare / hi-hat
            const len = ctx.sampleRate;
            this.noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
            const d = this.noiseBuffer.getChannelData(0);
            for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
            ctx.onstatechange = () => this._status();
            this.isInitialized = true;
        }
        if (this.audioContext.state !== 'running') {
            const p = this.audioContext.resume();
            if (p && p.then) p.then(() => this._status()).catch(() => {});
            // iOS: playing a tiny silent buffer inside the gesture unlocks output
            try { const s = this.audioContext.createBufferSource(); s.buffer = this.audioContext.createBuffer(1, 1, 22050); s.connect(this.audioContext.destination); s.start(0); } catch (e) {}
        }
        this._status();
        return true;
    }
    // Back-compat with the old "Initialize" button.
    async initialize() { return this.ensure(); }

    _installUnlock() {
        if (typeof document === 'undefined') return;
        const unlock = () => { this.ensure(); };
        ['pointerdown', 'touchstart', 'keydown', 'mousedown'].forEach(ev => document.addEventListener(ev, unlock, { capture: true, passive: true }));
    }

    _status(msg) {
        const s = msg || (this.audioContext
            ? (this.audioContext.state === 'running' ? `Audio: on ✓ (${this.audioContext.sampleRate} Hz)` : 'Audio: waiting for a tap… (tap any button or pad)')
            : 'Audio: off. Tap any button or pad to start sound.');
        const el = typeof document !== 'undefined' && document.getElementById('audioStatus');
        if (el) el.textContent = s;
        if (this.onState) this.onState(s);
    }
    updateStatus(m) { this._status(m); }

    get now() { return this.audioContext ? this.audioContext.currentTime : 0; }

    setBPM(bpm) {
        this.bpm = Math.max(40, Math.min(200, Math.round(bpm)));
        const el = typeof document !== 'undefined' && document.getElementById('bpmValue');
        if (el) el.textContent = this.bpm;
    }
    setVolume(volume) {
        this.volume = Math.max(0, Math.min(1, volume / 100));
        if (this.masterGain) this.masterGain.gain.setTargetAtTime(this.volume, this.now, 0.02);
        const el = typeof document !== 'undefined' && document.getElementById('volumeValue');
        if (el) el.textContent = Math.round(volume);
    }

    // ---------- voices ----------
    _env(g, t, peak, attack, decay) {
        g.gain.cancelScheduledValues(t);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(peak, t + attack);
        g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    }
    _noise(t, dur, filterType, freq, peak) {
        const ctx = this.audioContext, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
        src.buffer = this.noiseBuffer; f.type = filterType; f.frequency.value = freq;
        src.connect(f); f.connect(g); g.connect(this.bus);
        this._env(g, t, peak, 0.002, dur);
        src.start(t); src.stop(t + dur + 0.05);
    }
    _osc(type, freq, t, dur, peak, sweepTo) {
        const ctx = this.audioContext, o = ctx.createOscillator(), g = ctx.createGain();
        o.type = type; o.frequency.setValueAtTime(freq, t);
        if (sweepTo) o.frequency.exponentialRampToValueAtTime(sweepTo, t + dur * 0.8);
        o.connect(g); g.connect(this.bus);
        this._env(g, t, peak, 0.004, dur);
        o.start(t); o.stop(t + dur + 0.05);
    }

    /** Play a drum voice now (or at time t). Also sends MIDI if an output is connected. */
    playDrumSound(type, frequency = null, t = null) {
        if (!this.ensure()) return false;
        const at = t == null ? this.now : t;
        switch (type) {
            case 'kick': this._osc('sine', 150, at, 0.45, 0.9, 42); break;
            case 'snare': this._noise(at, 0.18, 'highpass', 1200, 0.5); this._osc('triangle', 190, at, 0.12, 0.35, 150); break;
            case 'hihat': this._noise(at, 0.05, 'highpass', 7000, 0.28); break;
            default: this._osc('triangle', frequency || 880, at, 0.3, 0.35); this._osc('sine', (frequency || 880) * 2, at, 0.15, 0.1);
        }
        this.notesPlayed++;
        const delayMs = Math.max(0, (at - this.now) * 1000);
        if (this.midi.output) setTimeout(() => this.midi.note(DRUM_NOTES[type] || 76, 110, 100, 9), delayMs);
        return true;
    }

    /** Play a pitched tone (Hz). type: sine | triangle | sawtooth | square */
    playTone(frequency, duration = 0.4, type = 'triangle', t = null, peak = 0.25) {
        if (!this.ensure()) return false;
        const ctx = this.audioContext, at = t == null ? this.now : t;
        const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
        o.type = type; o.frequency.setValueAtTime(frequency, at);
        f.type = 'lowpass'; f.frequency.value = this.toneCutoff || 3000; f.Q.value = 1;
        o.connect(f); f.connect(g); g.connect(this.bus);
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(peak, at + Math.min(0.08, duration / 3));
        g.gain.exponentialRampToValueAtTime(0.0001, at + duration);
        o.start(at); o.stop(at + duration + 0.05);
        this.notesPlayed++;
        if (this.midi.output) setTimeout(() => this.midi.note(AudioEngine.freqToMidi(frequency), 90, duration * 1000, 0), Math.max(0, (at - this.now) * 1000));
        return true;
    }
    playNote(midiNote, duration = 0.4, type = 'triangle', t = null, peak = 0.25) { return this.playTone(AudioEngine.midiToFreq(midiNote), duration, type, t, peak); }

    static midiToFreq(n) { return 440 * Math.pow(2, (n - 69) / 12); }
    static freqToMidi(f) { return Math.round(69 + 12 * Math.log2(f / 440)); }

    // ---------- step sequencer (lookahead scheduler: steady timing even when the tab is busy) ----------
    startSequencer() {
        if (!this.ensure() || this.isPlaying) return false;
        this.isPlaying = true;
        this.currentStep = 0;
        this._nextTime = this.now + 0.06;
        const tick = () => {
            const stepDur = 60 / this.bpm / 4;
            while (this._nextTime < this.now + 0.12) {
                this.playStep(this.currentStep, this._nextTime);
                const s = this.currentStep, delay = Math.max(0, (this._nextTime - this.now) * 1000);
                setTimeout(() => { if (this.isPlaying) { this.updateProgress(s); if (this.onStep) this.onStep(s); } }, delay);
                this._nextTime += stepDur;
                this.currentStep = (this.currentStep + 1) % this.sequence.length;
            }
        };
        tick();
        this._timer = setInterval(tick, 25);
        this._status('Sequencer: playing ▶');
        return true;
    }
    stopSequencer() {
        if (this._timer) clearInterval(this._timer);
        this._timer = null;
        this.isPlaying = false;
        this.currentStep = 0;
        this.updateProgress(-1);
        if (this.onStep) this.onStep(-1);
        this._status('Sequencer: stopped');
    }
    playStep(step, t) {
        const s = this.sequence[step];
        if (!s) return;
        if (s.kick) this.playDrumSound('kick', null, t);
        if (s.snare) this.playDrumSound('snare', null, t);
        if (s.hihat) this.playDrumSound('hihat', null, t);
        if (s.biometric) this.playDrumSound('biometric', this.bioPitch ? AudioEngine.midiToFreq(this.bioPitch) : 880, t);
        if (s.note) this.playTone(s.note, 0.2, 'triangle', t);
    }
    updateProgress(step) {
        const bar = typeof document !== 'undefined' && document.getElementById('playProgress');
        if (bar) bar.style.width = (step < 0 ? 0 : ((step + 1) / this.sequence.length) * 100) + '%';
    }
    setLength(n) {
        const old = this.sequence;
        this.sequence = Array.from({ length: n }, (_, i) => old[i] ? { ...old[i] } : { ...AudioEngine.defaultPattern(n)[i] });
        this.steps = n;
    }
    toggleStep(row, i) { const s = this.sequence[i]; if (s) s[row] = !s[row]; return s && s[row]; }
    clearSequence() { this.sequence = this.sequence.map(() => ({ kick: false, snare: false, hihat: false, biometric: false, note: null })); }
    randomizeSequence() {
        this.sequence = this.sequence.map((_, i) => ({
            kick: i % 4 === 0 ? Math.random() > 0.2 : Math.random() > 0.85,
            snare: i % 8 === 4 ? true : Math.random() > 0.92,
            hihat: Math.random() > 0.35,
            biometric: Math.random() > 0.85,
            note: null,
        }));
    }

    // ---------- Bio Music: generative music driven live by the biometric signal ----------
    static scaleFor(state) {
        return {
            Calm: [0, 2, 4, 7, 9],          // major pentatonic
            Relaxed: [0, 2, 4, 7, 9, 11],    // lydian-ish
            Focused: [0, 2, 3, 5, 7, 9, 10], // dorian
            Energized: [0, 2, 4, 5, 7, 9, 11],
            Stressed: [0, 2, 3, 5, 7, 8, 10] // natural minor
        }[state] || [0, 2, 4, 7, 9];
    }
    startBioMusic(getData) {
        if (!this.ensure()) return false;
        this.bio.getData = getData;
        if (this.bio.on) return true;
        this.bio.on = true; this.bio.beat = 0; this.bio.next = this.now + 0.05;
        const tick = () => {
            const d = this.bio.getData ? this.bio.getData() : { heartRate: 72, emotionalState: 'Calm', alphaWaves: 9, betaWaves: 15 };
            const beatDur = 60 / Math.max(40, Math.min(180, d.heartRate || 72));  // one note per heartbeat
            const scale = AudioEngine.scaleFor(d.emotionalState);
            const root = 57; // A3
            this.toneCutoff = 600 + Math.min(1, (d.alphaWaves || 9) / 12) * 3400;
            while (this.bio.next < this.now + 0.15) {
                const t = this.bio.next, b = this.bio.beat;
                const focus = Math.min(1, Math.max(0, ((d.betaWaves || 15) - 12) / 18));
                const deg = scale[Math.floor((Math.sin(b * 0.7) * 0.5 + 0.5) * scale.length) % scale.length];
                const oct = focus > 0.5 && b % 2 ? 12 : 0;
                const n = root + 12 + deg + oct;
                this.bioPitch = n;
                this.playNote(n, beatDur * 0.9, 'triangle', t, 0.22);            // melody on each beat
                this.playDrumSound('kick', null, t);                               // the heartbeat itself ("lub")
                this.playDrumSound('hihat', null, t + beatDur * 0.28);             // "dub"
                if (b % 4 === 0) [0, 4, 7].forEach(iv => {                          // pad chord every 4 beats
                    const deg2 = scale[(scale.indexOf(deg) + iv / 2) % scale.length] || 0;
                    this.playNote(root + deg2, beatDur * 3.8, 'sine', t, 0.08);
                });
                const nowMs = Math.max(0, (t - this.now) * 1000);
                if (this.onBioBeat) setTimeout(() => this.onBioBeat(n, d), nowMs);
                this.bio.beat++; this.bio.next += beatDur;
            }
        };
        tick();
        this.bio.timer = setInterval(tick, 40);
        return true;
    }
    stopBioMusic() { this.bio.on = false; if (this.bio.timer) clearInterval(this.bio.timer); this.bio.timer = null; }

    /** One-shot phrase from a biometric snapshot (the old "Play Biometric Music" button). */
    generateBiometricSound(biometricData) {
        if (!this.ensure()) return false;
        const { pulse = 72, emotion = 'Calm' } = biometricData || {};
        const scale = AudioEngine.scaleFor(emotion), beat = 60 / Math.max(40, Math.min(180, pulse));
        const t0 = this.now + 0.05;
        for (let i = 0; i < 8; i++) this.playNote(60 + scale[(i * 2) % scale.length] + (i > 4 ? 12 : 0), beat * 0.8, 'triangle', t0 + i * beat / 2, 0.22);
        [0, 2, 4].forEach(k => this.playNote(48 + scale[k % scale.length], beat * 4, 'sine', t0, 0.1));
        return true;
    }

    // ---------- recording ----------
    async startRecording() {
        if (!this.ensure()) return false;
        if (!this.recordDest || typeof MediaRecorder === 'undefined') { this._status('Recording is not supported in this browser'); return false; }
        try {
            this.mediaRecorder = new MediaRecorder(this.recordDest.stream);
            this.recordedChunks = [];
            this.mediaRecorder.ondataavailable = (e) => { if (e.data.size > 0) this.recordedChunks.push(e.data); };
            this.mediaRecorder.onstop = () => {
                const mimeType = this.mediaRecorder.mimeType || 'audio/webm';
                const ext = mimeType.includes('ogg') ? 'ogg' : mimeType.includes('mp4') ? 'm4a' : 'webm';
                this.downloadAudio(new Blob(this.recordedChunks, { type: mimeType }), `biosync_session.${ext}`);
            };
            this.mediaRecorder.start();
            this.recording = true;
            this._status('Recording 🔴 (play something, then press Stop recording)');
            return true;
        } catch (error) {
            this._status('Recording failed: ' + error.message);
            return false;
        }
    }
    stopRecording() {
        if (this.mediaRecorder && this.recording) { this.mediaRecorder.stop(); this.recording = false; this._status('Recording saved'); }
    }
    downloadAudio(blob, filename) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a'); a.href = url; a.download = filename;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
    }
    getAnalyserData() {
        if (this.analyser && this.dataArray) { this.analyser.getByteFrequencyData(this.dataArray); return this.dataArray; }
        return null;
    }
}

window.AudioEngine = AudioEngine;
window.audioEngine = new AudioEngine();
