import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join as pathJoin } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { io, type Socket } from 'socket.io-client';
import { GardenRoom } from '../src/garden.js';
import { createGardenServer } from '../src/server.js';
import { zoneAt, recommend } from '../../../shared/runtime.js';
import type { ClientToServerEvents, GardenSnapshot, JoinAck, SupportReceived, ServerToClientEvents } from '../../../shared/contracts.js';

test('감정 추천과 구역 경계는 공통 규칙을 따른다', () => {
  assert.equal(recommend('anxiety')?.recommendedZone, 'forest');
  assert.equal(recommend('overloaded')?.recommendedZone, 'lake');
  assert.equal(recommend('lonely')?.recommendedZone, 'plaza');
  assert.equal(recommend('tired')?.recommendedZone, 'forest');
  assert.equal(recommend('calm')?.recommendedZone, null);
  assert.equal(recommend(null), null);
  assert.equal(zoneAt(-6, 2), 'plaza');
  assert.equal(zoneAt(-6, 1.99), 'forest');
});
test('입장에 개인 데이터가 들어오면 거절하고 보관하지 않는다', () => {
  const room = new GardenRoom();
  assert.deepEqual(room.join('a', { emotionId: 'anxiety' }), { ok: false, code: 'INVALID_PAYLOAD' });
  assert.equal(room.snapshot().players.length, 0);
});
test('중복 입장은 한 명으로 유지하고 최대 인원을 제한한다', () => {
  const room = new GardenRoom(2);
  assert.equal(room.join('a', {}).ok, true);
  assert.equal(room.join('a', {}).ok, true);
  assert.equal(room.join('b', {}).ok, true);
  assert.deepEqual(room.join('c', {}), { ok: false, code: 'ROOM_FULL' });
  room.leave('b');
  assert.equal(room.join('c', {}).ok, true);
});
test('이동의 유한값·추가 필드·순서·과속·호수 진입을 검증한다', () => {
  const room = new GardenRoom();
  room.join('a', {}, 1000);
  assert.equal(room.move('a', { x: 0, z: 17.8, yaw: 0, seq: 1 }, 1100), null);
  for (const move of [
    { x: NaN, z: 17.8, yaw: 0, seq: 2 },
    { x: 0, z: Infinity, yaw: 0, seq: 2 },
    { x: 0, z: 17.8, yaw: 0, seq: 1 },
    { x: 20, z: 17.8, yaw: 0, seq: 2 },
    { x: 0, z: 17.8, yaw: 0, seq: 2, worryId: 'study' },
    { x: 14, z: -10, yaw: 0, seq: 2 },
  ]) assert.equal(room.move('a', move, 1200), 'INVALID_PAYLOAD');
  assert.equal(room.snapshot().players[0].z, 17.8);
});
test('연속 달리기와 제자리 회전은 공유하고 이동 한도를 넘으면 거절한다', () => {
  const room = new GardenRoom();
  room.join('runner', {}, 1000);
  for (let tick = 1; tick <= 4; tick++) {
    const move = { x: 0, z: 18 - 1.5 * tick, yaw: Math.PI, seq: tick };
    assert.equal(room.move('runner', move, 1000 + 250 * tick), null);
  }
  assert.equal(room.move('runner', { x: 0, z: 12, yaw: 0.7, seq: 11 }, 2100), null);
  assert.equal(room.move('runner', { x: 0, z: 10, yaw: 0.7, seq: 12 }, 2200), 'INVALID_PAYLOAD');
  assert.deepEqual(room.snapshot().players[0], { id: 'runner', x: 0, z: 12, yaw: 0.7, zone: 'plaza' });
});
test('너무 빈번한 이동은 거절한다', () => {
  const room = new GardenRoom();
  room.join('a', {}, 1000);
  for (let seq = 0; seq < 15; seq++) assert.equal(room.move('a', { x: 0, z: 18, yaw: 0, seq }, 1100), null);
  assert.equal(room.move('a', { x: 0, z: 18, yaw: 0, seq: 16 }, 1100), 'RATE_LIMITED');
});

