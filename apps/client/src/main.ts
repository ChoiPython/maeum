import './style.css';
import { content, emotions, recommend, settings, zoneLabel } from '../../../shared/runtime.js';
import type { EmotionId, SessionState, ZoneId } from '../../../shared/contracts.js';
import { surveyQuestions } from '../../../shared/walk-survey.js';
import { readSurveyAnswers, surveyFields } from './survey-fields.js';
import { GardenSound } from './forest-sound.js';
import { ForestBreathing } from './forest-breathing.js';
import { GardenView } from './garden.js';
import { GardenConnection } from './network.js';
import { LakeUI } from './lake-ui.js';
import { PlazaUI, plazaMarkup } from './plaza-ui.js';
import { WalkCheckout } from './checkout.js';

const app = document.querySelector<HTMLDivElement>('#app')!;
const canvas = document.querySelector<HTMLCanvasElement>('#garden')!;
const breathing = new ForestBreathing();
const gardenSound = new GardenSound();
const initialSession = (): SessionState => ({
  emotionId: null, surveyEmotionId: null, worryId: null, before: {}, after: {}, encouragementSeed: Math.random(),
  visitedZones: [], breathing, lake: { status: 'idle' },
  support: { status: 'idle' }, muted: true, volume: settings.audio.defaultVolume,
});
let session = initialSession();
let entered = false;
let connection: GardenConnection | null = null;
let view: GardenView;

