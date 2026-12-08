import { settings } from '../../../shared/runtime.js';

// A short stereo bed of filtered air. Independent channels avoid a hard centre image.
function makeWind(context: AudioContext, output: GainNode) {
  const rate = 22050;
  const buffer = context.createBuffer(2, rate * 6, rate);
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const data = buffer.getChannelData(channel);
    let low = 0;
    const crossfade = 512;
    for (let i = 0; i < data.length + crossfade; i++) {
      const white = Math.random() * 2 - 1;
      low = .94 * low + .06 * white;
      const sample = .92 * low + .08 * white;
      if (i < data.length) {
        data[i] = sample;
      } else {
        // Fold the tail across the loop boundary without a silent notch.
        const index = i - data.length;
        const blend = Math.PI / 2 * index / (crossfade - 1);
        data[index] = Math.sin(blend) * data[index] + Math.cos(blend) * sample;
      }
    }
  }
  const air = context.createBufferSource();
  air.buffer = buffer;
  air.loop = true;
  const rumbleCut = context.createBiquadFilter();
  rumbleCut.type = 'highpass';
  rumbleCut.frequency.value = 130;
  const canopy = context.createBiquadFilter();
  canopy.type = 'lowpass';
  canopy.frequency.value = 1250;
  canopy.Q.value = .45;
  const gust = context.createOscillator();
  gust.frequency.value = .081;
  const sweep = context.createGain();
  sweep.gain.value = 550;
  gust.connect(sweep).connect(canopy.frequency);
  air.connect(rumbleCut).connect(canopy).connect(output);
  air.start(); gust.start();
}

// Distant calls with soft attacks. The long loop leaves room between phrases.
function makeBirds(context: AudioContext, output: GainNode) {
  const rate = 16000;
  const buffer = context.createBuffer(2, rate * 23, rate);
  const left = buffer.getChannelData(0), right = buffer.getChannelData(1);
  const calls = [
    { at: 2.5, pitch: 1840, pan: -.45 },
    { at: 2.82, pitch: 2130, pan: -.45 },
    { at: 12.4, pitch: 1490, pan: .55 },
    { at: 17.8, pitch: 1720, pan: .32 },
  ];
  for (const { at, pitch, pan } of calls) {
    let phase = 0;
    const length = Math.floor(.24 * rate);
    for (let i = 0; i < length; i++) {
      const t = i / length;
      phase += (pitch + 250 * Math.sin(Math.PI * t) - 140 * t) * 2 * Math.PI / rate;
      const value = .046 * Math.sin(phase) * Math.sin(Math.PI * t) ** 2;
      const index = Math.floor(at * rate) + i;
      left[index] += value * (1 - pan);
      right[index] += value * (1 + pan);
    }
  }
  const source = context.createBufferSource();
  source.buffer = buffer; source.loop = true;
  source.connect(output); source.start();
}

function makeHarmony(context: AudioContext, output: GainNode) {
  for (const frequency of [196, 293.665]) {
    const note = context.createOscillator();
    note.frequency.value = frequency;
    const level = context.createGain();
    level.gain.value = .027;
    const swell = context.createOscillator();
    swell.frequency.value = frequency === 196 ? .076 : .052;
    const depth = context.createGain();
    depth.gain.value = .012;
    swell.connect(depth).connect(level.gain);
    note.connect(level).connect(output);
    note.start(); swell.start();
  }
}

export class ForestSound {
  private context: AudioContext | null = null;
  private output: GainNode | null = null;
  private selected = false;
  private level = settings.audio.defaultVolume;
  private active = false;
  private disposed = false;
  private sleepTimer = 0;
  private request = 0;

  get enabled() { return this.selected; }
  get volume() { return this.level; }

  constructor() {
    document.addEventListener('visibilitychange', this.updatePlayback);
  }

  // Call from a user gesture to unlock browser audio on the first opt-in.
  async setEnabled(enabled: boolean): Promise<boolean> {
    if (this.disposed) return false;
    const request = ++this.request;
    this.selected = enabled;
    if (!enabled) {
      this.updatePlayback();
      return false;
    }
    try {
      if (!this.context) {
        this.context = new AudioContext();
        this.output = this.context.createGain();
        this.output.gain.value = 0;
        this.output.connect(this.context.destination);
        makeWind(this.context, this.output);
        makeBirds(this.context, this.output);
        makeHarmony(this.context, this.output);
      }
      await this.context.resume();
    } catch {
      if (request === this.request) {
        this.selected = false;
        this.release();
      }
    }
    if (request === this.request) this.updatePlayback();
    return this.selected;
  }

  setActive(active: boolean) {
    if (active === this.active) return;
    this.active = active;
    this.updatePlayback();
  }

  setVolume(value: number) {
    if (!Number.isFinite(value)) return;
    this.level = Math.max(0, Math.min(1, value));
    this.updatePlayback();
  }

  private updatePlayback = () => {
    window.clearTimeout(this.sleepTimer);
    const context = this.context;
    if (!context || !this.output || this.disposed) return;
    const playing = this.selected && this.active && !document.hidden && this.level > 0;
    const gain = this.output.gain;
    gain.cancelScheduledValues(context.currentTime);
    gain.setTargetAtTime(playing ? this.level * .8 : 0, context.currentTime, playing ? .28 : .09);
    if (playing) {
      // An earlier suspend may still be pending, even when state reads running.
      void context.resume().catch(() => {});
    } else {
      this.sleepTimer = window.setTimeout(() => {
        if (context === this.context) void context.suspend().catch(() => {});
      }, 600);
    }
  };

  reset() {
    ++this.request;
    this.active = false; this.selected = false; this.level = settings.audio.defaultVolume;
    this.updatePlayback();
  }

  private release() {
    window.clearTimeout(this.sleepTimer);
    if (this.context && this.context.state !== 'closed') void this.context.close().catch(() => {});
    this.context = null; this.output = null;
  }

  dispose() {
    ++this.request;
    this.disposed = true; this.selected = false;
    document.removeEventListener('visibilitychange', this.updatePlayback);
    this.release();
  }
}
