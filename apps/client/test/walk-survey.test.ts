import test from 'node:test';
import assert from 'node:assert/strict';
import type { EmotionId, SurveyAnswers } from '../../../shared/contracts.js';
import { compareWalkSurvey, surveyQuestions, surveyScale, type SurveyOutcome } from '../../../shared/walk-survey.js';
import { walkQuote } from '../../../shared/walk-quotes.js';

const emotions: readonly (EmotionId | null)[] = ['anxiety', 'overloaded', 'lonely', 'tired', 'calm', null];

test('감정별로 출발과 마무리의 질문이 다르고 같은 상태를 묻는 두 항목만 연결한다', () => {
  assert.deepEqual(surveyScale.map(choice => choice.value), [1, 2, 3, 4, 5]);
  const startTracks = new Set<string>();
  const endTracks = new Set<string>();
  for (const emotion of emotions) {
    const before = surveyQuestions(emotion, 'before');
    const after = surveyQuestions(emotion, 'after');
    for (const questions of [before, after]) {
      assert.equal(questions.length, 5);
      assert.equal(new Set(questions.map(q => q.id)).size, 5);
      assert.equal(new Set(questions.map(q => q.prompt)).size, 5);
      assert(questions.every(q => q.label && q.prompt.endsWith('?')));
    }
    const beforePrompts = new Set(before.map(q => q.prompt));
    assert(after.every(q => !beforePrompts.has(q.prompt)));
    startTracks.add(before.map(q => q.prompt).join('|'));
    endTracks.add(after.map(q => q.prompt).join('|'));

    const rows = compareWalkSurvey(emotion, {}, {}).rows;
    const sharedIds = before.filter(q => after.some(other => q.id === other.id)).map(q => q.id);
    assert.equal(sharedIds.length, 2);
    assert.deepEqual(new Set(rows.map(row => row.question.id)), new Set(sharedIds));
    for (const id of sharedIds) {
      const start = before.find(q => q.id === id)!;
      const end = after.find(q => q.id === id)!;
      assert(start.betterWhen === 'higher' || start.betterWhen === 'lower');
      assert.equal(start.betterWhen, end.betterWhen);
      const initial = { [id]: 3 } as const;
      const higher = { [id]: 5 } as const;
      const lower = { [id]: 1 } as const;
      assert.equal(compareWalkSurvey(emotion, initial, higher).outcome, start.betterWhen === 'higher' ? 'improved' : 'harder');
      assert.equal(compareWalkSurvey(emotion, initial, lower).outcome, start.betterWhen === 'higher' ? 'harder' : 'improved');
      assert.equal(compareWalkSurvey(emotion, initial, initial).outcome, 'unchanged');
    }
  }
  assert.equal(startTracks.size, emotions.length);
  assert.equal(endTracks.size, emotions.length);
});

test('긴장과 호흡이 다른 방향으로 변하면 각각 표시하고 출발 기대와 산책 경험은 변화 통계에서 뺀다', () => {
  const [intent] = surveyQuestions('anxiety', 'before').filter(q => !q.betterWhen);
  const [experience] = surveyQuestions('anxiety', 'after').filter(q => !q.betterWhen);
  const before: SurveyAnswers = { 'body-tension': 5, 'easy-breath': 4, [intent.id]: 5 };
  const after: SurveyAnswers = { 'body-tension': 2, 'easy-breath': 2, [experience.id]: 1 };
  const result = compareWalkSurvey('anxiety', before, after);
  assert.equal(result.outcome, 'mixed');
  assert.equal(result.pairedCount, 2);
  assert.deepEqual([result.improvedCount, result.harderCount, result.unchangedCount], [1, 1, 0]);
  const byId = Object.fromEntries(result.rows.map(row => [row.question.id, [row.before, row.after, row.change]]));
  assert.deepEqual(byId, { 'body-tension': [5, 2, 'improved'], 'easy-breath': [4, 2, 'harder'] });
  assert.deepEqual(result.beforeOnly.map(item => [item.question.id, item.value]), [[intent.id, 5]]);
  assert.deepEqual(result.afterOnly.map(item => [item.question.id, item.value]), [[experience.id, 1]]);
});

