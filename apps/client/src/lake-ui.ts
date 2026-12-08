import './lake.css';
import { leafNoteLimit, readLeafNote } from './lake-activity.js';
import type { SessionState, WorryId, ZoneId } from '../../../shared/contracts.js';
import { content } from '../../../shared/runtime.js';
import type { GardenView } from './garden.js';

export class LakeUI {
  private entry = document.querySelector<HTMLButtonElement>('#lake-enter')!;
  private dialog = document.createElement('dialog');
  private listeners = new AbortController();
  private zone: ZoneId | null = null;
  private choices: HTMLFieldSetElement;
  private noteEditor: HTMLElement;
  private note: HTMLInputElement;
  private count: HTMLElement;
  private release: HTMLButtonElement;
  private skip: HTMLButtonElement;
  private again: HTMLButtonElement;
  private message: HTMLElement;

  constructor(
    private session: () => SessionState,
    private garden: () => GardenView,
    onCheckout: () => void,
    private onImpact: () => void,
    private onDialogChange: (open: boolean) => void,
  ) {
    this.dialog.id = 'lake-dialog';
    this.dialog.setAttribute('aria-labelledby', 'lake-title');
    this.dialog.innerHTML = `
      <section class="lake-card">
        <div class="lake-heading"><h2 id="lake-title" tabindex="-1">나뭇잎 띄우기</h2><button type="button" id="lake-leave">산책으로 ↗</button></div>
        <div id="lake-sound-in-session"></div>
        <p id="lake-message" role="status"></p>
        <fieldset id="lake-choices"><legend class="sr-only">나뭇잎에 담을 고민</legend>
          ${content.worries.map(w => `<label><input type="radio" name="lake-worry" value="${w.id}"><span>${w.label}</span></label>`).join('')}
        </fieldset>
        <div id="lake-note-editor">
          <div class="lake-note-heading"><label for="lake-note">직접 쓰기</label><span id="lake-note-count"></span></div>
          <input id="lake-note" type="text" autocomplete="off" spellcheck="false" aria-describedby="lake-note-help" placeholder="내려놓고 싶은 말 한 줄">
          <small id="lake-note-help">내 화면에서만 보이는 글 · 최대 ${leafNoteLimit}자</small>
        </div>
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
    this.noteEditor = find('#lake-note-editor'); this.note = find('#lake-note'); this.count = find('#lake-note-count');
    this.release = find('#lake-release'); this.skip = find('#lake-skip'); this.again = find('#lake-again');
    const options = { signal: this.listeners.signal };
    this.entry.addEventListener('click', () => this.open(), options);
    find('#lake-leave').addEventListener('click', () => this.close(), options);
    find('#lake-checkout').addEventListener('click', () => { this.close(); onCheckout(); }, options);
    this.dialog.addEventListener('cancel', event => { event.preventDefault(); this.close(); }, options);
    this.choices.addEventListener('change', event => {
      if (!(event.target instanceof HTMLInputElement) || this.choices.disabled) return;
      this.note.value = '';
      this.session().worryId = event.target.value as WorryId;
      this.session().lake.status = 'selected'; this.render();
    }, options);
    this.note.addEventListener('input', event => this.updateNote(event instanceof InputEvent && event.isComposing), options);
    this.note.addEventListener('compositionend', () => this.updateNote(false), options);
    this.release.addEventListener('click', () => this.launch(), options);
    this.dialog.addEventListener('click', event => {
      if (event.target !== this.dialog || this.session().lake.status !== 'selected') return;
      if (this.garden().pickLakeLeaf(event.clientX,event.clientY)) this.launch();
    }, options);
    this.again.addEventListener('click', () => {
      this.garden().lake.cancelRelease(); this.garden().lake.showLeaf(true);
      this.note.value = ''; this.session().worryId = null; this.session().lake.status = 'idle'; this.render();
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

  open() {
    if (this.zone !== 'lake' || this.dialog.open) return;
    const s = this.session();
    if (s.lake.status === 'skipped') { s.lake.status = 'idle'; s.worryId = null; }
    this.garden().navigation.setEnabled(false);
    this.garden().setLakeFocus(true);
    this.garden().lake.showLeaf(s.lake.status !== 'completed');
    this.onDialogChange(true);
    this.dialog.showModal();
    this.render();
    this.dialog.querySelector<HTMLElement>('#lake-title')!.focus({ preventScroll: true });
  }

  private updateNote(composing: boolean) {
    if (!this.dialog.open || this.note.disabled) return;
    const note = readLeafNote(this.note.value);
    // Let the IME finish its composing character before applying the length limit.
    if (!composing && this.note.value !== note.draft) this.note.value = note.draft;
    const s = this.session();
    s.worryId = null;
    s.lake.status = note.label ? 'selected' : 'idle';
    this.render();
  }

  private launch() {
    const s = this.session();
    if (!this.dialog.open || s.lake.status !== 'selected') return;
    const started = this.garden().lake.playRelease(() => {
      s.lake.status = 'completed'; this.render();
    }, this.onImpact);
    if (started) {
      this.note.value = '';
      s.lake.status = 'animating'; this.render();
    }
  }

  private close(restoreNavigation = true) {
    const s = this.session();
    this.note.value = '';
    if (s.lake.status === 'animating' || s.lake.status === 'selected') s.lake.status = s.worryId ? 'selected' : 'idle';
    this.garden().setLakeFocus(false);
    this.dialog.close();
    this.onDialogChange(false);
    if (restoreNavigation) this.garden().navigation.setEnabled(true);
    this.render();
  }

  private render() {
    const s = this.session(), status = s.lake.status;
    const choosing = status === 'idle' || status === 'selected';
    this.dialog.dataset.status = status;
    this.choices.hidden = !choosing; this.choices.disabled = !choosing;
    for (const input of this.choices.querySelectorAll<HTMLInputElement>('input')) input.checked = input.value === s.worryId;
    const note = readLeafNote(this.note.value);
    this.noteEditor.hidden = !choosing; this.note.disabled = !choosing;
    this.count.textContent = `${note.length} / ${leafNoteLimit}`;
    if (this.dialog.open && choosing) {
      const preset = content.worries.find(w => w.id === s.worryId && w.id !== 'prefer_not_to_say');
      this.garden().lake.setLeafText(preset?.label ?? note.label);
    }
    this.release.hidden = !choosing; this.release.disabled = status !== 'selected';
    this.again.hidden = status !== 'completed'; this.skip.hidden = status === 'completed';
    this.entry.querySelector('#lake-entry-label')!.textContent = status === 'completed' ? '나뭇잎 다시 보기' : '나뭇잎 띄우기';
    const messages = {
      idle: '마음에 가까운 단어를 고르거나 직접 써보세요.',
      selected: '나뭇잎을 누르거나 물 위에 놓아주세요.',
      animating: '작은 물결을 따라 잎이 멀어지고 있어요.',
      completed: '나뭇잎이 물결 너머로 흘러갔어요.',
      skipped: '다시 들러 잎을 띄울 수 있어요.',
    };
    if (this.message.textContent !== messages[status]) this.message.textContent = messages[status];
  }

  reset() {
    if (this.dialog.open) this.close(false);
    this.note.value = ''; this.session().lake.status = 'idle'; this.session().worryId = null;
    this.zone = null; this.entry.hidden = true; this.render();
  }
  dispose() {
    if (this.dialog.open) this.close(false);
    this.listeners.abort(); this.dialog.remove();
  }
}
