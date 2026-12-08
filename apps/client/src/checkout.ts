import './checkout.css';
import type { ActivityZoneId, Rating, Ratings, SessionState } from '../../../shared/contracts.js';
import { content, zoneLabel } from '../../../shared/runtime.js';

type CheckoutActions = {
  onReturn: () => void;
  onFinish: () => void;
  onRestart: () => void;
};

const ratings = ['tension', 'comfort'] as const;
const ratingLabels = { tension: '긴장감', comfort: '편안함' };
const stops: ActivityZoneId[] = ['forest', 'lake', 'plaza'];
const values: Rating[] = [1, 2, 3, 4, 5];

function ratingQuestion(key: keyof Ratings, current: Rating | null) {
  const { question, lowLabel, highLabel } = content.ratings[key];
  const choices = [...values, null].map((value) => {
    const label = value === null ? content.ratings.noAnswerLabel : String(value);
    return `<label class="checkout-option">
      <input id="checkout-${key}-${value ?? 'none'}" type="radio" name="${key}" value="${value ?? ''}" ${current === value ? 'checked' : ''}>
      <span>${label}</span></label>`;
  }).join('');
  return `<fieldset class="checkout-question">
    <legend>${question}</legend>
    <p>1 · ${lowLabel} <span aria-hidden="true">/</span> 5 · ${highLabel}</p>
    <div class="checkout-scale">${choices}</div>
  </fieldset>`;
}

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

function resultView(session: SessionState, systemViewed: boolean, receivedSupport: boolean) {
  const rows = ratings.map(key => `<tr><th scope="row">${ratingLabels[key]}</th>
    <td>${session.before[key] ?? content.ui.noAnswer}</td><td>${session.after[key] ?? content.ui.noAnswer}</td></tr>`).join('');
  const activities = stops.map(zone => `<div data-zone="${zone}"><dt>${zoneLabel(zone)}</dt>
    <dd>${activityLabel(zone, session, systemViewed, receivedSupport)}</dd></div>`).join('');
  return `<header class="checkout-result-heading">
      <div class="checkout-seed" aria-hidden="true"><i></i></div>
      <div><h2 id="checkout-title" tabindex="-1">오늘의 산책</h2><p>${content.ui.seed}</p></div>
    </header>
    <section class="checkout-comparison">
      <h3>산책 전후의 마음</h3>
      <table id="checkout-comparison" aria-label="긴장감과 편안함의 산책 전후 응답, 1에서 5까지">
        <thead><tr><th scope="col">항목</th><th scope="col">산책 전</th><th scope="col">산책 후</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <p>${content.ui.result}</p>
    </section>
    <section class="checkout-trail"><h3>이번 산책의 발자취</h3><dl>${activities}</dl></section>
    <footer class="checkout-actions">
      <button type="button" class="checkout-secondary" id="checkout-restart">새 산책 시작</button>
      <button type="button" class="checkout-primary" id="checkout-finish">끝내기</button>
    </footer>`;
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
      }
    });
    this.dialog.addEventListener('submit', event => {
      event.preventDefault();
      if (!this.session || !(event.target instanceof HTMLFormElement)) return;
      const form = new FormData(event.target);
      for (const key of ratings) {
        this.session.after[key] = values.find(value => String(value) === form.get(key)) ?? null;
      }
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
    const after = this.session.after;
    this.dialog.dataset.step = 'ratings';
    this.dialog.innerHTML = `<h2 id="checkout-title" tabindex="-1">산책을 마치며</h2>
      <p class="checkout-intro">지금 느끼는 만큼 골라주세요. 어느 질문이든 건너뛸 수 있어요.</p>
      <form>
        ${ratings.map(key => ratingQuestion(key, after[key])).join('')}
        <div class="checkout-actions">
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
