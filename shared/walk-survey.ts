import type { EmotionId, Rating, SurveyAnswers } from './contracts.js';

export interface SurveyQuestion {
  id: string;
  label: string;
  prompt: string;
  betterWhen?: 'higher' | 'lower';
}

export const surveyScale: readonly { value: Rating; label: string }[] = [
  { value: 1, label: '전혀 그렇지 않아요' },
  { value: 2, label: '별로 그렇지 않아요' },
  { value: 3, label: '보통이에요' },
  { value: 4, label: '대체로 그래요' },
  { value: 5, label: '매우 그래요' },
];

type SurveyPhase = 'before' | 'after';

interface StateQuestion extends SurveyQuestion {
  betterWhen: 'higher' | 'lower';
  afterPrompt: string;
}

interface SurveyTrack {
  states: readonly StateQuestion[];
  before: readonly SurveyQuestion[];
  after: readonly SurveyQuestion[];
}

const tracks: Record<EmotionId | 'general', SurveyTrack> = {
  anxiety: {
    states: [
      { id: 'body-tension', label: '몸의 긴장', prompt: '지금 어깨나 턱에 힘이 들어가 있나요?', afterPrompt: '걸음을 마친 지금, 어깨나 턱이 긴장되어 있나요?', betterWhen: 'lower' },
      { id: 'easy-breath', label: '호흡의 편안함', prompt: '지금 숨을 편안하게 내쉴 수 있나요?', afterPrompt: '지금 숨을 내쉬는 느낌이 편안한가요?', betterWhen: 'higher' },
    ],
    before: [
      { id: 'anxiety-worry', label: '자꾸 떠오르는 걱정', prompt: '아직 일어나지 않은 일이 자꾸 떠오르나요?' },
      { id: 'anxiety-quiet', label: '조용한 곳에서 쉴 마음', prompt: '오늘은 조용한 곳에 잠시 머물고 싶은가요?' },
      { id: 'anxiety-slow', label: '서두르지 않고 싶은 마음', prompt: '이번 산책에서는 서두르지 않고 내 속도로 걷고 싶은가요?' },
    ],
    after: [
      { id: 'anxiety-distraction', label: '걱정에서 눈을 돌린 순간', prompt: '산책하는 동안 걱정에서 잠시 눈을 돌린 순간이 있었나요?' },
      { id: 'anxiety-senses', label: '그 자리에 머물게 한 감각', prompt: '한동안 바라보거나 귀 기울이고 싶은 것이 있었나요?' },
      { id: 'anxiety-takeaway', label: '다시 해보고 싶은 행동', prompt: '다음에 마음이 조급할 때 다시 해보고 싶은 행동을 찾았나요?' },
    ],
  },
  overloaded: {
    states: [
      { id: 'busy-thoughts', label: '생각의 복잡함', prompt: '여러 생각이 한꺼번에 떠올라 머릿속이 복잡한가요?', afterPrompt: '산책을 마친 지금, 여러 생각이 한꺼번에 얽혀 있나요?', betterWhen: 'lower' },
      { id: 'next-step', label: '할 일의 선명함', prompt: '지금 먼저 해볼 일 한 가지가 떠오르나요?', afterPrompt: '지금은 어떤 일부터 할지 한 가지를 짚을 수 있나요?', betterWhen: 'higher' },
    ],
    before: [
      { id: 'overloaded-unfinished', label: '미처 끝내지 못한 일', prompt: '하던 일을 멈추면 아직 못 끝낸 일들이 마음에 걸리나요?' },
      { id: 'overloaded-one-thing', label: '한 가지에 집중하고 싶은 마음', prompt: '산책에서는 한 번에 한 가지에만 집중하고 싶은가요?' },
      { id: 'overloaded-set-aside', label: '잠시 미루고 싶은 결정', prompt: '산책하는 동안 잠시 미뤄 두고 싶은 결정이 있나요?' },
    ],
    after: [
      { id: 'overloaded-break', label: '할 일을 잊은 틈', prompt: '걷다가 해야 할 일을 잠깐 잊은 때가 있었나요?' },
      { id: 'overloaded-attention', label: '한 장면에 머문 시간', prompt: '산책 중 한 장면에만 주의를 기울인 순간이 있었나요?' },
      { id: 'overloaded-later', label: '나중으로 미뤄도 될 일', prompt: '돌아가서도 조금 더 미뤄 둬도 되겠다고 느낀 일이 있나요?' },
    ],
  },
  lonely: {
    states: [
      { id: 'loneliness', label: '외로운 느낌', prompt: '지금 혼자라는 느낌이 크게 다가오나요?', afterPrompt: '걸음을 마친 지금, 혼자라는 느낌이 강한가요?', betterWhen: 'lower' },
      { id: 'warm-words', label: '응원을 받아들일 여유', prompt: '지금 누군가의 따뜻한 말을 받아들일 여유가 있나요?', afterPrompt: '지금은 다정한 말 한마디를 마음에 담을 여유가 있나요?', betterWhen: 'higher' },
    ],
    before: [
      { id: 'lonely-company', label: '원하는 동행', prompt: '오늘은 말없이 곁에 있어 줄 사람이 생각나나요?' },
      { id: 'lonely-hear', label: '듣고 싶은 한마디', prompt: '지금 누군가에게 듣고 싶은 말이 있나요?' },
      { id: 'lonely-hello', label: '먼저 안부를 건네고 싶은 마음', prompt: '누군가와 마주친다면 짧게 안부를 건네고 싶은가요?' },
    ],
    after: [
      { id: 'lonely-warmth', label: '산책에서 느낀 온기', prompt: '정원에 머무는 동안 따뜻하게 느껴진 순간이 있었나요?' },
      { id: 'lonely-share', label: '함께 보고 싶은 장면', prompt: '다른 사람에게도 보여 주고 싶은 장면이 있었나요?' },
      { id: 'lonely-message', label: '나에게 건네고 싶은 말', prompt: '산책을 돌아보니 나 자신에게 건네고 싶은 말이 떠오르나요?' },
    ],
  },
  tired: {
    states: [
      { id: 'heaviness', label: '몸의 무거움', prompt: '지금 몸이 무겁게 느껴지나요?', afterPrompt: '걸음을 마친 지금, 몸에 무거운 느낌이 있나요?', betterWhen: 'lower' },
      { id: 'energy', label: '남아 있는 기운', prompt: '지금 작은 일 하나를 할 기운이 있나요?', afterPrompt: '걸음을 마친 지금, 작은 일 하나를 해볼 기운이 있나요?', betterWhen: 'higher' },
    ],
    before: [
      { id: 'tired-sensory', label: '주변 자극의 부담', prompt: '오늘은 작은 소리나 움직임에도 쉽게 지치나요?' },
      { id: 'tired-permission', label: '쉬는 데 따르는 부담', prompt: '쉬는 동안에도 뭔가 해야 할 것 같은가요?' },
      { id: 'tired-stillness', label: '가만히 쉬고 싶은 마음', prompt: '산책 중 마음에 드는 곳에서 가만히 쉬고 싶은가요?' },
    ],
    after: [
      { id: 'tired-rested', label: '쉴 수 있었던 순간', prompt: '정원에서 아무것도 하지 않고 쉬어 간 순간이 있었나요?' },
      { id: 'tired-pace', label: '편안했던 산책 속도', prompt: '오늘 몸에 맞는 속도로 산책할 수 있었나요?' },
      { id: 'tired-care', label: '이어서 하고 싶은 휴식', prompt: '산책을 마치고 내 몸을 위해 해주고 싶은 일이 떠오르나요?' },
    ],
  },
  calm: {
    states: [
      { id: 'ease', label: '느긋한 마음', prompt: '지금 마음이 느긋한가요?', afterPrompt: '산책을 마친 지금, 마음에 느긋함이 있나요?', betterWhen: 'higher' },
      { id: 'next-task', label: '다음 일에 대한 걱정', prompt: '다음에 할 일이 지금 자꾸 신경 쓰이나요?', afterPrompt: '지금은 다음 할 일에 자꾸 마음이 쓰이나요?', betterWhen: 'lower' },
    ],
    before: [
      { id: 'calm-scenery', label: '눈여겨보고 싶은 풍경', prompt: '천천히 걸으며 작은 풍경을 눈여겨보고 싶은가요?' },
      { id: 'calm-wander', label: '발길이 가는 대로 걷고 싶은 마음', prompt: '오늘은 목적지를 정하지 않고 발길이 가는 대로 걷고 싶은가요?' },
      { id: 'calm-savor', label: '간직하고 싶은 기분', prompt: '산책하며 조금 더 누리고 싶은 기분이 있나요?' },
    ],
    after: [
      { id: 'calm-detail', label: '새롭게 눈에 들어온 것', prompt: '산책하다 평소라면 지나쳤을 만한 것을 발견했나요?' },
      { id: 'calm-linger', label: '더 머물고 싶던 자리', prompt: '정원에 조금 더 머물고 싶었던 자리가 있었나요?' },
      { id: 'calm-memory', label: '일상에 가져갈 장면', prompt: '일상으로 돌아가서도 기억하고 싶은 장면이 있나요?' },
    ],
  },
  general: {
    states: [
      { id: 'comfort', label: '편안함', prompt: '지금 마음이 편안한가요?', afterPrompt: '걸음을 마친 지금, 마음이 편안하게 느껴지나요?', betterWhen: 'higher' },
      { id: 'tension', label: '몸의 긴장', prompt: '지금 몸에 힘이 들어가 있나요?', afterPrompt: '산책을 마치고 몸을 살펴보면 힘이 들어가 있나요?', betterWhen: 'lower' },
    ],
    before: [
      { id: 'general-pause', label: '잠시 멈추고 싶은 마음', prompt: '하던 일을 잠깐 멈추고 싶은가요?' },
      { id: 'general-explore', label: '둘러보고 싶은 마음', prompt: '오늘 정원에서 낯선 풍경을 만나 보고 싶은가요?' },
      { id: 'general-intention', label: '산책에서 바라는 것', prompt: '이번 산책에서 나에게 주고 싶은 시간이 떠오르나요?' },
    ],
    after: [
      { id: 'general-attention', label: '눈길이 머문 풍경', prompt: '산책 중 유난히 눈길이 머문 풍경이 있었나요?' },
      { id: 'general-own-pace', label: '나에게 맞았던 속도', prompt: '이번 산책에서 원하는 만큼 걷거나 멈출 수 있었나요?' },
      { id: 'general-takeaway', label: '다시 해보고 싶은 일', prompt: '오늘의 산책에서 일상에서도 다시 해보고 싶은 일이 있었나요?' },
    ],
  },
};

