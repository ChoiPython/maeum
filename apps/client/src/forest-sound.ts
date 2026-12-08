import { settings } from '../../../shared/runtime.js';

type SoundZone = 'forest' | 'lake';
const tracks: Record<SoundZone, string> = { forest: 'woodland.mp3', lake: 'lakeshore.mp3' };

// A brief surface slap, a low air cavity, then two smaller bubbles breaking the surface.
function leafImpact(context: AudioContext) {
  const rate = 24000;
  const buffer = context.createBuffer(1, Math.ceil(rate * .48), rate);
  const samples = buffer.getChannelData(0);
  const bubbles = [[.061, 455, .19], [.121, 740, .071]] as const;
  let lastNoise = 0;
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate;
    const noise = Math.random() * 2 - 1;
    const spray = .13 * (noise - lastNoise) * Math.exp(-75 * t);
    lastNoise = noise;
    const cavity = .65 * Math.sin(2 * Math.PI * (142 * t + 3.5 * (1 - Math.exp(-34 * t)))) * Math.exp(-21 * t);
    samples[i] = (cavity + spray) * (1 - Math.exp(-1200 * t));
    for (const [at, pitch, strength] of bubbles) {
      const age = t - at;
      if (age < 0) continue;
      const phase = 2 * Math.PI * pitch * (age + 2.1 * age * age);
      samples[i] += strength * Math.sin(phase) * (1 - Math.exp(-580 * age)) * Math.exp(-49 * age);
    }
  }
  return buffer;
}

// Keep the two places recognisable even if the compressed recording fails to decode.
function fallbackTrack(context: AudioContext, zone: SoundZone) {
  const rate = 16000;
  const buffer = context.createBuffer(1, rate * 6, rate);
  const samples = buffer.getChannelData(0);
  const forest = zone === 'forest';
  const starts = forest ? [.18, .41, .62, 2.87, 3.21, 4.91] : [.14, .39, .96, 1.62, 2.06, 2.89, 3.83, 4.78, 5.25];
  for (const [index, start] of starts.entries()) {
    const pitch = forest ? 1830 + (index % 3) * 170 : 410 + (index % 4) * 160;
    const length = Math.round(rate * (forest ? .18 : .09));
    let phase = 0;
    for (let i = 0; i < length; i++) {
      const u = i / length;
      phase += 2 * Math.PI / rate * (pitch + (forest ? 320 * Math.sin(Math.PI * u) : 160 * u));
      const envelope = forest ? Math.sin(Math.PI * u) ** 2 : (1 - Math.exp(-40 * u)) * Math.exp(-5 * u);
      samples[Math.round(start * rate) + i] += Math.sin(phase) * envelope * (forest ? .20 : .12);
    }
  }
  return buffer;
}

export class GardenSound {
  private context: AudioContext | null = null;
  private output: GainNode | null = null;
  private zone: SoundZone | null = null;
  private buffers = new Map<SoundZone, Promise<AudioBuffer>>();
  private loop: { zone: SoundZone; source: AudioBufferSourceNode; fade: GainNode } | null = null;
  private splash: AudioBuffer | null = null;
  private impact: AudioBufferSourceNode | null = null;
  private selected = false;
  private level = settings.audio.defaultVolume;
  private disposed = false;
  private sleepTimer = 0;
  private request = 0;

  get enabled() { return this.selected; }
  get volume() { return this.level; }

  constructor() {
    document.addEventListener('visibilitychange', this.updatePlayback);
  }

  private get audible() {
    return this.selected && this.zone !== null && !document.hidden && this.level > 0 && !this.disposed;
  }

  // Unlock the audio context synchronously with the user's button press.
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
        this.splash = leafImpact(this.context);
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

  setZone(zone: SoundZone | null) {
    if (zone === this.zone) return;
    this.zone = zone;
    this.updatePlayback();
  }

  setVolume(value: number) {
    if (!Number.isFinite(value)) return;
    this.level = Math.max(0, Math.min(1, value));
    this.updatePlayback();
  }

  playLakePlop() {
    const context = this.context;
    if (!context || !this.output || !this.splash || !this.audible || this.zone !== 'lake') return;
    const hit = context.createBufferSource();
    hit.buffer = this.splash;
    hit.connect(this.output);
    hit.onended = () => {
      hit.disconnect();
      if (hit === this.impact) this.impact = null;
    };
    this.impact?.stop();
    this.impact = hit;
    hit.start();
  }

  private loadTrack(context: AudioContext, zone: SoundZone) {
    let pending = this.buffers.get(zone);
    if (!pending) {
      const url = import.meta.env.BASE_URL + 'assets/audio/' + tracks[zone];
      pending = fetch(url).then(async response => {
        if (!response.ok) throw new Error('Audio ' + response.status);
        return context.decodeAudioData(await response.arrayBuffer());
      }).catch(() => {
        if (context === this.context) this.buffers.delete(zone);
        return fallbackTrack(context, zone);
      });
      this.buffers.set(zone, pending);
    }
    return pending;
  }

  private async playTrack(context: AudioContext, zone: SoundZone) {
    const buffer = await this.loadTrack(context, zone);
    if (context !== this.context || !this.audible || this.zone !== zone || this.loop || !this.output) return;
    const source = context.createBufferSource();
    const fade = context.createGain();
    source.buffer = buffer;
    source.loop = true;
    fade.gain.value = 0;
    fade.gain.setTargetAtTime(1, context.currentTime, .10);
    source.connect(fade).connect(this.output);
    source.onended = () => { source.disconnect(); fade.disconnect(); };
    this.loop = { zone, source, fade };
    source.start();
  }

  private stopTrack() {
    if (!this.loop || !this.context) return;
    const { source, fade } = this.loop;
    const now = this.context.currentTime;
    fade.gain.setTargetAtTime(0, now, .045);
    source.stop(now + .3);
    this.loop = null;
  }

  private updatePlayback = () => {
    window.clearTimeout(this.sleepTimer);
    const context = this.context;
    if (!context || !this.output || this.disposed) return;
    if (this.loop && (this.loop.zone !== this.zone || !this.audible)) this.stopTrack();
    if (this.impact && (this.zone !== 'lake' || !this.audible)) this.impact.stop();
    this.output.gain.setTargetAtTime(this.audible ? this.level : 0, context.currentTime, .045);
    if (this.zone && this.audible) {
      // Resume even when a previous suspend has been requested but not yet resolved.
      void context.resume().catch(() => {});
      if (!this.loop) void this.playTrack(context, this.zone);
    } else {
      this.sleepTimer = window.setTimeout(() => {
        if (context === this.context && !this.audible) void context.suspend().catch(() => {});
      }, 350);
    }
  };

  reset() {
    ++this.request;
    this.zone = null; this.selected = false; this.level = settings.audio.defaultVolume;
    this.updatePlayback();
  }

  private release() {
    window.clearTimeout(this.sleepTimer);
    if (this.context && this.context.state !== 'closed') void this.context.close().catch(() => {});
    this.buffers.clear();
    this.loop = null; this.impact = null; this.splash = null;
    this.context = null; this.output = null;
  }

  dispose() {
    ++this.request;
    this.disposed = true; this.selected = false;
    document.removeEventListener('visibilitychange', this.updatePlayback);
    this.release();
  }
}
