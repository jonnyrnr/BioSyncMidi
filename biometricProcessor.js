/**
 * Biometric Data Processor for BrainWave Music Therapy
 * Simulates and processes EEG, heart rate, and other biometric data
 * © 2024 Jonathan Wiese @soniscapeMedia
 */

class BiometricProcessor {
    constructor() {
        this.isMonitoring = false;
        this.currentData = {
            heartRate: 72,
            stressLevel: 'Low',
            focusLevel: 'Medium',
            alphaWaves: 8.5,
            betaWaves: 15.2,
            thetaWaves: 6.1,
            deltaWaves: 2.3,
            emotionalState: 'Calm',
            arousal: 0.3,
            valence: 0.7
        };
        
        this.history = [];
        this.monitoringInterval = null;
        this.sessionStartTime = null;
        this.stressReductionProgress = 0;
        this.relaxationScore = 0;
        this.source = 'sim';            // sim | manual | mic | camera
        this.manual = { hr: 72, stress: 30, focus: 50 };
        this.sensor = { stream: null, level: 0, ppg: [], bpm: null, quality: '' };
    }

    // ---------- input sources ----------
    /** Switch the signal source. Returns a promise (mic/camera ask permission). */
    async setSource(src) {
        this.stopSensor();
        this.source = src;
        if (src === 'mic') await this.startMic();
        if (src === 'camera') await this.startCamera();
        this.tick();
        return this.source;
    }
    setManual(v) { Object.assign(this.manual, v); if (this.source === 'manual') this.tick(); }

    /** Map heart rate + stress(0-100) + focus(0-100) onto the EEG-style bands the music uses. */
    applyLevels(hr, stress, focus) {
        const d = this.currentData;
        d.heartRate = Math.max(40, Math.min(180, hr));
        d.betaWaves = 12 + (Math.max(0, Math.min(100, focus)) / 100) * 18;          // 12-30 Hz
        d.alphaWaves = 12 - (Math.max(0, Math.min(100, stress)) / 100) * 6;         // 6-12 Hz
        d.thetaWaves = 8 - (focus / 100) * 4;
        d.deltaWaves = 2;
        this.calculateStressLevel(); this.calculateFocusLevel(); this.calculateEmotionalState(); this.updateTherapyProgress();
    }

