/**
 * MIDI Generator for BrainWave Music Therapy
 * Creates actual downloadable MIDI files from biometric data
 * © 2024 Jonathan Wiese @soniscapeMedia
 */

class MIDIGenerator {
    constructor() {
        this.currentMIDI = null;
        this.tracks = [];
        this.ticksPerQuarter = 480;
        this.tempo = 120; // BPM
    }

    // Convert number to variable length quantity (MIDI format)
    toVLQ(value) {
        let buffer = [];
        buffer.push(value & 0x7F);
        value >>= 7;
        while (value > 0) {
            buffer.push((value & 0x7F) | 0x80);
            value >>= 7;
        }
        return buffer.reverse();
    }

    // Create MIDI header chunk
    createHeader(format, tracks, division) {
        const header = [
            0x4D, 0x54, 0x68, 0x64, // "MThd"
            0x00, 0x00, 0x00, 0x06, // Header length (6 bytes)
            0x00, format,           // Format type
            (tracks >> 8) & 0xFF, tracks & 0xFF, // Number of tracks
            (division >> 8) & 0xFF, division & 0xFF // Time division
        ];
        return new Uint8Array(header);
    }

    // Create MIDI track chunk
    createTrack(events) {
        let trackData = [];
        let currentTime = 0;

        // Melody, rhythm and harmony are generated separately, so merge them
        // into chronological order (stable sort) with integer tick times.
        // Unsorted events would produce negative delta times and a corrupt file.
        const ordered = events
            .map((event, index) => ({ ...event, time: Math.max(0, Math.round(event.time)), index }))
            .sort((a, b) => a.time - b.time || a.index - b.index);

        ordered.forEach(event => {
            // Delta time
            const deltaTime = event.time - currentTime;
            trackData.push(...this.toVLQ(deltaTime));
            currentTime = event.time;

            // Event data
            trackData.push(...event.data);
        });

        // End of track
        trackData.push(0x00, 0xFF, 0x2F, 0x00);

        const trackHeader = [
            0x4D, 0x54, 0x72, 0x6B, // "MTrk"
            (trackData.length >> 24) & 0xFF,
            (trackData.length >> 16) & 0xFF,
            (trackData.length >> 8) & 0xFF,
            trackData.length & 0xFF
        ];

        return new Uint8Array([...trackHeader, ...trackData]);
    }

    // Generate MIDI from biometric data
    generateFromBiometrics(biometricData, duration = 30) {
        const { eeg, pulse, emotion } = biometricData;
        
        // Calculate musical parameters from biometrics
        const tempo = Math.max(60, Math.min(180, pulse || 120));
        const key = this.getKeyFromEmotion(emotion);
        const scale = this.getScaleFromBrainwaves(eeg);
        
        // Create events
        const events = [];
        const beatsPerSecond = tempo / 60;
        const ticksPerSecond = this.ticksPerQuarter * beatsPerSecond;
        
        // Set tempo
        events.push({
            time: 0,
            data: [0xFF, 0x51, 0x03, 
                   (60000000 / tempo >> 16) & 0xFF,
                   (60000000 / tempo >> 8) & 0xFF,
                   (60000000 / tempo) & 0xFF]
        });

        // Generate melody based on EEG
        this.generateMelodyFromEEG(events, eeg, scale, key, duration, ticksPerSecond);
        
        // Generate rhythm based on pulse
        this.generateRhythmFromPulse(events, pulse, duration, ticksPerSecond);
        
        // Generate harmony based on emotion
        this.generateHarmonyFromEmotion(events, emotion, key, duration, ticksPerSecond);

        // Create MIDI file
        const header = this.createHeader(1, 1, this.ticksPerQuarter);
        const track = this.createTrack(events);
        
        const midiData = new Uint8Array(header.length + track.length);
        midiData.set(header, 0);
        midiData.set(track, header.length);
        
        this.currentMIDI = midiData;
        this.lastNotes = this.notesFromEvents(events, ticksPerSecond);
        
        // Update UI
        const midiCount = parseInt(document.getElementById('midiGenerated').textContent) + 1;
        document.getElementById('midiGenerated').textContent = midiCount;
        document.getElementById('midiStatus').textContent = `MIDI Generated: ${midiData.length} bytes`;
        
        return midiData;
    }

