import { io, type Socket } from 'socket.io-client';
import { settings } from '../../../shared/runtime.js';
import type { AvatarMove, ClientToServerEvents, ConnectionStatus, GardenSnapshot, ServerToClientEvents, SupportRequest, SupportReceived, SupportAck } from '../../../shared/contracts.js';

type Position = Omit<AvatarMove, 'seq'>;
const positionKey = ({ x, z, yaw }: Position) => `${x.toFixed(3)}:${z.toFixed(3)}:${yaw.toFixed(3)}`;
const stationaryRetryMs = 1000;

export class GardenConnection {
  private socket: Socket<ServerToClientEvents, ClientToServerEvents>;
  private joined = false;
  private seq = 0;
  private sentAt = 0;
  private lastPosition = '';
  private confirmedPosition = '';
  private disposed = false;
  constructor(
    onStatus: (status: ConnectionStatus, count: number) => void,
    onSnapshot: (snapshot: GardenSnapshot, selfId: string) => void,
    onResetPosition: () => void,
    onSupport?: (message: SupportReceived) => void,
    serverUrl: string | undefined = import.meta.env.VITE_SOCKET_URL || undefined,
  ) {
    this.socket = io(serverUrl, {
      autoConnect: false, reconnectionDelay: 1000, reconnectionDelayMax: 5000,
    });
    this.socket.on('connect', async () => {
      onStatus('connecting', 0);
      try {
        const result = await this.socket.timeout(3000).emitWithAck('garden:join', {});
        if (this.disposed) return;
        if (!result.ok) {
          onStatus(result.code === 'ROOM_FULL' ? 'full' : 'offline', 0);
          return;
        }
        this.joined = true;
        this.seq = 0;
        this.sentAt = 0;
        this.lastPosition = '';
        this.confirmedPosition = '';
        onResetPosition();
        onSnapshot(result.snapshot, result.playerId);
        onStatus('online', result.snapshot.players.length);
      } catch { if (!this.disposed) onStatus('offline', 0); }
    });
    this.socket.on('support:receive', (message) => {
      if (this.joined && !this.disposed) onSupport?.(message);
    });
    this.socket.on('garden:snapshot', (snapshot) => {
      if (!this.joined || !this.socket.id) return;
      const self = snapshot.players.find(player => player.id === this.socket.id);
      if (self) this.confirmedPosition = positionKey(self);
      onSnapshot(snapshot, this.socket.id);
      onStatus('online', snapshot.players.length);
    });
    this.socket.on('disconnect', () => {
      this.joined = false;
      onStatus('offline', 0);
      onSnapshot({ players: [], serverTimeMs: Date.now() }, '');
    });
    this.socket.on('connect_error', () => onStatus('offline', 0));
    onStatus('connecting', 0);
    this.socket.connect();
  }
  move(position: Position) {
    if (!this.joined || !this.socket.connected) return;
    const now = performance.now();
    const key = positionKey(position);
    const stationary = key === this.lastPosition;
    if (stationary && key === this.confirmedPosition) return;
    if (now - this.sentAt < (stationary ? stationaryRetryMs : settings.network.movementSendIntervalMs)) return;
    if (!this.socket.io.engine.transport.writable) return;
    this.sentAt = now;
    this.lastPosition = key;
    // While walking the next frame supersedes a dropped move. At rest the server must catch up.
    const channel = stationary ? this.socket : this.socket.volatile;
    channel.emit('avatar:move', { ...position, seq: this.seq++ });
  }
  async sendSupport(request: SupportRequest): Promise<SupportAck> {
    if (!this.joined || !this.socket.connected || this.disposed) return { ok: false, code: 'NOT_JOINED' };
    return this.socket.timeout(settings.network.supportAckTimeoutMs).emitWithAck('support:send', request);
  }
  dispose() {
    this.disposed = true;
    this.joined = false;
    this.socket.removeAllListeners();
    this.socket.disconnect();
  }
}