    async startMic() {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('Microphone not available in this browser.');
        const eng = window.audioEngine; eng.ensure();
        const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false } });
        const src = eng.audioContext.createMediaStreamSource(stream);
        const an = eng.audioContext.createAnalyser(); an.fftSize = 1024;
        src.connect(an); // not connected to the speakers: no feedback
        const buf = new Float32Array(an.fftSize);
        this.sensor = { ...this.sensor, stream, read: () => { an.getFloatTimeDomainData(buf); let s = 0; for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i]; return Math.sqrt(s / buf.length); } };
        this.sensor.timer = setInterval(() => {
            const rms = this.sensor.read();
            const lvl = Math.min(1, rms * 12);                    // breath / voice level 0-1
            this.sensor.level = this.sensor.level * 0.85 + lvl * 0.15;
        }, 50);
    }

    async startCamera() {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('Camera not available in this browser.');
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: 160, height: 120 } });
        const track = stream.getVideoTracks()[0];
        try { await track.applyConstraints({ advanced: [{ torch: true }] }); } catch (e) { /* torch not supported: fine */ }
        const video = document.getElementById('ppgVideo') || document.createElement('video');
        video.muted = true; video.playsInline = true; video.srcObject = stream; await video.play().catch(() => {});
        const c = document.createElement('canvas'); c.width = 40; c.height = 30; const g = c.getContext('2d', { willReadFrequently: true });
        this.sensor = { ...this.sensor, stream, ppg: [], bpm: null, quality: 'Place a fingertip over the rear camera (and flash)' };
        this.sensor.timer = setInterval(() => {
            if (video.readyState < 2) return;
            g.drawImage(video, 0, 0, 40, 30);
            const px = g.getImageData(0, 0, 40, 30).data; let r = 0, gr = 0;
            for (let i = 0; i < px.length; i += 4) { r += px[i]; gr += px[i + 1]; }
            const n = px.length / 4; r /= n; gr /= n;
            const now = performance.now();
            this.sensor.ppg.push({ t: now, v: r });
            while (this.sensor.ppg.length && now - this.sensor.ppg[0].t > 10000) this.sensor.ppg.shift();
            const covered = r > 90 && r > gr * 1.6;                  // red-dominant = finger over lens
            this.sensor.bpm = BiometricProcessor.estimateBPM(this.sensor.ppg);
            this.sensor.quality = !covered ? 'No finger detected: cover the rear camera fully' : this.sensor.bpm ? 'Pulse detected' : 'Hold still… reading pulse';
        }, 33);
    }

    /** Count peaks in a detrended signal over the window (fingertip photoplethysmography). */
    static estimateBPM(samples) {
        if (samples.length < 60) return null;
        const span = (samples[samples.length - 1].t - samples[0].t) / 1000;
        if (span < 5) return null;
        const w = 15, det = samples.map((s, i) => {
            let a = 0, k = 0; for (let j = Math.max(0, i - w); j <= Math.min(samples.length - 1, i + w); j++) { a += samples[j].v; k++; }
            return { t: samples[i].t, v: s.v - a / k };
        });
        const sd = Math.sqrt(det.reduce((s, x) => s + x.v * x.v, 0) / det.length);
        if (sd < 0.05) return null;
        let peaks = [], last = -1e9;
        for (let i = 2; i < det.length - 2; i++) {
            const v = det[i].v;
            if (v > sd * 0.5 && v >= det[i - 1].v && v >= det[i + 1].v && v > det[i - 2].v && v > det[i + 2].v && det[i].t - last > 333) { peaks.push(det[i].t); last = det[i].t; }
        }
        if (peaks.length < 4) return null;
        const iv = []; for (let i = 1; i < peaks.length; i++) iv.push(peaks[i] - peaks[i - 1]);
        iv.sort((a, b) => a - b);
        const bpm = 60000 / iv[Math.floor(iv.length / 2)];
        return bpm >= 40 && bpm <= 180 ? Math.round(bpm) : null;
    }

    stopSensor() {
        if (this.sensor.timer) clearInterval(this.sensor.timer);
        if (this.sensor.stream) this.sensor.stream.getTracks().forEach(t => t.stop());
        this.sensor = { stream: null, level: 0, ppg: [], bpm: null, quality: '' };
    }

    /** One update from whichever source is active. */
    tick() {
        if (this.source === 'sim') this.updateBiometricData();
        else if (this.source === 'manual') this.applyLevels(this.manual.hr, this.manual.stress, this.manual.focus);
        else if (this.source === 'mic') { const l = this.sensor.level; this.applyLevels(60 + l * 70, l * 100, 30 + l * 60); }
        else if (this.source === 'camera') {
            const hr = this.sensor.bpm || this.currentData.heartRate;
            this.applyLevels(hr, Math.max(0, Math.min(100, (hr - 60) * 2)), this.manual.focus);
        }
        this.updateUI();
        this.recordDataPoint();
        const q = document.getElementById('sensorStatus');
        if (q) q.textContent = this.source === 'mic' ? `Mic level ${(this.sensor.level * 100).toFixed(0)}% → breathe or hum to drive the music`
            : this.source === 'camera' ? `${this.sensor.quality}${this.sensor.bpm ? ' · ' + this.sensor.bpm + ' BPM' : ''}`
            : this.source === 'manual' ? 'Manual: drag the sliders' : 'Simulated signal (random walk)';
    }

    startMonitoring() {
        if (this.isMonitoring) return;
        
        this.isMonitoring = true;
        this.sessionStartTime = Date.now();
        
        // Simulate real-time biometric data updates
        let n = 0;
        this.monitoringInterval = setInterval(() => {
            n++;
            // simulated data drifts every 2 s; live sources update 4x a second
            if (this.source !== 'sim' || n % 8 === 0) this.tick();
        }, 250);
        this.tick();
        
        console.log('Biometric monitoring started');
    }

    stopMonitoring() {
        if (!this.isMonitoring) return;
        
        this.isMonitoring = false;
        if (this.monitoringInterval) {
            clearInterval(this.monitoringInterval);
            this.monitoringInterval = null;
        }
        
        console.log('Biometric monitoring stopped');
    }

    updateBiometricData() {
        // Simulate realistic biometric variations
        
        // Heart rate variation (60-100 BPM)
        this.currentData.heartRate += (Math.random() - 0.5) * 4;
        this.currentData.heartRate = Math.max(60, Math.min(100, this.currentData.heartRate));
        
        // EEG wave variations
        this.currentData.alphaWaves += (Math.random() - 0.5) * 1;
        this.currentData.alphaWaves = Math.max(6, Math.min(12, this.currentData.alphaWaves));
        
        this.currentData.betaWaves += (Math.random() - 0.5) * 2;
        this.currentData.betaWaves = Math.max(12, Math.min(30, this.currentData.betaWaves));
        
        this.currentData.thetaWaves += (Math.random() - 0.5) * 0.5;
        this.currentData.thetaWaves = Math.max(4, Math.min(8, this.currentData.thetaWaves));
        
        this.currentData.deltaWaves += (Math.random() - 0.5) * 0.3;
        this.currentData.deltaWaves = Math.max(0.5, Math.min(4, this.currentData.deltaWaves));
        
        // Calculate derived metrics
        this.calculateStressLevel();
        this.calculateFocusLevel();
        this.calculateEmotionalState();
        this.updateTherapyProgress();
    }

    calculateStressLevel() {
        // Stress correlates with high beta waves and heart rate
        const stressScore = (this.currentData.betaWaves / 30) + 
                           ((this.currentData.heartRate - 60) / 40);
        
        if (stressScore < 0.4) {
            this.currentData.stressLevel = 'Low';
        } else if (stressScore < 0.7) {
            this.currentData.stressLevel = 'Medium';
        } else {
            this.currentData.stressLevel = 'High';
        }
    }

    calculateFocusLevel() {
        // Focus correlates with beta waves and low theta
        const focusScore = (this.currentData.betaWaves / 30) - 
                          (this.currentData.thetaWaves / 8);
        
        if (focusScore > 0.3) {
            this.currentData.focusLevel = 'High';
        } else if (focusScore > 0) {
            this.currentData.focusLevel = 'Medium';
        } else {
            this.currentData.focusLevel = 'Low';
        }
    }

    calculateEmotionalState() {
        // Emotional state based on alpha/beta ratio and heart rate variability
        const alphaRatio = this.currentData.alphaWaves / 
                          (this.currentData.alphaWaves + this.currentData.betaWaves);
        
        const hrv = Math.abs(this.currentData.heartRate - 72) / 28; // Normalized HRV
        
        this.currentData.arousal = Math.min(1, hrv + (this.currentData.betaWaves / 30));
        this.currentData.valence = alphaRatio;
        
        // Determine emotional state
        if (this.currentData.valence > 0.6 && this.currentData.arousal < 0.4) {
            this.currentData.emotionalState = 'Calm';
        } else if (this.currentData.valence > 0.6 && this.currentData.arousal > 0.6) {
            this.currentData.emotionalState = 'Energized';
        } else if (this.currentData.valence < 0.4 && this.currentData.arousal > 0.6) {
            this.currentData.emotionalState = 'Stressed';
        } else if (this.currentData.valence < 0.4 && this.currentData.arousal < 0.4) {
            this.currentData.emotionalState = 'Relaxed';
        } else {
            this.currentData.emotionalState = 'Focused';
        }
    }

    updateTherapyProgress() {
        if (!this.sessionStartTime) return;
        
        const sessionDuration = (Date.now() - this.sessionStartTime) / 60000; // minutes
        
        // Calculate stress reduction over time
        const initialStress = 0.7; // Assume starting stress level
        const currentStress = this.getStressScore();
        this.stressReductionProgress = Math.max(0, 
            Math.min(100, ((initialStress - currentStress) / initialStress) * 100));
        
        // Calculate relaxation score based on alpha waves
        this.relaxationScore = Math.min(100, 
            (this.currentData.alphaWaves / 12) * 100);
    }

    getStressScore() {
        const stressLevels = { 'Low': 0.2, 'Medium': 0.5, 'High': 0.8 };
        return stressLevels[this.currentData.stressLevel] || 0.5;
    }

    updateUI() {
        // Update biometric displays
        document.getElementById('heartRate').textContent = 
            Math.round(this.currentData.heartRate);
        document.getElementById('stressLevel').textContent = 
            this.currentData.stressLevel;
        document.getElementById('focusLevel').textContent = 
            this.currentData.focusLevel;
        document.getElementById('alphaWaves').textContent = 
            this.currentData.alphaWaves.toFixed(1);
        
        // Update therapy progress
        if (this.sessionStartTime) {
            const sessionMinutes = Math.floor((Date.now() - this.sessionStartTime) / 60000);
            document.getElementById('sessionTime').textContent = sessionMinutes;
            document.getElementById('stressReduction').textContent = 
                Math.round(this.stressReductionProgress);
            document.getElementById('relaxationScore').textContent = 
                Math.round(this.relaxationScore);
        }
    }

    recordDataPoint() {
        const dataPoint = {
            timestamp: Date.now(),
            ...this.currentData
        };
        
        this.history.push(dataPoint);
        
        // Keep only last 100 data points
        if (this.history.length > 100) {
            this.history.shift();
        }
    }

    generateBiometricMusic() {
        if (!window.audioEngine || !window.audioEngine.ensure()) return;
        
        const biometricData = {
            eeg: {
                alpha: this.currentData.alphaWaves,
                beta: this.currentData.betaWaves,
                theta: this.currentData.thetaWaves,
                delta: this.currentData.deltaWaves
            },
            pulse: this.currentData.heartRate,
            emotion: this.currentData.emotionalState,
            arousal: this.currentData.arousal,
            valence: this.currentData.valence
        };
        
        // Generate therapeutic music
        window.audioEngine.generateBiometricSound(biometricData);
        
        console.log('Generated biometric music:', biometricData);
    }

    generateMIDIFromBiometrics() {
        const biometricData = {
            eeg: {
                alpha: this.currentData.alphaWaves,
                beta: this.currentData.betaWaves,
                theta: this.currentData.thetaWaves,
                delta: this.currentData.deltaWaves
            },
            pulse: this.currentData.heartRate,
            emotion: this.currentData.emotionalState
        };
        
        if (window.midiGenerator) {
            window.midiGenerator.generateFromBiometrics(biometricData, 30);
            console.log('Generated MIDI from biometrics:', biometricData);
        }
    }

    getTherapyRecommendation() {
        const recommendations = {
            'Stressed': 'Try deep breathing exercises with low-frequency tones (60-80 Hz)',
            'Calm': 'Continue with current therapy. Consider alpha wave entrainment (8-12 Hz)',
            'Energized': 'Channel energy with rhythmic patterns. Beta wave music (15-30 Hz)',
            'Relaxed': 'Maintain state with theta wave therapy (4-8 Hz)',
            'Focused': 'Enhance concentration with binaural beats at 40 Hz'
        };
        
        return recommendations[this.currentData.emotionalState] || 
               'Continue monitoring for personalized recommendations';
    }

    exportData() {
        const exportData = {
            session: {
                startTime: this.sessionStartTime,
                duration: this.sessionStartTime ? 
                         (Date.now() - this.sessionStartTime) / 60000 : 0,
                stressReduction: this.stressReductionProgress,
                relaxationScore: this.relaxationScore
            },
            currentState: this.currentData,
            history: this.history,
            recommendation: this.getTherapyRecommendation()
        };
        
        const blob = new Blob([JSON.stringify(exportData, null, 2)], 
                             { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `biometric_session_${Date.now()}.json`;
        a.click();
        URL.revokeObjectURL(url);
    }

    // Simulate different therapy modes
    setTherapyMode(mode) {
        switch (mode) {
            case 'relaxation':
                this.simulateRelaxationMode();
                break;
            case 'focus':
                this.simulateFocusMode();
                break;
            case 'energy':
                this.simulateEnergyMode();
                break;
            case 'stress_relief':
                this.simulateStressReliefMode();
                break;
        }
    }

    simulateRelaxationMode() {
        // Gradually increase alpha waves, decrease beta
        const interval = setInterval(() => {
            this.currentData.alphaWaves = Math.min(12, this.currentData.alphaWaves + 0.2);
            this.currentData.betaWaves = Math.max(12, this.currentData.betaWaves - 0.3);
            this.currentData.heartRate = Math.max(60, this.currentData.heartRate - 0.5);
            this.updateUI();
        }, 1000);
        
        setTimeout(() => clearInterval(interval), 10000); // 10 seconds
    }

    simulateFocusMode() {
        // Increase beta waves, maintain moderate alpha
        const interval = setInterval(() => {
            this.currentData.betaWaves = Math.min(25, this.currentData.betaWaves + 0.3);
            this.currentData.alphaWaves = Math.max(8, Math.min(10, this.currentData.alphaWaves));
            this.updateUI();
        }, 1000);
        
        setTimeout(() => clearInterval(interval), 10000);
    }

    simulateEnergyMode() {
        // Increase heart rate and beta waves
        const interval = setInterval(() => {
            this.currentData.heartRate = Math.min(90, this.currentData.heartRate + 1);
            this.currentData.betaWaves = Math.min(30, this.currentData.betaWaves + 0.5);
            this.updateUI();
        }, 1000);
        
        setTimeout(() => clearInterval(interval), 10000);
    }

    simulateStressReliefMode() {
        // Decrease heart rate and beta waves, increase alpha
        const interval = setInterval(() => {
            this.currentData.heartRate = Math.max(65, this.currentData.heartRate - 0.8);
            this.currentData.betaWaves = Math.max(15, this.currentData.betaWaves - 0.4);
            this.currentData.alphaWaves = Math.min(11, this.currentData.alphaWaves + 0.3);
            this.updateUI();
        }, 1000);
        
        setTimeout(() => clearInterval(interval), 15000); // 15 seconds
    }
}

// Global biometric processor instance
window.biometricProcessor = new BiometricProcessor();

