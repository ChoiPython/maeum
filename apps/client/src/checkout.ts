import './checkout.css';
import type { ActivityZoneId, Rating, SessionState } from '../../../shared/contracts.js';
import { content, emotions, zoneLabel } from '../../../shared/runtime.js';
import { compareWalkSurvey, surveyQuestions, surveyScale } from '../../../shared/walk-survey.js';
import { walkQuote } from '../../../shared/walk-quotes.js';
import { readSurveyAnswers, surveyFields } from './survey-fields.js';

type CheckoutActions = {
  onReturn: () => void;
  onFinish: () => void;
  onRestart: () => void;
};

const stops: ActivityZoneId[] = ['forest', 'lake', 'plaza'];

function activityLabel(zone: ActivityZoneId, session: SessionState, systemViewed: boolean, receivedSupport: boolean) {
  if (zone === 'plaza') {
    if (session.support.status === 'accepted') return receivedSupport ? '응원 보냄 · 받음' : '응원 보냄';
    if (receivedSupport) return '응원 받음';
    if (systemViewed) return '정원의 응원 받음';
  }

  const status = { forest: session.breathing.status, lake: session.lake.status, plaza: session.support.status }[zone];
  switch (status) {
    case 'completed': return zone === 'forest' ? '햇살꽃 피움' : '나뭇잎 띄움';
    case 'skipped': return '건너뜀';
    case 'running':
    case 'paused': return '호흡 도중 멈춤';
    case 'selected': return '나뭇잎 선택';
    case 'animating': return '나뭇잎 띄우는 중';
    case 'sending': return '응원 전송 중';
    case 'failed': return '응원 전송 미확인';
    default: return session.visitedZones.includes(zone) ? '방문함' : '미방문';
  }
}

function score(value: Rating | null) {
  return value === null ? '<span class="checkout-no-answer">' + content.ui.noAnswer + '</span>' : String(value);
}

function describeChanges(rows: ReturnType<typeof compareWalkSurvey>['rows']) {
  const strongest: Partial<Record<'improved' | 'harder', { distance: number; phrase: string }>> = {};
  for (const { question, before, after, change } of rows) {
    if (before === null || after === null || (change !== 'improved' && change !== 'harder')) continue;
    const distance = Math.abs(after - before);
    if (distance <= (strongest[change]?.distance ?? 0)) continue;
    const shift = after > before ? '높아졌' : '낮아졌';
    strongest[change] = { distance, phrase: `‘${question.label}’ 항목은 ${before}점에서 ${after}점으로 ${shift}` };
  }
  const phrases = [strongest.improved?.phrase, strongest.harder?.phrase].filter(Boolean);
  return phrases.length ? phrases.join('고, ') + '어요.' : '';
}

function reflectionView(heading: string, answers: ReturnType<typeof compareWalkSurvey>['afterOnly']) {
  if (!answers.length) return '';
  const entries = answers.map(({ question, value }) => `<div>
      <dt>${question.prompt}</dt><dd>${value} · ${surveyScale[value - 1].label}</dd>
    </div>`).join('');
  return `<section class="checkout-reflection"><h3>${heading}</h3><dl>${entries}</dl></section>`;
}

function resultView(session: SessionState, systemViewed: boolean, receivedSupport: boolean) {
  const result = compareWalkSurvey(session.surveyEmotionId, session.before, session.after);
  const observation = describeChanges(result.rows);
  const quote = walkQuote(session.surveyEmotionId, result.outcome, session.encouragementSeed);
  const rows = result.rows.filter(row => row.before !== null || row.after !== null).map(({ question, before, after, change }) => {
    let movement = '한쪽만 응답';
    if (before !== null && after !== null) {
      movement = change === 'improved' ? '한결 편해짐' : change === 'harder' ? '더 버거워짐' : '그대로';
    }
    return `<tr data-change="${change}"><th scope="row">${question.label}</th>
      <td>${score(before)}</td><td>${score(after)}</td><td>${movement}</td></tr>`;
  }).join('');
  const comparison = rows ? `<table id="checkout-comparison" aria-label="산책 전후에 공통으로 살핀 마음 상태">
    <thead><tr><th scope="col">항목</th><th scope="col">산책 전</th><th scope="col">산책 후</th><th scope="col">응답 변화</th></tr></thead>
    <tbody>${rows}</tbody>
    </table>
    <p class="checkout-scale-key">1 · ${surveyScale[0].label}　/　5 · ${surveyScale[surveyScale.length - 1].label}</p>` :
    `<p id="checkout-comparison" class="checkout-empty">전후로 살피는 마음 상태 항목을 건너뛰었어요.</p>`;
  const activities = stops.map(zone => `<div data-zone="${zone}"><dt>${zoneLabel(zone)}</dt>
    <dd>${activityLabel(zone, session, systemViewed, receivedSupport)}</dd></div>`).join('');
  return `<header class="checkout-result-heading">
      <div class="checkout-seed" aria-hidden="true"><i></i></div>
      <div><h2 id="checkout-title" tabindex="-1">오늘의 산책</h2><p>${content.ui.seed}</p></div>
    </header>
    <section id="checkout-encouragement" aria-labelledby="checkout-encouragement-title">
      <h3 id="checkout-encouragement-title">오늘의 명언</h3>
      <figure>
        <blockquote cite="${quote.source}"><p>${quote.text}</p></blockquote>
        <figcaption>${quote.author} · <a href="${quote.source}" target="_blank" rel="noopener noreferrer"><cite>${quote.work}</cite> 원문<span class="sr-only"> (새 탭에서 열림)</span></a></figcaption>
      </figure>
    </section>
    <section id="checkout-feedback" data-outcome="${result.outcome}" aria-labelledby="checkout-feedback-title">
      <h3 id="checkout-feedback-title">${result.headline}</h3>
      ${observation ? `<p id="checkout-observation">${observation}</p>` : ''}
      <p>${result.summary}</p>
    </section>
    <section class="checkout-comparison">
      <div class="checkout-section-heading"><h3>산책 전후의 마음 상태</h3>
        <button type="button" class="checkout-link" id="checkout-review">마무리 응답 수정</button></div>
      ${comparison}
    </section>
    ${reflectionView('출발할 때 남긴 답', result.beforeOnly)}
    ${reflectionView('산책을 돌아보며 남긴 답', result.afterOnly)}
    <section class="checkout-trail"><h3>이번 산책의 발자취</h3><dl>${activities}</dl></section>
    <footer class="checkout-actions">
      <button type="button" class="checkout-secondary" id="checkout-restart">새 산책 시작</button>
      <button type="button" class="checkout-primary" id="checkout-finish">끝내기</button>
    </footer>
    <button type="button" class="checkout-quiet" id="checkout-return">산책으로 돌아가기</button>`;
}