test('두 단계에서 모두 답한 공통 항목만 비교하고 한쪽만 답한 상태는 빈 점수로 남긴다', () => {
  const [first, second] = surveyQuestions('lonely', 'before').filter(q => q.betterWhen);
  const result = compareWalkSurvey('lonely', { [first.id]: 3, [second.id]: 5 }, { [first.id]: 3 });
  assert.equal(result.outcome, 'unchanged');
  assert.equal(result.pairedCount, 1);
  const partial = result.rows.find(row => row.question.id === second.id);
  assert(partial);
  assert.deepEqual([partial.before, partial.after, partial.change], [5, null, 'unpaired']);

  const disjoint = compareWalkSurvey('lonely', { [first.id]: 1 }, { [second.id]: 5 });
  assert.equal(disjoint.outcome, 'unpaired');
  assert.equal(disjoint.pairedCount, 0);
});

test('모두 건너뛰거나 기대 또는 회고만 남겨도 응답을 구분하고 호전이나 악화를 추정하지 않는다', () => {
  const intents = surveyQuestions('tired', 'before').filter(q => !q.betterWhen);
  const experiences = surveyQuestions('tired', 'after').filter(q => !q.betterWhen);
  const before: SurveyAnswers = Object.fromEntries(intents.map(q => [q.id, 1]));
  const after: SurveyAnswers = Object.fromEntries(experiences.map(q => [q.id, 5]));
  const cases = [
    compareWalkSurvey('tired', {}, {}),
    compareWalkSurvey('tired', before, {}),
    compareWalkSurvey('tired', {}, after),
    compareWalkSurvey('tired', before, after),
  ];
  assert(cases.every(result => result.outcome === 'unpaired' && result.pairedCount === 0));
  assert.deepEqual(cases.map(result => [result.beforeOnly.length, result.afterOnly.length]), [[0, 0], [3, 0], [0, 3], [3, 3]]);
  assert.equal(new Set(cases.map(result => result.summary)).size, 4);
});

test('단계가 바뀐 응답, 다른 감정 문항, 범위 밖의 값은 비교와 회고에서 제외한다', () => {
  const before = surveyQuestions('anxiety', 'before');
  const after = surveyQuestions('anxiety', 'after');
  const anchor = before.find(q => q.betterWhen)!;
  const intent = before.find(q => !q.betterWhen)!;
  const experience = after.find(q => !q.betterWhen)!;
  const foreign = surveyQuestions('calm', 'after').find(q => !before.some(b => b.id === q.id) && !after.some(a => a.id === q.id))!;
  const allInvalid = { [anchor.id]: 0, [intent.id]: 6, [experience.id]: 2, [foreign.id]: 3 } as unknown as SurveyAnswers;
  const result = compareWalkSurvey('anxiety', allInvalid, { [anchor.id]: 4, [intent.id]: 1, [foreign.id]: 3 });
  assert.equal(result.pairedCount, 0);
  assert.equal(result.outcome, 'unpaired');
  assert.equal(result.rows.find(row => row.question.id === anchor.id)?.before, null);
  assert(!result.rows.some(row => row.question.id === foreign.id));
  assert.deepEqual(result.beforeOnly, []);
  assert.deepEqual(result.afterOnly, []);
});

test('모든 산책 결과에서 작가와 작품의 출처가 있는 한국어 명언을 고른다', () => {
  const outcomes: SurveyOutcome[] = ['improved', 'harder', 'unchanged', 'mixed', 'unpaired'];
  for (const emotion of emotions) {
    for (const outcome of outcomes) {
      const selections = new Set<string>();
      for (const seed of [0, .25, .5, .75, .99, 1]) {
        const quote = walkQuote(emotion, outcome, seed);
        assert.match(quote.text, /[가-힣]/);
        assert.doesNotMatch(quote.text, /떠올려 보세요|정원에서 마음에 남은 장면/);
        assert(quote.author.trim() && quote.work.trim());
        assert.equal(new URL(quote.source).protocol, 'https:');
        assert.deepEqual(walkQuote(emotion, outcome, seed), quote);
        selections.add(quote.text);
      }
      assert(selections.size >= 2);
    }
  }
});
