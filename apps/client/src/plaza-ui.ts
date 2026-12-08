import './plaza.css';
import { content, settings } from '../../../shared/runtime.js';
import type {
  ConnectionStatus, GardenSnapshot, SupportMessageId, SupportReceived, SupportRequest, SupportStatus, ZoneId,
} from '../../../shared/contracts.js';
import type { GardenConnection } from './network.js';

const messages = new Map(content.supportMessages.map(message => [message.id, message.text]));
const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export const plazaMarkup = `
  <dialog class="plaza-dialog" id="plaza-dialog" aria-labelledby="plaza-title">
    <div class="plaza-heading"><h2 id="plaza-title">광장의 응원 편지</h2><button id="plaza-leave" type="button">산책으로 ↗</button></div>
    <p id="plaza-presence"></p>
    <fieldset class="plaza-messages" id="plaza-choices"><legend>건네고 싶은 한마디</legend>
      ${content.supportMessages.map(({ id, text }) => `<label><input type="radio" name="plaza-message" value="${id}"><span>${text}</span></label>`).join('')}
    </fieldset>
    <div class="plaza-actions">
      <button type="button" class="primary" id="plaza-send">응원 보내기</button>
      <button type="button" class="primary" id="plaza-system">정원의 응원 받기</button>
      <button type="button" id="plaza-retry" hidden>전송 결과 다시 확인</button>
    </div>
    <p id="plaza-feedback" role="status"></p>
    <div id="plaza-inbox"></div>
    <footer><button type="button" id="plaza-skip">건너뛰기</button><button type="button" id="plaza-checkout">산책 마치기</button></footer>
  </dialog>
  <div id="plaza-toast"><aside id="plaza-cards" aria-label="받은 응원" aria-live="polite" aria-relevant="additions"></aside></div>`;

export class PlazaUI {
  private dialog = byId<HTMLDialogElement>('plaza-dialog');
  private entry = byId<HTMLButtonElement>('plaza-enter');
  private cards = byId('plaza-cards');
  private choices = byId<HTMLFieldSetElement>('plaza-choices');
  private zone: ZoneId = 'entry';
  private connection: ConnectionStatus = 'offline';
  private peers = 0;
  private localInSnapshot = false;
  private busy = false;
  private cooling = false;
  private accepted = false;
  private retry: { request: SupportRequest; expires: number } | null = null;
  private generation = 0;
  private retryTimer = 0;
  private cooldownTimer = 0;
  private cardTimers = new Set<number>();
  private recent = new Map<string, number>();
  systemViewed = false;
  receivedSupport = false;

  constructor(
    private network: () => GardenConnection | null,
    private navigate: (enabled: boolean) => void,
    private onStatus: (status: SupportStatus) => void,
    onCheckout: () => void,
  ) {
    this.entry.addEventListener('click', () => {
      if (this.zone !== 'plaza' || this.dialog.open) return;
      this.navigate(false);
      byId('plaza-inbox').append(this.cards);
      this.render();
      this.dialog.showModal();
    });
    this.dialog.addEventListener('cancel', event => { event.preventDefault(); this.close(); });
    this.choices.addEventListener('change', () => { this.forgetRetry(); this.feedback(''); this.render(); });
    byId('plaza-leave').addEventListener('click', () => this.close());
    byId('plaza-send').addEventListener('click', () => {
      const input = this.choices.querySelector<HTMLInputElement>('input:checked');
      if (!input || !messages.has(input.value)) return;
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      const requestId = Array.from(bytes, byte => byte.toString(16).padStart(2,'0')).join('');
      void this.send({ request: { requestId, messageId: input.value as SupportMessageId },
        expires: Date.now() + settings.network.requestCacheTtlMs });
    });
    byId('plaza-retry').addEventListener('click', () => {
      if (this.retry && this.retry.expires > Date.now()) void this.send(this.retry);
    });
    byId('plaza-system').addEventListener('click', () => {
      this.systemViewed = true;
      const { text } = content.supportMessages[Math.floor(Math.random() * content.supportMessages.length)];
      this.showCard('정원이 건네는 응원', text, true);
    });
    byId('plaza-skip').addEventListener('click', () => {
      if (!this.busy && !this.accepted) this.onStatus('skipped');
      this.close();
    });
    byId('plaza-checkout').addEventListener('click', () => { this.close(); onCheckout(); });
  }

  close() {
    if (!this.dialog.open) return;
    this.dialog.close();
    byId('plaza-toast').append(this.cards);
    this.navigate(true);
  }

  setZone(zone: ZoneId) {
    if (zone === this.zone) return;
    this.zone = zone;
    this.entry.hidden = zone !== 'plaza';
    if (this.entry.hidden) {
      this.close(); this.clearCards();
    }
    this.render();
  }

  setConnection(status: ConnectionStatus) {
    if (status === this.connection) return;
    this.connection = status;
    if (status !== 'online') {
      this.peers = 0; this.localInSnapshot = false;
      if (this.busy || this.retry) {
        this.feedback('연결이 끊겨 이전 전송 결과를 확인할 수 없어요.');
        this.onStatus(this.accepted ? 'accepted' : 'failed');
      }
      this.generation++; this.busy = false;
      this.forgetRetry();
    }
    this.render();
  }

  snapshot(snapshot: GardenSnapshot, selfId: string) {
    const peers = snapshot.players.filter(player => player.id !== selfId && player.zone === 'plaza').length;
    const local = snapshot.players.some(player => player.id === selfId && player.zone === 'plaza');
    if (peers === this.peers && local === this.localInSnapshot) return;
    this.peers = peers; this.localInSnapshot = local; this.render();
  }