export function surveyQuestions(emotionId: EmotionId | null, phase: SurveyPhase = 'before'): readonly SurveyQuestion[] {
  const track = tracks[emotionId ?? 'general'];
  const states = track.states.map(question => phase === 'before' ? question : { ...question, prompt: question.afterPrompt });
  return phase === 'before' ? [...states, ...track.before] : [...track.after, ...states];
}

type Change = 'improved' | 'harder' | 'unchanged' | 'unpaired';
export type SurveyOutcome = Change | 'mixed';

function validRating(value: Rating | null | undefined): Rating | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 5 ? value : null;
}

function itemChange(question: StateQuestion, before: Rating | null, after: Rating | null): Change {
  if (before === null || after === null) return 'unpaired';
  if (after === before) return 'unchanged';
  const improved = question.betterWhen === 'higher' ? after > before : after < before;
  return improved ? 'improved' : 'harder';
}

const headlines = {
  improved: '한결 편해진 부분이 있어요',
  harder: '더 버겁게 느껴진 부분이 있어요',
  mixed: '편해진 부분과 더 버거워진 부분이 함께 있어요',
  unchanged: '두 번 답한 항목은 그대로예요',
};

function answeredQuestions(questions: readonly SurveyQuestion[], answers: SurveyAnswers) {
  return questions.flatMap(question => {
    const value = validRating(answers[question.id]);
    return value === null ? [] : [{ question, value }];
  });
}

