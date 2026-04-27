const State = Object.freeze({
  SETUP: 'setup',
  DRAWING: 'drawing',
  LOADING: 'loading',
  RESULT: 'result',
});

const ResultPhase = Object.freeze({
  CHOOSE: 'choose', // 성공/실패 판정 대기
  DONE: 'done',     // 판정 완료, 이미지 + 다시 시작 노출
  ERROR: 'error',   // 추론 실패 또는 빈 캔버스. 다시 시작만 노출
});

const Tool = Object.freeze({
  PEN: 'pen',
  ERASER: 'eraser',
});

const Judgement = Object.freeze({
  SUCCESS: 'success',
  FAIL: 'fail',
});

const TOOL_CONFIG = {
  [Tool.PEN]: { color: '#000000', width: 3 },
  [Tool.ERASER]: { color: '#ffffff', width: 24 },
};

const RESULT_IMAGES = Object.freeze({
  [Judgement.SUCCESS]: '/img/good.jpg', // 성공 도장
  [Judgement.FAIL]: '/img/fail.png',    // 우는 이모지
});

const startPanel = document.getElementById('start-panel');
const loadingPanel = document.getElementById('loading-panel');
const resultPanel = document.getElementById('result-panel');
const timeButtons = document.querySelectorAll('.time-btn');
const confirmBtn = document.getElementById('confirm-btn');
const progressBar = document.getElementById('progress-bar');
const progressFill = document.getElementById('progress-fill');
const penToolsEl = document.getElementById('pen-tools');
const penBtn = document.getElementById('pen-btn');
const eraserBtn = document.getElementById('eraser-btn');
const clearBtn = document.getElementById('clear-btn');
const canvas = document.getElementById('canvas');
const statusEl = document.getElementById('status');
const resultText = document.getElementById('result-text');
const resultJudge = document.getElementById('result-judge');
const resultFeedback = document.getElementById('result-feedback');
const resultImage = document.getElementById('result-image');
const successBtn = document.getElementById('success-btn');
const failBtn = document.getElementById('fail-btn');
const restartBtn = document.getElementById('restart-btn');
const ctx = canvas.getContext('2d');

const game = {
  state: State.SETUP,
  resultPhase: ResultPhase.CHOOSE,
  selectedTime: 90,
  endsAt: 0,
  timerId: null,
  isStroking: false,
  tool: Tool.PEN,
};

// ---------- 캔버스 ----------
function clearCanvasWhite() {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}

function isCanvasEmpty() {
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] < 250 || data[i + 1] < 250 || data[i + 2] < 250) return false;
  }
  return true;
}

function setupPen() {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  applyTool();
}

function applyTool() {
  const cfg = TOOL_CONFIG[game.tool];
  ctx.strokeStyle = cfg.color;
  ctx.lineWidth = cfg.width;
}

function setTool(tool) {
  game.tool = tool;
  applyTool();
  penBtn.classList.toggle('is-active', tool === Tool.PEN);
  eraserBtn.classList.toggle('is-active', tool === Tool.ERASER);
}

function getCanvasPoint(evt) {
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  return {
    x: (evt.clientX - rect.left) * scaleX,
    y: (evt.clientY - rect.top) * scaleY,
  };
}

function endStroke(pointerId) {
  if (!game.isStroking) return;
  game.isStroking = false;
  if (pointerId !== undefined) {
    try { canvas.releasePointerCapture(pointerId); } catch (_) {}
  }
  ctx.closePath();
}

function onPointerDown(evt) {
  if (game.state !== State.DRAWING) return;
  evt.preventDefault();
  game.isStroking = true;
  try { canvas.setPointerCapture(evt.pointerId); } catch (_) {}
  const { x, y } = getCanvasPoint(evt);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + 0.01, y + 0.01);
  ctx.stroke();
}

function onPointerMove(evt) {
  if (!game.isStroking || game.state !== State.DRAWING) return;
  evt.preventDefault();
  const { x, y } = getCanvasPoint(evt);
  ctx.lineTo(x, y);
  ctx.stroke();
}

function onPointerUp(evt) {
  endStroke(evt.pointerId);
}

// ---------- 상태 머신 ----------
function setState(next) {
  game.state = next;
  render();
}