  receive(message: SupportReceived) {
    const text = messages.get(message.messageId);
    if (this.zone !== 'plaza' || !text) return;
    const now = Date.now();
    for (const [id, expires] of this.recent) if (expires <= now) this.recent.delete(id);
    const key = message.fromPlayerId + ':' + message.requestId;
    if (this.recent.has(key)) return;
    this.recent.set(key, now + settings.network.requestCacheTtlMs);
    this.receivedSupport = true;
    this.showCard(content.ui.visitorSupportLabel, text, false);
  }

  private showCard(label: string, text: string, system: boolean) {
    if (system) this.cards.querySelector('[data-support-card="system"]')?.remove();
    const card = document.createElement('div');
    card.dataset.supportCard = system ? 'system' : 'visitor';
    const author = document.createElement('strong'); author.textContent = label;
    const message = document.createElement('p'); message.textContent = text;
    card.append(author, message); this.cards.append(card);
    const timer = window.setTimeout(() => { card.remove(); this.cardTimers.delete(timer); }, settings.network.supportDisplayMs);
    this.cardTimers.add(timer);
  }

  private async send(attempt: { request: SupportRequest; expires: number }) {
    const net = this.network();
    if (!net || this.busy || this.connection !== 'online' || this.zone !== 'plaza') return;
    const generation = this.generation;
    this.busy = true; this.forgetRetry();
    this.feedback('광장에 응원을 보내고 있어요.');
    this.onStatus(this.accepted ? 'accepted' : 'sending');
    this.render();
    try {
      const ack = await net.sendSupport(attempt.request);
      if (generation !== this.generation) return;
      if (ack.ok) {
        this.accepted = true;
        this.feedback('광장의 방문자 ' + ack.recipientCount + '명에게 보낼 응원이 접수됐어요.');
        this.cooldown(settings.network.supportCooldownMs);
      } else {
        if (ack.code === 'RATE_LIMITED') this.cooldown(ack.retryAfterMs ?? settings.network.supportCooldownMs);
        const explanation = {
          NO_RECIPIENT: '함께 있던 방문자가 자리를 떠났어요. 정원의 응원을 받아보세요.',
          RATE_LIMITED: '잠시 뒤 다음 응원을 건넬 수 있어요.',
          OUTSIDE_PLAZA: '광장 안에서 다시 시도해주세요.',
          NOT_JOINED: '정원에 다시 연결된 뒤 보낼 수 있어요.',
          ROOM_FULL: content.ui.roomFull,
          INVALID_PAYLOAD: '응원 문구를 다시 골라주세요.',
        };
        this.feedback(explanation[ack.code]);
      }
    } catch {
      if (generation !== this.generation) return;
      this.feedback(content.ui.supportUnknown);
      const remaining = attempt.expires - Date.now();
      if (remaining > 0 && this.connection === 'online') {
        this.retry = attempt;
        this.retryTimer = window.setTimeout(() => {
          this.forgetRetry(); this.feedback('확인 시간이 지났어요. 새 응원을 선택할 수 있어요.'); this.render();
        }, remaining);
      }
    } finally {
      if (generation === this.generation) {
        this.busy = false; this.onStatus(this.accepted ? 'accepted' : 'failed'); this.render();
      }
    }
  }

  private feedback(text: string) { byId('plaza-feedback').textContent = text; }

  private cooldown(ms: number) {
    window.clearTimeout(this.cooldownTimer);
    this.cooling = true;
    this.cooldownTimer = window.setTimeout(() => { this.cooling = false; this.render(); }, ms);
  }

  private forgetRetry() { this.retry = null; window.clearTimeout(this.retryTimer); }

  private render() {
    const online = this.connection === 'online';
    const others = online && this.peers > 0;
    const waiting = online && !this.localInSnapshot;
    byId('plaza-presence').textContent = !online ? '지금은 개인 산책 중이에요. 정원이 준비한 응원을 받을 수 있어요.'
      : waiting ? '광장에 들어서고 있어요.'
      : others ? '함께 있는 방문자 ' + this.peers + '명에게 짧은 응원을 건네보세요.'
      : '지금은 광장에 혼자예요. 정원이 준비한 응원을 받아보세요.';
    this.choices.hidden = !others || waiting;
    this.choices.disabled = this.busy;
    const send = byId<HTMLButtonElement>('plaza-send');
    send.hidden = this.choices.hidden || !!this.retry;
    send.disabled = this.busy || this.cooling || !this.choices.querySelector('input:checked');
    byId('plaza-system').hidden = others || waiting;
    byId('plaza-retry').hidden = !this.retry || this.busy || !online;
    byId<HTMLButtonElement>('plaza-skip').disabled = this.busy;
  }

  private clearCards() {
    for (const timer of this.cardTimers) window.clearTimeout(timer);
    this.cardTimers.clear(); this.cards.replaceChildren();
  }

  reset() {
    this.close(); this.clearCards(); this.forgetRetry();
    window.clearTimeout(this.cooldownTimer); this.generation++;
    this.busy = false; this.cooling = false; this.accepted = false; this.systemViewed = false; this.receivedSupport = false;
    this.peers = 0; this.localInSnapshot = false; this.connection = 'offline'; this.recent.clear();
    this.zone = 'entry'; this.entry.hidden = true; this.feedback('');
    for (const input of this.choices.querySelectorAll<HTMLInputElement>('input')) input.checked = false;
    this.render();
  }
}
