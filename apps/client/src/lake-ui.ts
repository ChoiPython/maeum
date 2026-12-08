import './lake.css';
import type { SessionState, WorryId, ZoneId } from '../../../shared/contracts.js';
import { content } from '../../../shared/runtime.js';
import type { GardenView } from './garden.js';

export class LakeUI {
  private entry = document.querySelector<HTMLButtonElement>('#lake-enter')!;
  private dialog = document.createElement('dialog');
  private listeners = new AbortController();
  private zone: ZoneId | null = null;
  private choices: HTMLFieldSetElement;
  private release: HTMLButtonElement;
  private skip: HTMLButtonElement;
  private again: HTMLButtonElement;
  private message: HTMLElement;

  constructor(private session: () => SessionState, private garden: () => GardenView, onCheckout: () => void) {
    this.dialog.id = 'lake-dialog';
    this.dialog.setAttribute('aria-labelledby', 'lake-title');
    this.dialog.innerHTML = `
      <section class="lake-card">
        <div class="lake-heading"><h2 id="lake-title">나뭇잎 띄우기</h2><button type="button" id="lake-leave">산책으로 ↗</button></div>
        <p id="lake-message" role="status"></p>
        <fieldset id="lake-choices"><legend class="sr-only">나뭇잎에 담을 고민</legend>
          ${content.worries.map(w => `<label><input type="radio" name="lake-worry" value="${w.id}"><span>${w.label}</span></label>`).join('')}
        </fieldset>
        <div class="lake-actions">
          <button type="button" class="lake-primary" id="lake-release">물 위에 놓아주기</button>
          <button type="button" class="lake-primary" id="lake-again">다른 잎 띄우기</button>
          <button type="button" id="lake-skip">건너뛰기</button>
          <button type="button" id="lake-checkout">산책 마치기</button>
        </div>
      </section>`;
    document.body.append(this.dialog);
    const find = <T extends HTMLElement>(selector: string) => this.dialog.querySelector<T>(selector)!;
    this.choices = find('#lake-choices'); this.message = find('#lake-message');
    this.release = find('#lake-release'); this.skip = find('#lake-skip'); this.again = find('#lake-again');
    const options = { signal: this.listeners.signal };
    this.entry.addEventListener('click', () => this.open(), options);
    find('#lake-leave').addEventListener('click', () => this.close(), options);
    find('#lake-checkout').addEventListener('click', () => { this.close(); onCheckout(); }, options);
    this.dialog.addEventListener('cancel', event => { event.preventDefault(); this.close(); }, options);
    this.choices.addEventListener('change', event => {
      if (!(event.target instanceof HTMLInputElement) || this.choices.disabled) return;
      this.session().worryId = event.target.value as WorryId;
      this.session().lake.status = 'selected'; this.render();
    }, options);
    this.release.addEventListener('click', () => this.launch(), options);
    this.dialog.addEventListener('click', event => {
      if (event.target !== this.dialog || this.session().lake.status !== 'selected') return;
      if (this.garden().pickLakeLeaf(event.clientX,event.clientY)) this.launch();
    }, options);
    this.again.addEventListener('click', () => {
      this.garden().lake.cancelRelease(); this.garden().lake.showLeaf(true);
      this.session().worryId = null; this.session().lake.status = 'idle'; this.render();
      this.choices.querySelector('input')?.focus();
    }, options);
    this.skip.addEventListener('click', () => {
      this.session().lake.status = 'skipped'; this.session().worryId = null; this.close();
    }, options);
    document.addEventListener('visibilitychange', () => {
      if (!this.dialog.open) return;
      if (document.hidden) this.garden().lake.pause();
      else this.garden().lake.resume();
    }, options);
  }

  setZone(zone: ZoneId) {
    if (this.zone === zone) return;
    this.zone = zone; this.entry.hidden = zone !== 'lake';
    if (this.dialog.open && zone !== 'lake') this.close();
  }

  private open() {
    if (this.zone !== 'lake' || this.dialog.open) return;
    const s = this.session();
    if (s.lake.status === 'skipped') { s.lake.status = 'idle'; s.worryId = null; }
    this.garden().navigation.setEnabled(false);
    this.garden().setLakeFocus(true);
    this.garden().lake.showLeaf(s.lake.status !== 'completed');
    this.render(); this.dialog.showModal();
  }

  private launch() {
    const s = this.session();
    if (!this.dialog.open || s.lake.status !== 'selected' || !s.worryId) return;
    const started = this.garden().lake.playRelease(() => {
      s.lake.status = 'completed'; this.render();
    });
    if (started) { s.lake.status = 'animating'; this.render(); }
  }

  private close(restoreNavigation = true) {
    const s = this.session();
    if (s.lake.status === 'animating') s.lake.status = 'selected';
    this.garden().setLakeFocus(false);
    this.dialog.close();
    if (restoreNavigation) this.garden().navigation.setEnabled(true);
    this.render();
  }

  private render() {
    const s = this.session(), status = s.lake.status;
    const choosing = status === 'idle' || status === 'selected';
    this.dialog.dataset.status = status;
    this.choices.hidden = !choosing; this.choices.disabled = !choosing;
    for (const input of this.choices.querySelectorAll<HTMLInputElement>('input')) input.checked = input.value === s.worryId;
    this.release.hidden = !choosing; this.release.disabled = status !== 'selected';
    this.again.hidden = status !== 'completed'; this.skip.hidden = status === 'completed';
    this.entry.textContent = status === 'completed' ? '나뭇잎 다시 보기' : '나뭇잎 띄우기';
    const messages = {
      idle: '내려놓고 싶은 마음을 하나 골라보세요.',
      selected: '나뭇잎을 누르거나 물 위에 놓아주세요.',
      animating: '작은 물결을 따라 잎이 멀어지고 있어요.',
      completed: '나뭇잎이 물결 너머로 흘러갔어요.',
      skipped: '다시 들러 잎을 띄울 수 있어요.',
    };
    this.message.textContent = messages[status];
  }

  reset() {
    if (this.dialog.open) this.close(false);
    this.session().lake.status = 'idle'; this.session().worryId = null;
    this.zone = null; this.entry.hidden = true; this.render();
  }
  dispose() {
    if (this.dialog.open) this.close(false);
    this.listeners.abort(); this.dialog.remove();
  }
}