app.innerHTML = `
  <header class="topbar">
    <a class="brand" href="#" aria-label="마음정원 처음으로"><span class="brand-mark">✦</span><span>마음정원<small>MIND GARDEN</small></span></a>
    <div class="top-actions"><span class="connection" id="connection" role="status">혼자 둘러보는 정원</span><button id="finish-walk" type="button" aria-haspopup="dialog" hidden>산책 마치기</button><button class="text-button" id="reset">새로 시작</button></div>
  </header>
  <main class="garden-ui" hidden id="hud">
    <section class="location-card"><span class="eyebrow">지금 머무는 곳</span><h1 id="zone-name">시작의 정원</h1><p id="zone-description">마음이 가는 길을 천천히 걸어보세요.</p>
      <div id="forest-tools" hidden>
        <button class="forest-invite" type="button" id="forest-enter" aria-keyshortcuts="Space" aria-haspopup="dialog"><span id="forest-entry-label">햇살꽃 피우기 · 60초</span> <kbd>Space</kbd></button>
      </div>
      <button class="forest-invite" type="button" id="lake-enter" aria-keyshortcuts="Space" aria-haspopup="dialog" hidden><span id="lake-entry-label">나뭇잎 띄우기</span> <kbd>Space</kbd></button>
      <div id="garden-sound-in-world" hidden></div>
      <button class="forest-invite" type="button" id="plaza-enter" aria-haspopup="dialog" hidden>광장 응원</button></section>
    <aside id="garden-panel" class="side-panel" aria-label="정원 안내">
      <section class="recommendation"><span class="eyebrow" id="recommendation-label">오늘의 작은 산책</span><h2 id="recommendation-title">마음이 가는 곳으로</h2><p id="recommendation-text">세 공간을 자유롭게 둘러보세요.</p><button class="text-button" id="change-emotion">감정 다시 선택</button></section>
      <section class="map-section"><div class="section-title"><h2>정원 지도</h2><span>길을 골라보세요</span></div>
        <div class="mini-map" aria-label="정원 구역 지도">
          <div class="map-path"></div>
          <button class="map-zone forest" data-destination="forest" aria-label="호흡의 숲 길 안내">♧<span>호흡의 숲</span></button>
          <button class="map-zone lake" data-destination="lake" aria-label="비움의 호수 길 안내">≈<span>비움의 호수</span></button>
          <button class="map-zone plaza" data-destination="plaza" aria-label="연결의 광장 길 안내">✦<span>연결의 광장</span></button>
          <span class="map-player" id="map-player" aria-label="내 위치"></span>
        </div>
        <p id="destination" class="map-caption" aria-live="polite">산책길을 따라 자유롭게 이동해보세요.</p>
      </section>
    </aside>
    <footer class="control-guide" aria-label="산책 조작">
      <span><kbd>WASD</kbd> 이동 · <kbd>Shift</kbd> 달리기</span>
      <span id="look-guide">방향키 이동 · 휠 확대</span>
      <button id="perspective" type="button" aria-label="1인칭 시점" aria-pressed="false" aria-keyshortcuts="V"><kbd>V</kbd> 1인칭</button>
      <button id="panel-toggle" type="button" aria-controls="garden-panel" aria-expanded="true">안내 접기</button>
    </footer>
  </main>
  <dialog class="welcome-dialog" id="welcome" aria-labelledby="welcome-title">
    <span class="eyebrow">A LITTLE PAUSE, JUST FOR YOU</span><div class="welcome-symbol">✦</div>
    <h1 id="welcome-title">지금의 마음으로,<br>잠시 쉬어가는 정원</h1>
    <p>서두르지 않아도 괜찮아요.<br>작은 산책에서 나만의 여유를 찾아보세요.</p>
    <div class="welcome-pills"><span>세 개의 작은 공간</span><span>나에게 맞는 산책</span><span>편안한 속도로</span></div>
    <button class="primary" id="start">정원에 들어가기 <span>↗</span></button>
    <div id="forest-sound-at-start">
      <div id="forest-sound-controls" class="forest-sound-controls">
        <button type="button" id="forest-sound-toggle" aria-pressed="false">자연 소리 켜기</button>
        <label id="forest-volume-label" hidden>음량 <input type="range" id="forest-volume" min="0" max="100" step="1" value="${Math.round(gardenSound.volume * 100)}"></label>
        <span id="sound-feedback" role="status"></span>
      </div>
    </div>
    <small class="purpose">${content.ui.purpose}<br>모든 활동은 건너뛰거나 종료할 수 있어요.</small>
  </dialog>
  <dialog class="checkin-dialog" id="checkin" aria-labelledby="checkin-title">
    <span class="eyebrow" id="checkin-eyebrow">산책 전 · 마음 고르기</span>
    <h1 id="checkin-title" tabindex="-1">지금, 어떤 마음인가요?</h1>
    <p id="checkin-detail">가장 가까운 마음을 하나 골라주세요.</p>
    <form id="checkin-form">
      <div id="checkin-emotions">
        <fieldset class="emotion-options"><legend class="sr-only">현재 감정</legend>
          ${emotions.map((emotion, index) => `<label class="emotion-option"><input type="radio" name="emotion" value="${emotion.id}" /><span class="emotion-icon" aria-hidden="true">${['◌', '≈', '✦', '☾', '♧'][index]}</span><span>${emotion.label}</span><span class="selection-dot"></span></label>`).join('')}
          <label class="emotion-option" id="checkin-no-recommendation" hidden><input type="radio" name="emotion" value=""><span>추천 없이 자유롭게 걸을래요</span><span class="selection-dot"></span></label>
        </fieldset>
        <button class="primary" id="checkin-next" type="submit">산책 전 질문 보기</button>
        <button class="skip" type="button" id="skip">선택 없이 둘러보기</button>
      </div>
      <div id="checkin-survey" hidden>
        <div id="checkin-questions"></div>
        <button class="primary" id="checkin-begin" type="submit">산책 시작하기 <span aria-hidden="true">↗</span></button>
        <div class="checkin-alternatives">
          <button type="button" id="checkin-back">마음 다시 고르기</button>
          <button type="button" id="checkin-skip-survey">설문 건너뛰기</button>
        </div>
      </div>
    </form>
  </dialog>
  <dialog id="forest-dialog" class="forest-dialog" aria-labelledby="forest-title">
    <div class="forest-heading"><h2 id="forest-title" tabindex="-1">햇살꽃 피우기</h2><div class="forest-exits"><button type="button" id="forest-leave">산책으로</button><button type="button" id="forest-finish">산책 마치기</button></div></div>
    <div class="forest-cue"><span class="breath-seed" aria-hidden="true"></span><strong id="forest-cue" role="status"></strong><time id="forest-time"></time></div>
    <progress id="forest-progress" aria-label="햇살꽃 호흡 진행" max="60" value="0"></progress>
    <p id="forest-hint" aria-live="polite">빛이 오가는 동안 편한 속도로 숨을 쉬어보세요.</p>
    <div id="forest-sound-in-session"></div>
    <div class="forest-actions"><button type="button" id="forest-offer">햇살 건네기</button><button type="button" id="forest-play">잠시 멈춤</button><button type="button" id="forest-restart">처음부터</button><button type="button" id="forest-skip">건너뛰기</button></div>
  </dialog>
  ${plazaMarkup}
  <div class="notice" id="notice" role="status" hidden></div>`;

