import { settings } from '../../../shared/runtime.js';

/** Active time for one launch. A hidden tab contributes no time to the drift. */
export class LakeActivity {
  private sampledAt: number | null = null;
  private elapsedMs = 0;
  phase: 'ready' | 'drifting' | 'arrived' = 'ready';

  get progress() { return this.elapsedMs / settings.activities.leafAnimationDurationMs; }

  start(now: number) {
    if (this.phase !== 'ready') return false;
    this.phase = 'drifting';
    this.sampledAt = now;
    return true;
  }

  advance(now: number) {
    if (this.phase !== 'drifting' || this.sampledAt === null) return;
    this.elapsedMs = Math.min(settings.activities.leafAnimationDurationMs, this.elapsedMs + Math.max(0, now - this.sampledAt));
    this.sampledAt = now;
    if (this.progress === 1) { this.phase = 'arrived'; this.sampledAt = null; }
  }

  pause(now: number) { this.advance(now); this.sampledAt = null; }
  resume(now: number) { if (this.phase === 'drifting' && this.sampledAt === null) this.sampledAt = now; }

  reset() {
    this.phase = 'ready'; this.sampledAt = null; this.elapsedMs = 0;
  }
}
