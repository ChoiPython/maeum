import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer, request } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';
import { io } from 'socket.io-client';
import { createGardenServer } from '../../server/src/server.js';
import { GardenConnection } from '../src/network.js';

async function until(check: () => boolean) {
  const deadline = Date.now() + 8000;
  while (!check()) {
    assert(Date.now() < deadline, '서버가 마지막 위치를 확인하지 못했습니다.');
    await delay(25);
  }
}

test('느린 polling에서 멈춘 위치가 확정되고 이동 직후의 응원은 한 번 전달된다', { timeout: 20000 }, async () => {
  const server = createGardenServer();
  const backend = await server.listen(0);
  const moves = new Map<string, number>();
  const proxy = createServer(async (incoming, outgoing) => {
    if (incoming.method === 'POST') await delay(80);
    const upstream = request(backend + incoming.url, { method: incoming.method, headers: incoming.headers }, res => {
      outgoing.writeHead(res.statusCode!, res.headers);
      res.pipe(outgoing);
    });
    upstream.on('error', () => outgoing.destroy());
    incoming.pipe(upstream);
  });
  proxy.on('upgrade', (_req, socket) => socket.destroy());
  proxy.listen(0, '127.0.0.1');
  await once(proxy, 'listening');
  const addr = proxy.address();
  assert(addr && typeof addr !== 'string');
  const url = 'http://127.0.0.1:' + addr.port;
  let online = false;
  let self = '';
  let verified = false;
  const target = { x: 0, z: 9, yaw: 0 };
  const walker = new GardenConnection(status => { online = status === 'online'; }, (snapshot, id) => {
    self = id;
    verified = snapshot.players.some(player => player.id === id && player.z === target.z && player.zone === 'plaza');
  }, () => {}, undefined, url);
  const peer = io(url, { transports: ['polling'], autoConnect: false, reconnection: false });
  const move = server.room.move.bind(server.room);
  server.room.move = (id, payload, now) => {
    const attempts = (moves.get(id) ?? 0) + 1;
    moves.set(id, attempts);
    // Model the first sample being rejected even on a heavily delayed test runner.
    if (id === self && attempts === 1) return 'INVALID_PAYLOAD';
    return move(id, payload, now);
  };
  let walking: ReturnType<typeof setInterval> | undefined;
  try {
    peer.connect();
    const joined = await peer.timeout(4000).emitWithAck('garden:join', {});
    assert(joined.ok);
    await until(() => online);
    // Keep reporting the same stationary frame until a snapshot confirms it.
    walking = setInterval(() => walker.move(target), 20);
    await until(() => verified);
    const transmitted = moves.get(self) ?? 0;
    assert(transmitted >= 2);
    await delay(1250);
    assert.equal(moves.get(self), transmitted);
    clearInterval(walking);
    peer.emit('avatar:move', { ...target, seq: 0 });
    await until(() => server.room.snapshot().players.every(player => player.zone === 'plaza'));
    const cards: string[] = [];
    peer.on('support:receive', card => cards.push(card.requestId));
    const support = { requestId: 'slow-polling-support', messageId: 'C01' } as const;
    // The movement POST is still pending when the card is sent.
    walker.move({ ...target, yaw: .2 });
    const first = await walker.sendSupport(support);
    assert.deepEqual(first, { ok: true, requestId: support.requestId, recipientCount: 1 });
    assert.deepEqual(await walker.sendSupport(support), first);
    await until(() => cards.length > 0);
    assert.deepEqual(cards, [support.requestId]);
  } finally {
    clearInterval(walking);
    walker.dispose();
    peer.disconnect();
    proxy.closeAllConnections();
    await server.close();
    await new Promise<void>(resolve => proxy.close(() => resolve()));
  }
});