const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const welcome = get<HTMLDialogElement>('welcome');
const checkin = get<HTMLDialogElement>('checkin');
const showNotice = (message: string) => { get('notice').textContent = message; get('notice').hidden = false; };
const descriptions: Record<ZoneId, string> = {
  entry: '마음이 가는 길을 천천히 걸어보세요.', path: '조금 천천히, 나의 속도로 걸어요.',
  forest: '숲 한가운데 작은 꽃봉오리가 빛나고 있어요.',
  lake: '나뭇잎 한 장에 마음을 담아 물 위에 놓아보세요.',
  plaza: '이곳에 머무는 방문자에게 응원 한마디를 건네보세요.',
};
const forestDialog = get<HTMLDialogElement>('forest-dialog');
const forestEntry = get<HTMLButtonElement>('forest-enter');
const soundControls = get('forest-sound-controls');
const soundToggle = get<HTMLButtonElement>('forest-sound-toggle');
const volumeSlider = get<HTMLInputElement>('forest-volume');
let lastZone: ZoneId | null = null;
function placeSoundControls(id: string) {
  get(id).append(soundControls);
  updateSoundControls();
}
function syncSoundZone() {
  const soundZone = lastZone === 'lake' || lastZone === 'forest' ? lastZone : null;
  gardenSound.setZone(entered && !checkin.open && !checkout.isOpen ? soundZone : null);
  get('garden-sound-in-world').hidden = soundZone === null;
  updateSoundControls();
}
function updateSoundControls() {
  session.muted = !gardenSound.enabled;
  session.volume = gardenSound.volume;
  soundToggle.setAttribute('aria-pressed', String(gardenSound.enabled));
  const name = entered && lastZone === 'lake' ? '호숫가 소리' : entered && lastZone === 'forest' ? '숲소리' : '자연 소리';
  soundToggle.textContent = name + (gardenSound.enabled ? ' 끄기' : ' 켜기');
  get('forest-volume-label').hidden = !gardenSound.enabled;
  volumeSlider.value = String(Math.round(gardenSound.volume * 100));
  volumeSlider.setAttribute('aria-valuetext', volumeSlider.value + '%');
}
let soundToggleRequest = 0;
soundToggle.addEventListener('click', async (event) => {
  const request = ++soundToggleRequest;
  const enable = !gardenSound.enabled;
  const currentSession = session;
  const success = await gardenSound.setEnabled(enable);
  if (session !== currentSession || request !== soundToggleRequest) return;
  updateSoundControls();
  get('sound-feedback').textContent = enable && !success ? '소리를 재생할 수 없어요. 다시 눌러주세요.' : '';
  if (event.detail && document.activeElement === soundToggle && !document.querySelector('dialog[open]')) canvas.focus();
});
volumeSlider.addEventListener('input', () => {
  gardenSound.setVolume(volumeSlider.valueAsNumber / 100);
  updateSoundControls();
});
const durationSec = settings.activities.breathingDurationMs / 1000;
get<HTMLProgressElement>('forest-progress').max = durationSec;
let lastForestFrame = '';
const lakeUI = new LakeUI(() => session, () => view, openCheckout, () => gardenSound.playLakePlop(),
  open => placeSoundControls(open ? 'lake-sound-in-session' : 'garden-sound-in-world'));
const plaza = new PlazaUI(() => connection, enabled => view.navigation.setEnabled(enabled),
  status => { session.support.status = status; }, openCheckout);
const checkout = new WalkCheckout({
  onReturn: () => {
    view.navigation.setEnabled(true);
    syncSoundZone();
  },
  onFinish: () => resetWalk(false),
  onRestart: () => resetWalk(true),
});
function openCheckout() {
  if (!entered || checkout.isOpen) return;
  if (forestDialog.open) leaveForest();
  view.navigation.setEnabled(false);
  gardenSound.setZone(null);
  checkout.open(session, plaza.systemViewed, plaza.receivedSupport);
}
get('finish-walk').addEventListener('click', openCheckout);
get('forest-finish').addEventListener('click', openCheckout);