export function compareWalkSurvey(emotionId: EmotionId | null, before: SurveyAnswers, after: SurveyAnswers) {
  const track = tracks[emotionId ?? 'general'];
  const beforeOnly = answeredQuestions(track.before, before);
  const afterOnly = answeredQuestions(track.after, after);
  const rows = track.states.map(question => {
    const start = validRating(before[question.id]);
    const end = validRating(after[question.id]);
    return { question, before: start, after: end, change: itemChange(question, start, end) };
  });
  const improvedCount = rows.filter(row => row.change === 'improved').length;
  const harderCount = rows.filter(row => row.change === 'harder').length;
  const unchangedCount = rows.filter(row => row.change === 'unchanged').length;
  const pairedCount = improvedCount + harderCount + unchangedCount;
  let outcome: SurveyOutcome = 'unpaired';
  if (improvedCount && harderCount) outcome = 'mixed';
  else if (improvedCount) outcome = 'improved';
  else if (harderCount) outcome = 'harder';
  else if (unchangedCount) outcome = 'unchanged';

  let headline: string;
  let summary: string;
  if (outcome === 'unpaired') {
    const hasBefore = beforeOnly.length > 0 || rows.some(row => row.before !== null);
    const hasAfter = afterOnly.length > 0 || rows.some(row => row.after !== null);
    if (hasBefore && hasAfter) {
      headline = '산책 전후의 마음을 남겼어요';
      summary = '양쪽에 답을 남겼어요. 같은 마음 상태에 두 번 답한 항목이 없어 이번에는 응답만 모았어요.';
    } else if (hasBefore) {
      headline = '출발할 때의 마음을 남겼어요';
      summary = '마무리 질문을 건너뛰어서 출발할 때 고른 답만 보여드려요.';
    } else if (hasAfter) {
      headline = '지금의 마음을 남겼어요';
      summary = '출발할 때의 응답이 없어 산책을 마치며 고른 답만 보여드려요.';
    } else {
      headline = '오늘의 산책을 마쳤어요';
      summary = '이번에는 질문을 건너뛰었어요. 오늘 걸어본 공간을 돌아보세요.';
    }
  } else {
    headline = headlines[outcome];
    const changes: string[] = [];
    if (improvedCount) changes.push(`편해진 항목 ${improvedCount}개`);
    if (harderCount) changes.push(`더 버거워진 항목 ${harderCount}개`);
    if (unchangedCount) changes.push(`그대로인 항목 ${unchangedCount}개`);
    summary = `출발할 때와 마칠 때 모두 답한 마음 상태 ${pairedCount}개를 비교했어요. ${changes.join(' · ')}`;
  }
  return { outcome, headline, summary, pairedCount, improvedCount, harderCount, unchangedCount, rows, beforeOnly, afterOnly };
}