    getKeyFromEmotion(emotion) {
        const keys = {
            'Calm': 60,      // C major
            'Focused': 62,   // D major  
            'Energized': 64, // E major
            'Relaxed': 57,   // A major
            'Stressed': 58,  // Bb major
            'Happy': 67,     // G major
            'Sad': 65        // F major
        };
        return keys[emotion] || 60;
    }

    getScaleFromBrainwaves(eeg) {
        const alpha = eeg?.alpha || 10;
        const beta = eeg?.beta || 20;
        const theta = eeg?.theta || 6;
        
        // Determine scale based on dominant brainwave
        if (alpha > beta && alpha > theta) {
            return [0, 2, 4, 5, 7, 9, 11]; // Major scale (relaxed)
        } else if (beta > alpha && beta > theta) {
            return [0, 2, 3, 5, 7, 8, 10]; // Minor scale (focused)
        } else {
            return [0, 2, 4, 7, 9]; // Pentatonic (meditative)
        }
    }

    generateMelodyFromEEG(events, eeg, scale, key, duration, ticksPerSecond) {
        const alpha = eeg?.alpha || 10;
        let beta = eeg?.beta || 20; // drifts per note below, so must be mutable
        
        // Note duration based on alpha waves (slower = longer notes)
        const noteDuration = Math.max(0.25, 2 / alpha) * ticksPerSecond;
        const totalTicks = duration * ticksPerSecond;
        
        let currentTick = ticksPerSecond; // Start after 1 second
        
        while (currentTick < totalTicks) {
            // Choose note from scale based on beta activity
            const scaleIndex = Math.floor((beta / 30) * scale.length) % scale.length;
            const note = key + scale[scaleIndex];
            
            // Note on
            events.push({
                time: Math.floor(currentTick),
                data: [0x90, note, 64] // Channel 1, note on, velocity 64
            });
            
            // Note off
            events.push({
                time: Math.floor(currentTick + noteDuration),
                data: [0x80, note, 0] // Channel 1, note off
            });
            
            currentTick += noteDuration;
            
            // Vary beta slightly for next note
            beta += (Math.random() - 0.5) * 2;
            beta = Math.max(10, Math.min(30, beta));
        }
    }

    generateRhythmFromPulse(events, pulse, duration, ticksPerSecond) {
        const bpm = pulse || 72;
        const beatInterval = ticksPerSecond * (60 / bpm);
        const totalTicks = duration * ticksPerSecond;
        
        let currentTick = 0;
        const kickNote = 36; // C2 - typical kick drum
        const snareNote = 38; // D2 - typical snare
        
        while (currentTick < totalTicks) {
            // Kick on beats 1 and 3
            if (currentTick % (beatInterval * 2) < beatInterval / 4) {
                events.push({
                    time: Math.floor(currentTick),
                    data: [0x99, kickNote, 100] // Channel 10 (drums), kick, velocity 100
                });
                events.push({
                    time: Math.floor(currentTick + beatInterval / 8),
                    data: [0x89, kickNote, 0]
                });
            }
            
            // Snare on beats 2 and 4
            if (currentTick % (beatInterval * 2) >= beatInterval && 
                currentTick % (beatInterval * 2) < beatInterval + beatInterval / 4) {
                events.push({
                    time: Math.floor(currentTick),
                    data: [0x99, snareNote, 80]
                });
                events.push({
                    time: Math.floor(currentTick + beatInterval / 8),
                    data: [0x89, snareNote, 0]
                });
            }
            
            currentTick += beatInterval / 4; // 16th note resolution
        }
    }

    generateHarmonyFromEmotion(events, emotion, key, duration, ticksPerSecond) {
        const chords = this.getChordsForEmotion(emotion, key);
        const chordDuration = 2 * ticksPerSecond; // 2 seconds per chord
        const totalTicks = duration * ticksPerSecond;
        
        let currentTick = 0;
        let chordIndex = 0;
        
        while (currentTick < totalTicks) {
            const chord = chords[chordIndex % chords.length];
            
            // Play chord notes
            chord.forEach((note, index) => {
                events.push({
                    time: Math.floor(currentTick + index * 10), // Slight stagger
                    data: [0x91, note, 50] // Channel 2, note on, velocity 50
                });
                events.push({
                    time: Math.floor(currentTick + chordDuration - index * 10),
                    data: [0x81, note, 0] // Channel 2, note off
                });
            });
            
            currentTick += chordDuration;
            chordIndex++;
        }
    }