function updateForestPanel() {
  const status = breathing.status;
  const seconds = Math.floor(breathing.elapsedMs / 1000);
  const inhale = breathing.phase < .5;
  const journey = breathing.lightJourney;
  const gift = journey === null ? '' : journey < .72 ? '숲의 햇살이 꽃을 향해 모여요.' : '건넨 햇살이 꽃잎에 닿았어요.';
  const key = [status, seconds, inhale, gift].join('/');
  if (key === lastForestFrame) return;
  lastForestFrame = key;
  get('forest-entry-label').textContent = status === 'completed' ? '피어난 꽃 보기' : status === 'paused' ? '햇살꽃 이어 피우기' : '햇살꽃 피우기 · 60초';
  const cue = status === 'completed' ? '햇살꽃이 피었어요' : status === 'paused' ? '잠시 쉬는 중' : inhale ? '천천히 들이쉬어요' : '가볍게 내쉬어요';
  if (get('forest-cue').textContent !== cue) get('forest-cue').textContent = cue;
  get('forest-time').textContent = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') + ' / 1:00';
  get<HTMLProgressElement>('forest-progress').value = seconds;
  get('forest-offer').hidden = status !== 'running';
  get<HTMLButtonElement>('forest-offer').setAttribute('aria-disabled', String(journey !== null));
  get('forest-play').hidden = status === 'completed';
  get('forest-play').textContent = status === 'paused' ? '이어 하기' : '잠시 멈춤';
  get('forest-skip').hidden = status === 'completed';
  const hint = status === 'completed' ? content.ui.breathingComplete : status === 'paused' ? '준비되면 쉬던 곳부터 이어갈 수 있어요.' : gift || '편한 속도로 쉬어보세요. 꽃에 햇살을 건네도 좋아요.';
  if (get('forest-hint').textContent !== hint) get('forest-hint').textContent = hint;
  forestDialog.dataset.status = status;
  forestDialog.dataset.phase = inhale ? 'inhale' : 'exhale';
}

function leaveForest() {
  breathing.pause(performance.now());
  if (forestDialog.open) forestDialog.close();
  placeSoundControls('garden-sound-in-world');
  view.setForestFocus(false);
  view.navigation.setEnabled(entered && !checkin.open);
  updateForestPanel();
}

