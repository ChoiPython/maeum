import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LakeActivity, leafNoteLimit, readLeafNote } from '../src/lake-activity.js';
import { settings } from '../../../shared/runtime.js';

test('잎 한 줄은 한글 자모·복합 이모지를 온전히 담고 표시할 공백만 다듬는다', () => {
  const word = '가';
  assert.deepEqual(readLeafNote('  가  나 '), { draft: '  가  나 ', label: '가 나', length: 7 });
  assert.equal(readLeafNote(' \t ').label, '');
  assert.equal(readLeafNote('<바람>').label, '<바람>');
  for (const letter of [word, '🧑🏽‍🌾', '🇰🇷']) {
    const capped = readLeafNote(letter.repeat(leafNoteLimit) + '끝');
    assert.equal(capped.length, leafNoteLimit);
    assert.equal(capped.draft, letter.repeat(leafNoteLimit));
    assert.equal(capped.label, capped.draft);
  }
});

test('잎을 한 번만 띄우고 숨긴 시간을 제외한 6초 뒤에 도착한다', () => {
  const lake = new LakeActivity();
  const duration = settings.activities.leafAnimationDurationMs;
  assert.equal(lake.start(1000), true);
  assert.equal(lake.start(1200), false);
  lake.pause(1000 + duration / 2);
  lake.advance(80_000);
  assert.equal(lake.progress, .5);
  lake.resume(80_000);
  lake.advance(80_000 + duration / 2);
  assert.equal(lake.phase, 'arrived');
  assert.equal(lake.progress, 1);
});

test('나가기는 진행 중인 연출을 정리하며 다음 잎과 다른 방문자는 독립적이다', () => {
  const a = new LakeActivity(), b = new LakeActivity();
  a.start(100); a.advance(1100); a.reset();
  assert.equal(a.progress, 0);
  assert.equal(a.phase, 'ready');
  assert.equal(a.start(2000), true);
  assert.equal(b.phase, 'ready');
  a.advance(2000 + settings.activities.leafAnimationDurationMs * 2);
  assert.equal(a.phase, 'arrived');
  a.reset();
  assert.equal(a.progress, 0);
});