test('배포 포트에서 화면·음원과 같은 호스트의 실시간 연결을 제공한다', async (t) => {
  const directory = await mkdtemp(pathJoin(tmpdir(), 'maeum-server-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await writeFile(pathJoin(directory, 'index.html'), '<title>마음정원</title>');
  await writeFile(pathJoin(directory, 'shore.mp3'), Buffer.from([10, 20, 30, 40]));
  const server = createGardenServer({ clientDirectory: directory });
  const url = await server.listen(0);
  t.after(() => server.close());
  const home = await fetch(url);
  assert.equal(home.status, 200);
  assert.match(home.headers.get('content-type') ?? '', /text\/html/);
  assert.match(await home.text(), /마음정원/);
  const audio = await fetch(url + '/shore.mp3', { headers: { Range: 'bytes=1-2' } });
  assert.equal(audio.status, 206);
  assert.deepEqual(Array.from(new Uint8Array(await audio.arrayBuffer())), [20, 30]);
  assert.equal((await fetch(url + '/missing.js')).status, 404);
  const handshake = url + '/socket.io/?EIO=4&transport=polling';
  assert.equal((await fetch(handshake, { headers: { Origin: 'https://elsewhere.invalid' } })).status, 403);
  const local = await fetch(handshake, { headers: { Origin: url } });
  assert.equal(local.status, 200);
  assert.match(await local.text(), /"sid"/);
});

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;
async function connect(url: string): Promise<Client> {
  const socket: Client = io(url, { reconnection: false, forceNew: true, autoConnect: false });
  await new Promise<void>((resolve, reject) => {
    socket.once('connect', resolve); socket.once('connect_error', reject); socket.connect();
  });
  return socket;
}
function join(socket: Client): Promise<JoinAck> {
  return new Promise((resolve) => socket.emit('garden:join', {}, resolve));
}
function snapshotWhere(socket: Client, predicate: (value: GardenSnapshot) => boolean) {
  return new Promise<GardenSnapshot>((resolve, reject) => {
    const timer = setTimeout(() => { socket.off('garden:snapshot', receive); reject(new Error('snapshot timeout')); }, 3000);
    function receive(value: GardenSnapshot) {
      if (predicate(value)) { clearTimeout(timer); socket.off('garden:snapshot', receive); resolve(value); }
    }
    socket.on('garden:snapshot', receive);
  });
}
test('실제 두 Socket.IO 접속에서 입장·이동·퇴장·인원 제한을 확인한다', { timeout: 10000 }, async () => {
  const server = createGardenServer({ maxPlayers: 2 });
  const clients: Client[] = [];
  try {
    const url = await server.listen(0);
    assert.deepEqual(await (await fetch(`${url}/health`)).json(), { status: 'ok', stage: 1, players: 0 });
    const a = await connect(url), b = await connect(url), c = await connect(url);
    clients.push(a, b, c);
    const aJoin = await join(a);
    assert.equal(aJoin.ok, true);
    assert.equal((await join(b)).ok, true);
    assert.deepEqual(await join(c), { ok: false, code: 'ROOM_FULL' });
    const moved = snapshotWhere(b, (value) => value.players.some((player) => player.id === a.id && player.z === 17.9));
    a.emit('avatar:move', { x: 0, z: 17.9, yaw: 0, seq: 1 });
    assert.equal((await moved).players.length, 2);
    const left = snapshotWhere(a, (value) => value.players.length === 1);
    b.disconnect();
    assert.equal((await left).players[0].id, a.id);
    assert.equal((await join(c)).ok, true);
  } finally { clients.forEach((client) => client.disconnect()); await server.close(); }
});

test('광장 응원은 서버 위치·고정 문구·요청 ID를 검사하고 확정된 결과를 재사용한다', () => {
  const room = new GardenRoom();
  const first = { messageId: 'C01', requestId: 'req-1' };
  const send = (payload: unknown, at = 3000) => room.support('a', payload, at);
  assert.deepEqual(send(first).ack, { ok: false, code: 'NOT_JOINED' });
  for (const id of ['a','b','c']) room.join(id, {}, 0);
  assert.deepEqual(send(first).ack, { ok: false, code: 'OUTSIDE_PLAZA' });
  room.move('a', { x: 0, z: 8, yaw: 0, seq: 1 }, 2000);
  for (const payload of [null, { ...first, emotionId: 'tired' }, { ...first, messageId: 'C07' },
    { ...first, requestId: 'a\nb' }, { ...first, requestId: '' }, { ...first, requestId: 'x'.repeat(65) }]) {
    assert.deepEqual(send(payload).ack, { ok: false, code: 'INVALID_PAYLOAD' });
  }
  assert.deepEqual(send(first).ack, { ok: false, code: 'NO_RECIPIENT' });
  room.move('b', { x: 0, z: 8, yaw: 0, seq: 1 }, 3100);
  assert.deepEqual(send(first, 3101).ack, { ok: false, code: 'NO_RECIPIENT' });
  const second = { ...first, requestId: 'req-2' };
  const success = { ok: true, requestId: 'req-2', recipientCount: 1 };
  assert.deepEqual(send(second,3200), { ack: success, recipients: ['b'] });
  assert.deepEqual(send(second,3300), { ack: success, recipients: [] });
  assert.deepEqual(send({ ...second, messageId: 'C02' },3400).ack, { ok: false, code: 'INVALID_PAYLOAD' });
  const third = { ...first, requestId: 'req-3' };
  assert.deepEqual(send(third,3500).ack, { ok: false, code: 'RATE_LIMITED', retryAfterMs: 4700 });
  assert.deepEqual(send(third,8500).ack, { ok: false, code: 'RATE_LIMITED', retryAfterMs: 4700 });
  for (let i = 1; i <= 6; i++) {
    const request = { messageId: 'C0' + i, requestId: 'new-' + i };
    assert.deepEqual(send(request, 8500 + i * 5000).recipients, ['b']);
  }
  assert.deepEqual(send(first, 65_000).recipients, ['b']);
  room.leave('a'); room.join('a', {}, 66_000);
  assert.deepEqual(send(first, 66_100).ack, { ok: false, code: 'OUTSIDE_PLAZA' });
});

test('독립 브라우저 소켓에서 광장 동료에게만 한 번 전달하고 재확인은 ack만 돌려준다', { timeout: 10000 }, async () => {
  const server = createGardenServer();
  const clients: Client[] = [];
  try {
    const url = await server.listen(0);
    const a = await connect(url), b = await connect(url), passerby = await connect(url);
    clients.push(a, b, passerby);
    for (const client of clients) assert.equal((await join(client)).ok, true);
    await new Promise(resolve => setTimeout(resolve, 1000));
    const inPlaza = snapshotWhere(a, snapshot => snapshot.players.filter(p => p.zone === 'plaza').length === 2);
    for (const client of [a, b]) client.emit('avatar:move', { x: 0, z: 12.8, yaw: 0, seq: 1 });
    await inPlaza;
    const counts = new Map<Client, number>();
    for (const client of clients) client.on('support:receive', () => counts.set(client,(counts.get(client) ?? 0) + 1));
    const received = new Promise<SupportReceived>(resolve => b.once('support:receive', resolve));
    const request = { messageId:'C04', requestId:'real-socket-1' } as const;
    const expected = { ok: true, requestId: request.requestId, recipientCount: 1 };
    assert.deepEqual(await a.timeout(2000).emitWithAck('support:send', request), expected);
    const { serverTimeMs, ...event } = await received;
    assert(Number.isFinite(serverTimeMs)); assert.deepEqual(event, { ...request, fromPlayerId: a.id });
    assert.deepEqual(await a.timeout(2000).emitWithAck('support:send', request), expected);
    // Each client receives its next periodic snapshot after all earlier packets.
    await Promise.all(clients.map(client => snapshotWhere(client, () => true)));
    assert.deepEqual(clients.map(client => counts.get(client) ?? 0), [0,1,0]);
  } finally { clients.forEach(client => client.disconnect()); await server.close(); }
});