function startForest() {
  if (!entered || lastZone !== 'forest' || document.hidden || document.querySelector('dialog[open]')) return;
  if (breathing.status === 'paused') breathing.resume(performance.now());
  else if (breathing.status !== 'completed') breathing.start(performance.now());
  view.navigation.setEnabled(false);
  view.setForestFocus(true);
  updateForestPanel();
  placeSoundControls('forest-sound-in-session');
  forestDialog.showModal();
  get('forest-title').focus({ preventScroll: true });
}
forestEntry.addEventListener('click', startForest);
window.addEventListener('keydown', (event) => {
  if (event.code !== 'Space' || event.repeat || event.defaultPrevented || event.isComposing ||
      event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (event.target !== canvas && event.target !== document.body) return;
  if (!entered || document.hidden || document.querySelector('dialog[open]')) return;
  if (lastZone !== 'forest' && lastZone !== 'lake') return;
  event.preventDefault();
  if (lastZone === 'lake') lakeUI.open();
  else startForest();
});
get('forest-leave').addEventListener('click', leaveForest);
forestDialog.addEventListener('cancel', (event) => { event.preventDefault(); leaveForest(); });
get('forest-offer').addEventListener('click', () => { breathing.offerLight(); updateForestPanel(); });
get('forest-play').addEventListener('click', () => {
  if (breathing.status === 'paused') breathing.resume(performance.now());
  else breathing.pause(performance.now());
  updateForestPanel();
});
get('forest-restart').addEventListener('click', () => { breathing.start(performance.now()); updateForestPanel(); });
get('forest-skip').addEventListener('click', () => { breathing.skip(performance.now()); leaveForest(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden && forestDialog.open) { breathing.pause(performance.now()); updateForestPanel(); }
});
try {
  view = new GardenView(canvas, breathing, (position, zone) => {
    if (forestDialog.open) {
      if (zone !== 'forest') leaveForest();
      else { breathing.advance(performance.now()); updateForestPanel(); }
    }
    connection?.move(position);
    get('map-player').style.left = `${(position.x + 25) * 2}%`;
    get('map-player').style.top = `${(position.z + 25) * 2}%`;
    get('map-player').style.rotate = `${Math.PI - position.yaw}rad`;
    if (zone !== lastZone) {
      lastZone = zone;
      lakeUI.setZone(zone);
      plaza.setZone(zone);
      get('forest-tools').hidden = zone !== 'forest';
      syncSoundZone();
      get('zone-name').textContent = zoneLabel(zone); get('zone-description').textContent = descriptions[zone];
      if (['forest', 'lake', 'plaza'].includes(zone) && !session.visitedZones.includes(zone as 'forest' | 'lake' | 'plaza')) session.visitedZones.push(zone as 'forest' | 'lake' | 'plaza');
    }
  }, (ready) => { if (!ready) showNotice('일부 정원 모델을 불러오지 못했어요. 기본 모양으로 산책을 계속할 수 있어요.'); }, (firstPerson) => {
    get('perspective').setAttribute('aria-pressed', String(firstPerson));
    get('look-guide').textContent = firstPerson ? '드래그로 둘러보기 · ← → 회전' : '방향키 이동 · 휠 확대';
  });
} catch {
  get<HTMLButtonElement>('start').disabled = true;
  showNotice('3D 정원을 표시하지 못했어요. Chrome·Edge의 그래픽 가속과 WebGL 지원을 확인해주세요.');
}

function updateRecommendation() {
  const result = recommend(session.emotionId);
  get('recommendation-label').textContent = result ? result.label : '오늘의 작은 산책';
  get('recommendation-title').textContent = result?.recommendedZone ? zoneLabel(result.recommendedZone) : '마음이 가는 곳으로';
  get('recommendation-text').textContent = result?.guidance ?? '세 공간을 자유롭게 둘러보세요.';
  showDirections(result?.recommendedZone ?? null);
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-destination]')) {
    button.classList.toggle('recommended', button.dataset.destination === result?.recommendedZone);
  }
}
function enterGarden() {
  if (!view) { showNotice('3D 정원을 표시하지 못했어요. 그래픽 가속과 WebGL 지원을 확인해주세요.'); return; }
  if (checkin.open) { checkin.close(); clearCheckinDraft(); }
  if (welcome.open) welcome.close();
  get('hud').hidden = false; get('finish-walk').hidden = false; updateRecommendation();
  if (!entered) {
    entered = true;
    connection = new GardenConnection((status, count) => {
      plaza.setConnection(status);
      get('connection').dataset.status = status;
      get('connection').textContent = status === 'online' ? `함께 걷는 ${count}명` : status === 'connecting' ? '정원 연결 중' : status === 'full' ? '정원이 가득 찼어요 · 개인 산책' : '연결 끊김 · 개인 산책 가능';
    }, (snapshot, selfId) => {
      view.snapshot(snapshot, selfId);
      plaza.snapshot(snapshot, selfId);
    }, () => view.navigation.respawn(), message => plaza.receive(message));
  }
  placeSoundControls('garden-sound-in-world');
  syncSoundZone();
  view.navigation.setEnabled(true);
}
function showGardenPanel(visible: boolean) {
  get('garden-panel').hidden = !visible;
  get('panel-toggle').setAttribute('aria-expanded', String(visible));
  get('panel-toggle').textContent = visible ? '안내 접기' : '안내 펼치기';
}
get('perspective').addEventListener('click', () => view.navigation.togglePerspective());
get('panel-toggle').addEventListener('click', () => showGardenPanel(get('garden-panel').hidden));
const checkinForm = get<HTMLFormElement>('checkin-form');
const questionContainer = get('checkin-questions');
let draftSurveyEmotion: EmotionId | null | undefined;

function selectedEmotion(): EmotionId | null {
  return (checkinForm.querySelector<HTMLInputElement>('input[name="emotion"]:checked')?.value || null) as EmotionId | null;
}

function clearCheckinDraft() {
  checkinForm.reset();
  questionContainer.replaceChildren();
  draftSurveyEmotion = undefined;
}

function showCheckinStep(step: 'emotion' | 'survey') {
  const survey = step === 'survey';
  checkin.dataset.step = step;
  get('checkin-emotions').hidden = survey;
  get('checkin-survey').hidden = !survey;
  const emotion = selectedEmotion();
  if (survey && emotion !== draftSurveyEmotion) {
    questionContainer.innerHTML = surveyFields(surveyQuestions(emotion, 'before'), {}, 'before');
    draftSurveyEmotion = emotion;
  }
  get('checkin-eyebrow').textContent = entered ? '산책길 다시 고르기' : survey ? '산책 전 · 마음 살피기' : '산책 전 · 마음 고르기';
  get('checkin-title').textContent = survey ? emotions.find(option => option.id === emotion)?.label ?? '지금의 마음을 살펴볼까요?' : '지금, 어떤 마음인가요?';
  get('checkin-detail').textContent = entered ? '지금 고른 마음에 맞춰 산책길을 추천해요.' : survey
    ? '지금의 마음과 이번 산책에서 바라는 것을 떠올려 보세요. 답하고 싶은 문항만 골라도 돼요.' : '가장 가까운 마음을 골라주세요. 고르지 않으면 기본 질문으로 이어져요.';
  get('checkin-no-recommendation').hidden = !entered;
  get('checkin-next').textContent = entered ? '이 마음으로 산책 계속하기' : '산책 전 질문 보기';
  get('skip').textContent = entered ? '취소하고 돌아가기' : '선택 없이 둘러보기';
  checkin.scrollTop = 0;
  if (checkin.open) get('checkin-title').focus({ preventScroll: true });
}