export class WalkCheckout {
  private readonly dialog = document.createElement('dialog');
  private session: SessionState | null = null;
  private systemViewed = false;
  private receivedSupport = false;

  constructor(private readonly actions: CheckoutActions) {
    this.dialog.id = 'checkout-dialog';
    this.dialog.className = 'checkout-dialog';
    this.dialog.setAttribute('aria-labelledby', 'checkout-title');
    this.dialog.addEventListener('cancel', event => {
      event.preventDefault();
      if (this.dialog.dataset.step === 'result') this.showQuestions();
      else this.leave(this.actions.onReturn);
    });
    this.dialog.addEventListener('click', event => {
      const button = event.target instanceof Element ? event.target.closest('button') : null;
      switch (button?.id) {
        case 'checkout-return': this.leave(this.actions.onReturn); break;
        case 'checkout-finish': this.leave(this.actions.onFinish); break;
        case 'checkout-restart': this.leave(this.actions.onRestart); break;
        case 'checkout-review': this.showQuestions(); break;
      }
    });
    this.dialog.addEventListener('change', event => {
      const form = event.target instanceof HTMLInputElement ? event.target.form : null;
      if (this.session && form) this.session.after = readSurveyAnswers(form);
    });
    this.dialog.addEventListener('submit', event => {
      event.preventDefault();
      if (!this.session || !(event.target instanceof HTMLFormElement)) return;
      this.session.after = readSurveyAnswers(event.target);
      this.dialog.dataset.step = 'result';
      this.dialog.innerHTML = resultView(this.session, this.systemViewed, this.receivedSupport);
      this.focusHeading();
    });
    document.body.append(this.dialog);
  }

  get isOpen() { return this.dialog.open; }

  open(session: SessionState, systemViewed = false, receivedSupport = false) {
    if (this.isOpen) return;
    this.session = session;
    this.systemViewed = systemViewed;
    this.receivedSupport = receivedSupport;
    this.showQuestions();
    this.dialog.showModal();
    this.focusHeading();
  }

  close() {
    if (this.dialog.open) this.dialog.close();
    this.dialog.replaceChildren();
    this.session = null;
    this.systemViewed = false;
    this.receivedSupport = false;
  }

  private leave(action: () => void) {
    this.close();
    action();
  }

  private showQuestions() {
    if (!this.session) return;
    const { surveyEmotionId, after } = this.session;
    const emotion = emotions.find(item => item.id === surveyEmotionId);
    const intro = emotion ? `출발할 때 고른 마음은 ‘${emotion.label}’였어요. ` : '';
    this.dialog.dataset.step = 'ratings';
    this.dialog.innerHTML = `<h2 id="checkout-title" tabindex="-1">산책을 마치며</h2>
      <p class="checkout-intro">${intro}답하고 싶은 항목만 골라도 돼요.</p>
      <form id="checkout-form">
        ${surveyFields(surveyQuestions(surveyEmotionId, 'after'), after, 'after')}
        <div class="checkout-actions checkout-survey-actions">
          <button class="checkout-secondary" type="button" id="checkout-return">산책으로 돌아가기</button>
          <button class="checkout-primary" type="submit" id="checkout-show-result">결과 보기</button>
        </div>
      </form>
      <button class="checkout-quiet" type="button" id="checkout-finish">결과 없이 바로 끝내기</button>`;
    if (this.dialog.open) this.focusHeading();
  }

  private focusHeading() {
    this.dialog.scrollTop = 0;
    this.dialog.querySelector<HTMLElement>('#checkout-title')?.focus({ preventScroll: true });
  }
}