function render() {
  const s = game.state;
  startPanel.classList.toggle('is-hidden', s !== State.SETUP);
  loadingPanel.classList.toggle('is-hidden', s !== State.LOADING);
  resultPanel.classList.toggle('is-hidden', s !== State.RESULT);
  progressBar.classList.toggle('is-hidden', s !== State.DRAWING);
  canvas.classList.toggle('is-disabled', s !== State.DRAWING);
  penBtn.disabled = s !== State.DRAWING;
  eraserBtn.disabled = s !== State.DRAWING;
  clearBtn.disabled = s !== State.DRAWING;

  const inResult = s === State.RESULT;
  const phase = game.resultPhase;
  const showFeedback = inResult && (phase === ResultPhase.DONE || phase === ResultPhase.ERROR);
  resultJudge.classList.toggle('is-hidden', !(inResult && phase === ResultPhase.CHOOSE));
  resultFeedback.classList.toggle('is-hidden', !showFeedback);
  resultImage.classList.toggle('is-hidden', phase !== ResultPhase.DONE);
  penToolsEl.classList.toggle('is-hidden', showFeedback);

  if (s === State.SETUP) {
    statusEl.textContent = '시간을 선택하고 확인을 눌러주세요.';
    progressFill.style.width = '100%';
  } else if (s === State.LOADING) {
    statusEl.textContent = '결과 처리 중…';
  } else if (s === State.RESULT) {
    statusEl.textContent = '완료!';
  }
  // DRAWING 상태의 status 텍스트는 tick() 이 갱신
}

// ---------- 타이머 ----------
function startTimer() {
  game.endsAt = Date.now() + game.selectedTime * 1000;
  tick();
  game.timerId = setInterval(tick, 100);
}

function stopTimer() {
  if (game.timerId !== null) {
    clearInterval(game.timerId);
    game.timerId = null;
  }
}

function tick() {
  const remainingMs = Math.max(0, game.endsAt - Date.now());
  const ratio = remainingMs / (game.selectedTime * 1000);
  progressFill.style.width = `${ratio * 100}%`;
  statusEl.textContent = `남은 시간 ${Math.ceil(remainingMs / 1000)}초`;
  if (remainingMs <= 0) finishDrawing();
}

// ---------- 라운드 흐름 ----------
function startRound() {
  clearCanvasWhite();
  setTool(Tool.PEN);
  setState(State.DRAWING);
  startTimer();
}

function finishDrawing() {
  stopTimer();
  endStroke();
  if (isCanvasEmpty()) {
    showResult('빈 캔버스입니다. 다시 시작해 주세요.', true);
    return;
  }
  setState(State.LOADING);
  submitDrawing();
}

async function submitDrawing() {
  const dataUrl = canvas.toDataURL('image/png');
  try {
    const res = await fetch('/api/guess', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image: dataUrl }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      showResult(data.error || `요청 실패 (${res.status})`, true);
      return;
    }
    showResult(data.word || '(빈 응답)', false);
  } catch (err) {
    showResult(`네트워크 오류: ${err.message}`, true);
  }
}

function showResult(text, isError) {
  resultText.textContent = text;
  resultText.classList.toggle('is-error', !!isError);
  game.resultPhase = isError ? ResultPhase.ERROR : ResultPhase.CHOOSE;
  setState(State.RESULT);
}

function judge(judgement) {
  if (game.state !== State.RESULT || game.resultPhase !== ResultPhase.CHOOSE) return;
  resultImage.src = RESULT_IMAGES[judgement];
  resultImage.alt = judgement === Judgement.SUCCESS ? '성공 도장' : '실패';
  game.resultPhase = ResultPhase.DONE;
  render();
}

function restart() {
  if (game.state !== State.RESULT) return;
  stopTimer();
  endStroke();
  clearCanvasWhite();
  setTool(Tool.PEN);
  resultText.textContent = '결과가 여기에 표시됩니다.';
  resultText.classList.remove('is-error');
  resultImage.removeAttribute('src');
  resultImage.alt = '';
  game.resultPhase = ResultPhase.CHOOSE;
  setState(State.SETUP);
}

// ---------- 입력 바인딩 ----------
timeButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    if (game.state !== State.SETUP) return;
    timeButtons.forEach((b) => b.classList.remove('is-selected'));
    btn.classList.add('is-selected');
    game.selectedTime = Number(btn.dataset.time);
  });
});

confirmBtn.addEventListener('click', () => {
  if (game.state !== State.SETUP) return;
  startRound();
});

penBtn.addEventListener('click', () => {
  if (game.state !== State.DRAWING) return;
  setTool(Tool.PEN);
});

eraserBtn.addEventListener('click', () => {
  if (game.state !== State.DRAWING) return;
  setTool(Tool.ERASER);
});

clearBtn.addEventListener('click', () => {
  if (game.state !== State.DRAWING) return;
  endStroke();
  clearCanvasWhite();
});

successBtn.addEventListener('click', () => judge(Judgement.SUCCESS));
failBtn.addEventListener('click', () => judge(Judgement.FAIL));
restartBtn.addEventListener('click', restart);

canvas.addEventListener('pointerdown', onPointerDown);
canvas.addEventListener('pointermove', onPointerMove);
canvas.addEventListener('pointerup', onPointerUp);
canvas.addEventListener('pointercancel', onPointerUp);

// ---------- 초기화 ----------
clearCanvasWhite();
setupPen();
render();