function openCheckin() {
  gardenSound.setZone(null);
  view?.navigation.setEnabled(false);
  clearCheckinDraft();
  for (const input of checkinForm.querySelectorAll<HTMLInputElement>('input[name="emotion"]')) {
    input.checked = entered && input.value === (session.emotionId ?? '');
  }
  showCheckinStep('emotion');
  checkin.showModal();
  get('checkin-title').focus({ preventScroll: true });
}

function startSurveyWalk(withAnswers: boolean) {
  session.emotionId = selectedEmotion();
  session.surveyEmotionId = session.emotionId;
  session.before = withAnswers ? readSurveyAnswers(questionContainer) : {};
  enterGarden();
}

get('start').addEventListener('click', () => { welcome.close(); openCheckin(); });
get('change-emotion').addEventListener('click', openCheckin);
get('checkin-back').addEventListener('click', () => showCheckinStep('emotion'));
get('checkin-skip-survey').addEventListener('click', () => startSurveyWalk(false));
checkinForm.addEventListener('submit', (event) => {
  event.preventDefault();
  if (entered) {
    session.emotionId = selectedEmotion();
    enterGarden();
  } else if (checkin.dataset.step === 'survey') {
    startSurveyWalk(true);
  } else {
    showCheckinStep('survey');
  }
});
get('skip').addEventListener('click', () => {
  if (!entered) { session.emotionId = null; session.surveyEmotionId = null; session.before = {}; }
  enterGarden();
});
checkin.addEventListener('cancel', (event) => {
  event.preventDefault();
  if (checkin.dataset.step === 'survey') showCheckinStep('emotion');
  else get('skip').click();
});
welcome.addEventListener('cancel', (event) => { event.preventDefault(); enterGarden(); });
function resetWalk(startAgain: boolean) {
  if (forestDialog.open) leaveForest();
  lakeUI.reset();
  plaza.reset();
  checkout.close();
  breathing.reset(); updateForestPanel();
  connection?.dispose(); connection = null; entered = false; session = initialSession();
  gardenSound.reset();
  get('sound-feedback').textContent = '';
  placeSoundControls('forest-sound-at-start');
  view?.snapshot({ players: [], serverTimeMs: Date.now() }, ''); view?.navigation.setEnabled(false);
  view?.navigation.reset(); showGardenPanel(true); lastZone = null;
  get('finish-walk').hidden = true; delete get('connection').dataset.status;
  get('hud').hidden = true; get('connection').textContent = '혼자 둘러보는 정원';
  clearCheckinDraft();
  if (startAgain) openCheckin();
  else if (!welcome.open) welcome.showModal();
}
get('reset').addEventListener('click', () => resetWalk(false));
get('app')?.querySelector('.brand')?.addEventListener('click', (event) => { event.preventDefault(); get('reset').click(); });
const directions = {
  forest: '지도 왼쪽 위, 광장을 지나 나무가 모인 숲으로 가세요.',
  lake: '지도 오른쪽 위, 광장의 오른쪽 길을 따라 물가로 가세요.',
  plaza: '지도 가운데, 입구 앞 두 벤치가 놓인 광장으로 가세요.',
};
function showDirections(zone: keyof typeof directions | null) {
  get('destination').textContent = zone ? directions[zone] : '지도에서 가고 싶은 장소를 선택하세요.';
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-destination]')) {
    button.setAttribute('aria-pressed', String(button.dataset.destination === zone));
  }
}
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-destination]')) {
  button.addEventListener('click', () => showDirections(button.dataset.destination as keyof typeof directions));
}
window.addEventListener('beforeunload', () => { connection?.dispose(); lakeUI.dispose(); gardenSound.dispose(); view?.dispose(); });
welcome.showModal();
