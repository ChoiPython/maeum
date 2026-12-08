import test from 'node:test';
import assert from 'node:assert/strict';
import type { EmotionId, SurveyAnswers } from '../../../shared/contracts.js';
import { compareWalkSurvey, surveyEncouragement, surveyQuestions, surveyScale, type SurveyOutcome } from '../../../shared/walk-survey.js';

const emotions: readonly (EmotionId | null)[] = ['anxiety', 'overloaded', 'lonely', 'tired', 'calm', null];

test('출발 감정마다 고유한 다섯 문항을 두 번 묻고 항목의 방향에 맞춰 비교한다', () => {
  assert.deepEqual(surveyScale.map(choice => choice.value), [1, 2, 3, 4, 5]);
  const allIds = new Set<string>();
  for (const emotion of emotions) {
    const qs = surveyQuestions(emotion);
    assert.equal(qs.length, 5);
    for (const question of qs) {
      assert(!allIds.has(question.id));
      allIds.add(question.id);
      assert(question.label && question.prompt.endsWith('?'));
      const start = { [question.id]: 3 } as const;
      const more = { [question.id]: 5 } as const;
      const less = { [question.id]: 1 } as const;
      const highIsBetter = question.betterWhen === 'higher';
      assert.equal(compareWalkSurvey(emotion, start, more).outcome, highIsBetter ? 'improved' : 'harder');
      assert.equal(compareWalkSurvey(emotion, start, less).outcome, highIsBetter ? 'harder' : 'improved');
      assert.equal(compareWalkSurvey(emotion, start, start).outcome, 'unchanged');
    }
  }
});

test('혼재된 변화는 상쇄하지 않고 두 번 응답한 문항만 센다', () => {
  const [tense, worry, breath, focus, hurry] = surveyQuestions('anxiety');
  const before: SurveyAnswers = { [tense.id]: 5, [worry.id]: 2, [breath.id]: 3, [focus.id]: 1 };
  const after: SurveyAnswers = { [tense.id]: 1, [worry.id]: 3, [breath.id]: 3, [hurry.id]: 4, 'other-track': 5 };
  const result = compareWalkSurvey('anxiety', before, after);
  assert.equal(result.outcome, 'mixed');
  assert.equal(result.pairedCount, 3);
  assert.deepEqual([result.improvedCount, result.harderCount, result.unchangedCount], [1, 1, 1]);
  assert.deepEqual(result.rows.map(row => row.change), ['improved', 'harder', 'unchanged', 'unpaired', 'unpaired']);
  assert.deepEqual(result.rows.map(row => [row.before, row.after]), [[5,1], [2,3], [3,3], [1,null], [null,4]]);
});

test('전부 건너뜀·출발만·마무리만·겹치지 않는 응답에 서로 다른 안내를 제공한다', () => {
  const [first, second] = surveyQuestions('lonely');
  const single = { [first.id]: 1 } as const;
  const other = { [second.id]: 5 } as const;
  const cases = [
    compareWalkSurvey('lonely', {}, {}),
    compareWalkSurvey('lonely', single, {}),
    compareWalkSurvey('lonely', {}, single),
    compareWalkSurvey('lonely', single, other),
  ];
  assert(cases.every(result => result.outcome === 'unpaired' && result.pairedCount === 0));
  assert.equal(new Set(cases.map(result => result.summary)).size, 4);
});

test('다른 감정 문항과 범위 밖 응답은 해당 산책의 전후 통계에서 제외한다', () => {
  const first = surveyQuestions('tired')[0];
  const other = surveyQuestions('calm')[0];
  const invalid = { [first.id]: 0, [other.id]: 2 } as unknown as SurveyAnswers;
  const result = compareWalkSurvey('tired', invalid, { [first.id]: 4, [other.id]: 1 });
  assert.equal(result.pairedCount, 0);
  assert.equal(result.rows[0].before, null);
  assert(!result.rows.some(row => row.question.id === other.id));
});

test('같은 산책 결과에는 같은 응원이 남고 다른 산책과 변화 방향에는 다양한 응원이 나온다', () => {
  const outcomes: SurveyOutcome[] = ['improved', 'harder', 'unchanged', 'mixed', 'unpaired'];
  for (const outcome of outcomes) {
    const general = surveyEncouragement(null, outcome, .1);
    assert.notEqual(general, surveyEncouragement(null, outcome, .99));
    const personal = emotions.filter(emotion => emotion !== null).map(emotion => surveyEncouragement(emotion, outcome, .99));
    assert.equal(new Set(personal).size, 5);
    assert.equal(surveyEncouragement('tired', outcome, .99), surveyEncouragement('tired', outcome, .99));
    assert(personal.every(phrase => phrase.length > 0 && phrase !== general));
  }
  assert.equal(new Set(outcomes.map(outcome => surveyEncouragement(null, outcome, .2))).size, outcomes.length);
});