type EncouragementBank = { general: readonly string[]; personal: Record<EmotionId, string> };
const encouragements: Record<SurveyOutcome, EncouragementBank> = {
  improved: {
    general: ['마음이 조금 놓였던 순간을 오늘 하루에 하나만 가져가 보세요.', '지금 느끼는 작은 여유를 조금 더 누려도 좋아요.'],
    personal: {
      anxiety: '조금 숨 돌릴 틈이 생겼다면, 그 틈에 잠시 더 머물러도 좋아요.',
      overloaded: '생각이 조금 정리된 틈에, 오늘 해볼 일은 하나만 골라도 좋아요.',
      lonely: '오늘 떠올린 따뜻한 말 하나를 나 자신에게도 건네 보세요.',
      tired: '오늘 편하게 느껴졌던 자세나 속도를 일상에서도 한 번 더 찾아보세요.',
      calm: '한결 편안했던 순간의 풍경을 마음에 한 장 담아 가세요.',
    },
  },
  harder: {
    general: ['오늘 남은 일 중 하나쯤 내일로 미뤄도 괜찮아요.', '지금 내게 필요한 게 무엇인지 천천히 물어봐 주세요. 답은 나중에 떠올라도 좋아요.'],
    personal: {
      anxiety: '마음이 바빠진 지금, 다음 걸음은 준비가 될 때 내디뎌도 좋아요.',
      overloaded: '마음에 걸리는 일이 남아 있어도 지금 잠시 책을 덮고 쉬어도 좋아요.',
      lonely: '누군가가 필요한 마음을 소중히 여겨 주세요. 긴 이야기 대신 짧은 안부 한 줄도 좋아요.',
      tired: '몸이 쉬고 싶다고 말하는 날에는 오늘의 계획을 더 작게 잡아도 좋아요.',
      calm: '예상과 다른 마음도 오늘의 일부예요. 지금 편한 자리에 조금 더 머물러도 좋아요.',
    },
  },
  mixed: {
    general: ['가벼워진 마음과 아직 남은 걱정, 둘 다 내 마음으로 두어도 좋아요.', '오늘 마음을 꼭 한 단어로 정리할 필요는 없어요.'],
    personal: {
      anxiety: '잠시 편안했던 순간과 여전히 긴장되는 순간을 하나씩 따로 바라봐 주세요.',
      overloaded: '조금 풀린 생각은 그대로 두고, 남은 생각은 천천히 다뤄도 좋아요.',
      lonely: '함께하고 싶은 마음과 혼자 쉴 마음이 나란히 있어도 괜찮아요.',
      tired: '조금 가벼워진 부분이 있어도 쉬고 싶은 만큼 더 쉬어도 좋아요.',
      calm: '좋았던 풍경도, 문득 떠오른 걱정도 오늘 산책의 한 장면이에요.',
    },
  },
  unchanged: {
    general: ['걸음을 멈추고 내 마음을 살펴본 시간은 그 자체로 소중해요.', '오늘의 마음은 지금의 속도로 가도록 두어도 좋아요.'],
    personal: {
      anxiety: '긴장이 풀리는 데 걸리는 시간은 정해져 있지 않아요. 천천히 가요.',
      overloaded: '생각이 그대로여도 모든 답을 오늘 정할 필요는 없어요.',
      lonely: '말을 많이 나누지 않는 날에도 내가 바라는 연결은 소중해요.',
      tired: '내 몸이 바라는 만큼 쉬려면 오늘 어떤 일을 덜어낼 수 있을까요?',
      calm: '오늘 눈길이 오래 머문 풍경 하나를 기억해도 좋아요.',
    },
  },
  unpaired: {
    general: ['오늘 정원에서 마음에 남은 장면 하나를 떠올려 보세요.', '오늘 잠시 걸음을 늦춘 나에게 다정한 인사를 건네 보세요.'],
    personal: {
      anxiety: '오늘의 마음을 설명할 말이 없어도 괜찮아요. 내 속도로 돌아가요.',
      overloaded: '생각 하나쯤은 나중에 다시 펼쳐 보아도 좋아요.',
      lonely: '누군가에게 듣고 싶었던 한마디를 오늘은 나에게도 들려주세요.',
      tired: '하루 사이에 나를 위한 작은 빈자리를 남겨 두세요.',
      calm: '오늘 눈길이 오래 머문 풍경을 하나 마음에 담아 가세요.',
    },
  },
};

export function surveyEncouragement(emotionId: EmotionId | null, outcome: SurveyOutcome, seed: number): string {
  const bank = encouragements[outcome];
  const options = emotionId ? [...bank.general, bank.personal[emotionId]] : bank.general;
  const fraction = Number.isFinite(seed) ? Math.max(0, Math.min(1, seed)) : 0;
  return options[Math.min(options.length - 1, Math.floor(fraction * options.length))];
}
