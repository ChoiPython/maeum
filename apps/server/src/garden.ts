import { content, settings, zoneAt, isWalkable } from '../../../shared/runtime.js';
import type { AvatarMove, ErrorCode, GardenSnapshot, JoinAck, SharedPlayer, SupportAck } from '../../../shared/contracts.js';

interface SupportDelivery {
  ack: SupportAck;
  recipients: string[];
}

const supportIds = new Set(content.supportMessages.map(message => message.id));

interface Entry {
  lastSupportAt: number;
  requests: Map<string, { messageId: string; ack: SupportAck; at: number }>;
  player: SharedPlayer;
  lastMoveAt: number;
  seq: number;
  windowAt: number;
  events: number;
}
const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

export class GardenRoom {
  private readonly entries = new Map<string, Entry>();
  constructor(private readonly maxPlayers = settings.network.maxPlayers) {}

  snapshot(now = Date.now()): GardenSnapshot {
    return { players: [...this.entries.values()].map(({ player }) => ({ ...player })), serverTimeMs: now };
  }

  join(id: string, payload: unknown, now = Date.now()): JoinAck {
    if (!isRecord(payload) || Object.keys(payload).length !== 0) return { ok: false, code: 'INVALID_PAYLOAD' };
    if (this.entries.has(id)) return { ok: true, playerId: id, snapshot: this.snapshot(now) };
    if (this.entries.size >= this.maxPlayers) return { ok: false, code: 'ROOM_FULL' };
    const { x, z, yaw } = settings.world.spawn;
    this.entries.set(id, {
      player: { id, x, z, yaw, zone: zoneAt(x, z) },
      lastSupportAt: -Infinity, requests: new Map(), lastMoveAt: now, seq: -1, windowAt: now, events: 0,
    });
    return { ok: true, playerId: id, snapshot: this.snapshot(now) };
  }

  move(id: string, payload: unknown, now = Date.now()): ErrorCode | null {
    const entry = this.entries.get(id);
    if (!entry) return 'NOT_JOINED';
    if (!isRecord(payload) || Object.keys(payload).sort().join(',') !== 'seq,x,yaw,z') return 'INVALID_PAYLOAD';
    const { x, z, yaw, seq } = payload as unknown as AvatarMove;
    if (![x, z, yaw, seq].every((value) => typeof value === 'number' && Number.isFinite(value))
      || !Number.isSafeInteger(seq) || seq < 0 || seq <= entry.seq
      || Math.abs(yaw) > Math.PI || !isWalkable(x, z)) return 'INVALID_PAYLOAD';
    if (now - entry.windowAt >= 1000) { entry.windowAt = now; entry.events = 0; }
    entry.events += 1;
    if (entry.events > settings.network.maxMovementEventsPerSecond) return 'RATE_LIMITED';
    const elapsed = Math.max(0, (now - entry.lastMoveAt) / 1000);
    const limit = elapsed * settings.world.runSpeedMps + settings.world.movementToleranceM;
    if (Math.hypot(x - entry.player.x, z - entry.player.z) > limit) return 'INVALID_PAYLOAD';
    entry.player = { id, x, z, yaw, zone: zoneAt(x, z) };
    entry.seq = seq;
    entry.lastMoveAt = now;
    return null;
  }

  support(id: string, payload: unknown, now = Date.now()): SupportDelivery {
    const reject = (code: ErrorCode): SupportDelivery => ({ ack: { ok: false, code }, recipients: [] });
    const entry = this.entries.get(id);
    if (!entry) return reject('NOT_JOINED');
    if (!isRecord(payload) || Object.keys(payload).sort().join(',') !== 'messageId,requestId') return reject('INVALID_PAYLOAD');
    const { messageId, requestId } = payload;
    if (typeof messageId !== 'string' || !supportIds.has(messageId)
      || typeof requestId !== 'string' || !requestId.length || requestId.length > settings.network.requestIdMaxLength
      || /[^a-zA-Z0-9-]/.test(requestId)) return reject('INVALID_PAYLOAD');

    for (const [key, result] of entry.requests) {
      if (now - result.at >= settings.network.requestCacheTtlMs) entry.requests.delete(key);
    }
    const previous = entry.requests.get(requestId);
    if (previous) return previous.messageId === messageId ? { ack: previous.ack, recipients: [] } : reject('INVALID_PAYLOAD');
    if (entry.player.zone !== 'plaza') return reject('OUTSIDE_PLAZA');

    const recipients = [...this.entries.values()].filter(other => other !== entry && other.player.zone === 'plaza')
      .map(other => other.player.id);
    const wait = settings.network.supportCooldownMs - (now - entry.lastSupportAt);
    let ack: SupportAck;
    if (wait > 0) ack = { ok: false, code: 'RATE_LIMITED', retryAfterMs: wait };
    else if (!recipients.length) ack = { ok: false, code: 'NO_RECIPIENT' };
    else {
      entry.lastSupportAt = now;
      ack = { ok: true, requestId, recipientCount: recipients.length };
    }
    if (entry.requests.size >= settings.network.requestCacheMaxEntriesPerPlayer) {
      // Preserve accepted deliveries during bursts of unsuccessful requests.
      const oldestFailure = [...entry.requests].find(([, result]) => !result.ack.ok);
      const oldest = oldestFailure?.[0] ?? entry.requests.keys().next().value;
      if (oldest !== undefined) entry.requests.delete(oldest);
    }
    entry.requests.set(requestId, { messageId, at: now, ack });
    return { ack, recipients: ack.ok ? recipients : [] };
  }

  leave(id: string) { this.entries.delete(id); }
}