    getChordsForEmotion(emotion, key) {
        const chordProgressions = {
            'Calm': [[0, 4, 7], [5, 9, 12], [3, 7, 10], [0, 4, 7]], // I-vi-IV-I
            'Focused': [[0, 3, 7], [5, 8, 12], [2, 5, 9], [0, 3, 7]], // i-v-ii-i
            'Energized': [[0, 4, 7], [2, 5, 9], [5, 9, 12], [0, 4, 7]], // I-ii-vi-I
            'Relaxed': [[0, 4, 7], [7, 11, 14], [5, 9, 12], [0, 4, 7]] // I-V-vi-I
        };
        
        const progression = chordProgressions[emotion] || chordProgressions['Calm'];
        return progression.map(chord => chord.map(note => key + note));
    }

    downloadMIDI(filename = 'biometric_therapy.mid') {
        if (!this.currentMIDI) this.autoGenerate();
        const blob = new Blob([this.currentMIDI], { type: 'audio/midi' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = filename;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        document.getElementById('midiStatus').textContent = `Downloaded: ${filename} (${this.currentMIDI.length} bytes)`;
    }

    // No MIDI yet? Make one from the current biometric reading instead of showing an error.
    autoGenerate() {
        if (window.biometricProcessor) window.biometricProcessor.generateMIDIFromBiometrics();
    }

    /** Pair note-on/off events into playable notes {t (s), note, dur (s), drum, vel}. */
    notesFromEvents(events, ticksPerSecond) {
        const open = {}, notes = [];
        const ordered = events.map((e, i) => ({ ...e, i })).sort((a, b) => a.time - b.time || a.i - b.i);
        for (const e of ordered) {
            const [st, note, vel] = e.data;
            if (st === 0xFF) continue;
            const type = st & 0xF0, ch = st & 0x0F, key = ch + ':' + note;
            if (type === 0x90 && vel > 0) open[key] = { t: e.time / ticksPerSecond, note, vel, drum: ch === 9 };
            else if (type === 0x80 || (type === 0x90 && vel === 0)) {
                const on = open[key];
                if (on) { notes.push({ ...on, dur: Math.max(0.05, e.time / ticksPerSecond - on.t) }); delete open[key]; }
            }
        }
        return notes.sort((a, b) => a.t - b.t);
    }

    /** Play the generated MIDI through the audio engine (the real notes in the file). */
    playMIDI(seconds = 12) {
        if (!this.currentMIDI) this.autoGenerate();
        this.stopPreview();
        const eng = window.audioEngine;
        if (!eng || !eng.ensure()) return;
        const t0 = eng.now + 0.1;
        const notes = (this.lastNotes || []).filter(n => n.t < seconds);
        const DRUM = { 36: 'kick', 38: 'snare', 42: 'hihat' };
        this._previewTimers = [];
        // schedule in 2-second windows so Stop works quickly
        const schedule = (from) => {
            notes.filter(n => n.t >= from && n.t < from + 2).forEach(n => {
                if (n.drum) eng.playDrumSound(DRUM[n.note] || 'hihat', null, t0 + n.t);
                else eng.playNote(n.note, Math.min(n.dur, 3), n.vel < 60 ? 'sine' : 'triangle', t0 + n.t, n.vel < 60 ? 0.08 : 0.2);
            });
            if (from + 2 < seconds) this._previewTimers.push(setTimeout(() => schedule(from + 2), 1500));
            else this._previewTimers.push(setTimeout(() => { const el = document.getElementById('midiStatus'); if (el) el.textContent = 'Preview finished'; }, 2500));
        };
        schedule(0);
        const el = document.getElementById('midiStatus');
        if (el) el.textContent = `Previewing first ${seconds}s (${notes.length} notes from the file)…`;
        this.previewNotes = notes.length;
    }
    stopPreview() { (this._previewTimers || []).forEach(clearTimeout); this._previewTimers = []; }

    // kept for compatibility
    midiToAudio() { this.playMIDI(); }

    midiNoteToFreq(midiNote) {
        return 440 * Math.pow(2, (midiNote - 69) / 12);
    }
}

// Global MIDI generator instance
window.midiGenerator = new MIDIGenerator();

