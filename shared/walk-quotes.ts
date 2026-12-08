import type { EmotionId } from './contracts.js';
import type { SurveyOutcome } from './walk-survey.js';

interface WalkQuote {
  text: string;
  author: string;
  work: string;
  source: string;
}

// Korean excerpts retain the original wording. Other excerpts are translated for this app.
const quotes = {
  newPath: {
    text: '나의 길은 언제나 새로운 길',
    author: '윤동주',
    work: '새로운 길',
    source: 'https://ko.wikisource.org/wiki/페이지:윤동주_하늘과_바람과_별과_시_(초판본,_1948).pdf/23',
  },
  sunlight: {
    text: '구름 뒤에서는 여전히 해가 빛난다.',
    author: '헨리 워즈워스 롱펠로',
    work: '비 오는 날',
    source: 'https://www.hwlongfellow.org/poems_poem.php?pid=39',
  },
  peace: {
    text: '평온은 천천히 내려온다.',
    author: '윌리엄 버틀러 예이츠',
    work: '이니스프리의 호수 섬',
    source: 'https://poets.org/poem/lake-isle-innisfree',
  },
  roughDay: {
    text: '가장 고된 날에도 시간은 흐른다.',
    author: '윌리엄 셰익스피어',
    work: '맥베스 · 1막 3장',
    source: 'https://www.folger.edu/explore/shakespeares-works/macbeth/read/1-3/',
  },
  journey: {
    text: '천 리 길도 발밑에서 시작된다.',
    author: '노자',
    work: '도덕경 · 64장',
    source: 'https://zh.wikisource.org/wiki/道德經精義#第六十四章',
  },
  tenderness: {
    text: '다정한 마음만큼 사람을 끄는 것은 없다.',
    author: '제인 오스틴',
    work: '에마',
    source: 'https://www.gutenberg.org/files/158/158-h/158-h.htm#:~:text=There%20is%20no%20charm%20equal%20to%20tenderness%20of%20heart',
  },
  multitudes: {
    text: '나는 넓다. 내 안에는 수많은 이들이 있다.',
    author: '월트 휘트먼',
    work: '나 자신의 노래 · 51절',
    source: 'https://poets.org/poem/song-myself-51',
  },
  beauty: {
    text: '아름다운 것은 영원한 기쁨이다.',
    author: '존 키츠',
    work: '엔디미온 · 제1권',
    source: 'https://poets.org/poem/endymion-book-i-thing-beauty-joy-ever',
  },
} satisfies Record<string, WalkQuote>;

type QuoteId = keyof typeof quotes;

const outcomeQuotes: Record<SurveyOutcome, readonly QuoteId[]> = {
  improved: ['newPath', 'beauty', 'sunlight'],
  harder: ['roughDay', 'sunlight', 'peace'],
  mixed: ['multitudes', 'tenderness', 'peace'],
  unchanged: ['peace', 'journey', 'multitudes'],
  unpaired: ['tenderness', 'newPath', 'beauty', 'journey'],
};

const moodQuote: Record<EmotionId, QuoteId> = {
  anxiety: 'peace',
  overloaded: 'journey',
  lonely: 'tenderness',
  tired: 'peace',
  calm: 'beauty',
};

export function walkQuote(emotion: EmotionId | null, outcome: SurveyOutcome, seed: number): WalkQuote {
  const choices = new Set(outcomeQuotes[outcome]);
  if (emotion) choices.add(moodQuote[emotion]);
  const pool = [...choices];
  const fraction = Number.isFinite(seed) ? Math.max(0, Math.min(seed, 1)) : 0;
  return quotes[pool[Math.min(Math.floor(fraction * pool.length), pool.length - 1)]];
}
