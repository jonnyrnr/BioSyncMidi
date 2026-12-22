/**
 * BioSync MIDI app controller: wires the UI to the audio engine, the biometric
 * signal (simulated, manual, mic or camera pulse) and the MIDI generator.
 * © 2024 Jonathan Wiese @soniscapeMedia
 */
class MusicTherapyApp {
    constructor() {
        this.isRecording = false;
        this.visualizerAnimationId = null;
        this.canvas = null;
        this.canvasContext = null;
        this.init();
    }

    $(id) { return document.getElementById(id); }
    on(id, ev, fn) { const el = this.$(id); if (el) el.addEventListener(ev, fn); return el; }

    init() {
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => this.setup());
        else this.setup();
    }

    setup() {
        const eng = window.audioEngine, bio = window.biometricProcessor, midi = window.midiGenerator;
        this.initVisualizer();
        this.buildGrid();
        eng.onStep = (s) => this.highlightStep(s);
        eng.onBioBeat = (n, d) => { const el = this.$('bioNow'); if (el) el.textContent = `♪ note ${n} · ${Math.round(d.heartRate)} BPM · ${d.emotionalState}`; };
        eng.onState = () => this.startVisualizer();

        // Sound
        this.on('initAudio', 'click', () => {
            if (eng.ensure()) { eng.generateBiometricSound({ pulse: 100, emotion: 'Calm' }); this.notify('Sound is on. You should hear a short phrase.', 'success'); }
        });
        this.on('bpmSlider', 'input', (e) => { eng.setBPM(+e.target.value); });
        this.on('volumeSlider', 'input', (e) => eng.setVolume(+e.target.value));

        // Sequencer
        this.on('startSequencer', 'click', () => { eng.startSequencer(); this.startVisualizer(); });
        this.on('stopSequencer', 'click', () => eng.stopSequencer());
        this.on('randomizePattern', 'click', () => { eng.randomizeSequence(); this.buildGrid(); this.notify('New pattern', 'info'); });
        this.on('clearPattern', 'click', () => { eng.clearSequence(); this.buildGrid(); });
        this.on('lengthSelect', 'change', (e) => { eng.setLength(+e.target.value); this.$('lengthValue').textContent = e.target.value; this.buildGrid(); });

        // Pads: pointerdown for low latency on phones; keyboard/Enter still uses click
        document.querySelectorAll('.pad').forEach(pad => {
            const hit = () => { eng.playDrumSound(pad.dataset.sound); pad.classList.add('hit'); setTimeout(() => pad.classList.remove('hit'), 110); this.startVisualizer(); };
            pad.addEventListener('pointerdown', (e) => { e.preventDefault(); hit(); });
            pad.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); hit(); } });
        });

        // Biometric source
        document.querySelectorAll('input[name=src]').forEach(r => r.addEventListener('change', async (e) => {
            const src = e.target.value;
            this.$('ppgVideo').style.display = src === 'camera' ? 'block' : 'none';
            this.$('sensorStatus').textContent = src === 'mic' ? 'Asking for microphone…' : src === 'camera' ? 'Asking for camera…' : '';
            try { await bio.setSource(src); this.notify(`Signal source: ${e.target.parentElement.textContent.trim()}`, 'info'); }
            catch (err) {
                this.$('sensorStatus').textContent = `Could not use ${src}: ${err.message || err}. Switched to manual sliders.`;
                document.querySelector('input[name=src][value=manual]').checked = true;
                await bio.setSource('manual');
            }
            if (!bio.isMonitoring) { bio.startMonitoring(); this.$('startBiometric').textContent = 'Pause signal'; }
        }));
        const slider = (id, key, out) => this.on(id, 'input', (e) => {
            this.$(out).textContent = e.target.value;
            bio.setManual({ [key]: +e.target.value });
            if (bio.source !== 'manual' && bio.source !== 'camera') { document.querySelector('input[name=src][value=manual]').click(); }
        });
        slider('hrSlider', 'hr', 'hrValue'); slider('stressSlider', 'stress', 'stressValue'); slider('focusSlider', 'focus', 'focusValue');

        this.on('startBiometric', 'click', (e) => {
            if (bio.isMonitoring) { bio.stopMonitoring(); e.target.textContent = 'Resume signal'; }
            else { bio.startMonitoring(); e.target.textContent = 'Pause signal'; }
        });
        const presets = { relaxationMode: ['relaxation', 62, 10, 35], focusMode: ['focus', 75, 30, 85], energyMode: ['energy', 115, 45, 70], stressReliefMode: ['stress_relief', 68, 15, 40] };
        Object.entries(presets).forEach(([id, [mode, hr, stress, focus]]) => this.on(id, 'click', () => {
            if (bio.source === 'manual') {
                bio.setManual({ hr, stress, focus });
                [['hrSlider', 'hrValue', hr], ['stressSlider', 'stressValue', stress], ['focusSlider', 'focusValue', focus]].forEach(([s, o, v]) => { this.$(s).value = v; this.$(o).textContent = v; });
            } else bio.setTherapyMode(mode);
            this.notify(`${mode.replace('_', ' ')} mode`, 'info');
        }));

        // Bio music
        this.on('bioMusic', 'click', (e) => {
            if (eng.bio.on) { eng.stopBioMusic(); e.target.textContent = '▶ Start bio music'; this.$('bioNow').textContent = 'Stopped'; }
            else if (eng.startBioMusic(() => bio.currentData)) { e.target.textContent = '■ Stop bio music'; this.startVisualizer(); }
        });
        this.on('generateBiometric', 'click', () => { bio.generateBiometricMusic(); this.startVisualizer(); });

        // Tempo follows heart rate
        setInterval(() => {
            if (this.$('syncTempo') && this.$('syncTempo').checked) {
                const hr = Math.round(bio.currentData.heartRate);
                eng.setBPM(hr); this.$('bpmSlider').value = hr;
            }
        }, 500);

        // MIDI out (optional)
        this.on('midiConnect', 'click', async () => {
            const st = this.$('midiOutStatus');
            try {
                const outs = await eng.midi.connect();
                const sel = this.$('midiOutputs');
                const fill = () => {
                    const list = eng.midi.outputs();
                    sel.innerHTML = list.map(o => `<option value="${o.id}">${o.name}</option>`).join('');
                    sel.hidden = !list.length;
                    st.textContent = list.length ? `Sending to: ${eng.midi.output ? eng.midi.output.name : list[0].name}. Pads, steps and bio music all send notes.` : 'MIDI is allowed, but no output devices are connected. Plug one in (or open a virtual MIDI port) and it will appear.';
                };
                eng.midi.onchange = fill; fill();
                if (!outs.length) this.notify('No MIDI outputs found', 'warning');
            } catch (err) { st.textContent = err.message; }
        });
        this.on('midiOutputs', 'change', (e) => { eng.midi.select(e.target.value); this.$('midiOutStatus').textContent = `Sending to: ${eng.midi.output ? eng.midi.output.name : 'none'}`; });

        // MIDI file
        this.on('generateMidi', 'click', () => { bio.generateMIDIFromBiometrics(); this.notify('30-second MIDI file generated from the current signal', 'success'); });
        this.on('playMidi', 'click', () => { midi.playMIDI(); this.startVisualizer(); });
        this.on('stopMidi', 'click', () => { midi.stopPreview(); this.$('midiStatus').textContent = 'Preview stopped'; });
        this.on('downloadMidi', 'click', () => midi.downloadMIDI());

        // Recording & session
        this.on('recordAudio', 'click', () => this.toggleRecording());
        this.on('exportSession', 'click', () => this.exportSession());
        this.on('loadSessionBtn', 'click', () => this.$('loadSession').click());
        this.on('loadSession', 'change', (e) => { if (e.target.files[0]) this.loadSession(e.target.files[0]); });

        document.addEventListener('keydown', (e) => this.handleKeyboardShortcuts(e));
        bio.startMonitoring();
    }

    buildGrid() {
        const eng = window.audioEngine, grid = this.$('stepGrid');
        if (!grid) return;
        const rows = [['kick', 'Kick'], ['snare', 'Snare'], ['hihat', 'Hat'], ['biometric', 'Bio']];
        grid.innerHTML = '';
        rows.forEach(([key, label]) => {
            const row = document.createElement('div'); row.className = 'row';
            row.innerHTML = `<b>${label}</b>`;
            eng.sequence.forEach((step, i) => {
                const c = document.createElement('button');
                c.type = 'button';
                c.className = 'cell' + (step[key] ? ' on' : '') + (i % 4 === 0 ? ' beat' : '');
                c.dataset.step = i; c.setAttribute('aria-label', `${label} step ${i + 1}`); c.setAttribute('aria-pressed', !!step[key]);
                c.addEventListener('click', () => {
                    const v = eng.toggleStep(key, i);
                    c.classList.toggle('on', v); c.setAttribute('aria-pressed', v);
                    if (v && !eng.isPlaying) eng.playDrumSound(key);   // audition the sound you just turned on
                });
                row.appendChild(c);
            });
            grid.appendChild(row);
        });
    }
    highlightStep(s) {
        document.querySelectorAll('.cell.now').forEach(c => c.classList.remove('now'));
        if (s >= 0) document.querySelectorAll(`.cell[data-step="${s}"]`).forEach(c => c.classList.add('now'));
    }

    initVisualizer() {
        this.canvas = this.$('visualizerCanvas');
        if (this.canvas) {
            this.canvasContext = this.canvas.getContext('2d');
            this.canvas.width = this.canvas.offsetWidth || 1100;
            this.canvas.height = this.canvas.offsetHeight || 160;
        }
    }
    startVisualizer() {
        if (!this.canvas || !this.canvasContext || this.visualizerAnimationId || !window.audioEngine.analyser) return;
        const ctx = this.canvasContext;
        const draw = () => {
            const data = window.audioEngine.getAnalyserData();
            const w = this.canvas.width, h = this.canvas.height;
            ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.fillRect(0, 0, w, h);
            if (data) {
                const bw = w / data.length;
                for (let i = 0; i < data.length; i++) {
                    const bh = (data[i] / 255) * h;
                    const g = ctx.createLinearGradient(0, h - bh, 0, h);
                    g.addColorStop(0, '#ff6b6b'); g.addColorStop(0.5, '#4ecdc4'); g.addColorStop(1, '#667eea');
                    ctx.fillStyle = g; ctx.fillRect(i * bw, h - bh, bw, bh);
                }
            }
            this.visualizerAnimationId = requestAnimationFrame(draw);
        };
        draw();
    }
    stopVisualizer() { if (this.visualizerAnimationId) cancelAnimationFrame(this.visualizerAnimationId); this.visualizerAnimationId = null; }

    async toggleRecording() {
        const b = this.$('recordAudio'), eng = window.audioEngine;
        if (!this.isRecording) {
            if (await eng.startRecording()) { this.isRecording = true; b.textContent = '■ Stop recording'; this.notify('Recording. Play something, then press Stop recording.', 'info'); }
            else this.notify('Recording is not supported in this browser', 'error');
        } else {
            eng.stopRecording(); this.isRecording = false; b.textContent = '⏺ Record audio'; this.notify('Recording saved (downloaded)', 'success');
        }
    }

    handleKeyboardShortcuts(e) {
        if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) || e.target.classList.contains('cell')) return;
        const eng = window.audioEngine;
        switch (e.key.toLowerCase()) {
            case ' ': e.preventDefault(); eng.isPlaying ? eng.stopSequencer() : (eng.startSequencer(), this.startVisualizer()); break;
            case 'r': this.toggleRecording(); break;
            case 'm': window.biometricProcessor.generateMIDIFromBiometrics(); break;
            case 'b': this.$('bioMusic').click(); break;
            case '1': eng.playDrumSound('kick'); break;
            case '2': eng.playDrumSound('snare'); break;
            case '3': eng.playDrumSound('hihat'); break;
            case '4': eng.playDrumSound('biometric'); break;
        }
    }

    notify(message, type = 'info') {
        const n = document.createElement('div');
        n.setAttribute('role', 'status');
        const bg = { success: 'linear-gradient(45deg,#4ecdc4,#44a08d)', error: 'linear-gradient(45deg,#ff6b6b,#ff8e53)', info: 'linear-gradient(45deg,#667eea,#764ba2)', warning: 'linear-gradient(45deg,#f093fb,#f5576c)' };
        n.style.cssText = `position:fixed;top:16px;right:16px;padding:12px 16px;border-radius:10px;color:#fff;font-weight:600;z-index:1000;max-width:320px;background:${bg[type] || bg.info}`;
        n.textContent = message;
        document.body.appendChild(n);
        setTimeout(() => n.remove(), 2600);
    }
    showNotification(m, t) { this.notify(m, t); }

    exportSession() {
        const eng = window.audioEngine, bio = window.biometricProcessor;
        const data = {
            timestamp: new Date().toISOString(),
            audioEngine: { bpm: eng.bpm, sequence: eng.sequence },
            source: bio.source, manual: bio.manual,
            biometrics: bio.currentData, biometricHistory: bio.history,
            midiGenerated: parseInt(this.$('midiGenerated').textContent, 10) || 0,
        };
        const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
        const a = document.createElement('a'); a.href = url; a.download = `biosync_session_${Date.now()}.json`;
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
        this.notify('Session exported', 'success');
    }
    loadSession(file) {
        const r = new FileReader();
        r.onload = (e) => {
            try {
                const d = JSON.parse(e.target.result), eng = window.audioEngine, bio = window.biometricProcessor;
                if (d.audioEngine) {
                    eng.setBPM(d.audioEngine.bpm || 120); this.$('bpmSlider').value = eng.bpm;
                    if (Array.isArray(d.audioEngine.sequence) && d.audioEngine.sequence.length) { eng.sequence = d.audioEngine.sequence; this.buildGrid(); }
                }
                if (d.biometrics) { bio.currentData = { ...bio.currentData, ...d.biometrics }; bio.updateUI(); }
                this.notify('Session loaded', 'success');
            } catch (err) { this.notify('That file is not a BioSync session', 'error'); }
        };
        r.readAsText(file);
    }
}

window.addEventListener('load', () => { window.musicTherapyApp = new MusicTherapyApp(); });
