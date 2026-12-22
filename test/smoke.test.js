// Headless smoke test: loads index.html with all modules in jsdom, waits for the
// biometric simulator to tick, then generates a MIDI file and checks it is valid.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');

test('app loads, biometrics update, and a valid MIDI file is generated', async () => {
  const dir = path.join(__dirname, '..');
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => errors.push(e.message));
  const dom = new JSDOM(fs.readFileSync(path.join(dir, 'index.html'), 'utf8'), {
    runScripts: 'dangerously',
    resources: 'usable',
    url: 'file://' + path.join(dir, 'index.html'),
    pretendToBeVisual: true,
    virtualConsole: vc,
    beforeParse(w) {
      // jsdom has no canvas; stub the 2D context used by the visualizer
      w.HTMLCanvasElement.prototype.getContext = () =>
        new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
      w.alert = (m) => errors.push('alert: ' + m);
    },
  });
  await new Promise((r) => setTimeout(r, 4200));
  const w = dom.window;
  assert.notStrictEqual(w.document.getElementById('heartRate').textContent, '--', 'biometrics never updated');

  w.biometricProcessor.generateMIDIFromBiometrics();
  const midi = w.midiGenerator.currentMIDI;
  assert.ok(midi && midi.length > 100, 'no MIDI generated');
  assert.strictEqual(String.fromCharCode(...midi.slice(0, 4)), 'MThd');
  assert.strictEqual(String.fromCharCode(...midi.slice(14, 18)), 'MTrk');
  assert.strictEqual(w.document.getElementById('midiGenerated').textContent, '1');
  assert.deepStrictEqual(errors, []);
  w.close();
});
