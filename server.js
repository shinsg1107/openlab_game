require('dotenv').config();
const path = require('path');
const express = require('express');

const app = express();
const PORT = process.env.PORT || 3000;
const LLM_PROVIDER = (process.env.LLM_PROVIDER || 'ollama').toLowerCase();

// Ollama
const OLLAMA_HOST = (process.env.OLLAMA_HOST || 'http://127.0.0.1:11434').replace(/\/+$/, '');
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'gemma4:e2b';

// Gemini
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';

const PROMPT = `입력 이미지는 흰 배경 위에 검은 선으로 그린 단순한 손그림이다.
이 그림이 무엇을 나타내는지 가장 가능성이 높은 한국어 명사 한 단어만 출력해라.
설명, 이유, 문장, 따옴표, 이모지, 문장부호는 출력하지 마라.
불확실해도 가장 유력한 단어 하나만 출력해라.`;

app.use(express.json({ limit: '5mb' }));
app.use(express.static(path.join(__dirname, 'public')));
app.use('/img', express.static(path.join(__dirname, 'img')));

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', uptime: process.uptime() });
});

// ---------- LLM 호출 ----------
async function callOllama(b64) {
  let r;
  try {
    r = await fetch(`${OLLAMA_HOST}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: OLLAMA_MODEL,
        prompt: PROMPT,
        images: [b64],
        stream: false,
      }),
      signal: AbortSignal.timeout(120000),
    });
  } catch (err) {
    const code = err?.cause?.code || err?.code || err?.name;
    if (code === 'ECONNREFUSED' || code === 'ENOTFOUND' || code === 'ECONNRESET') {
      throw httpError(503, `Ollama 서버에 연결할 수 없습니다 (${OLLAMA_HOST}). 'ollama serve' 가 실행 중인지 확인하세요.`);
    }
    if (code === 'TimeoutError') throw httpError(504, 'Ollama 추론 시간이 초과되었습니다.');
    throw httpError(502, `Ollama 호출 실패: ${err.message}`);
  }
  if (!r.ok) {
    const body = await r.text().catch(() => '');
    if (r.status === 404 || /model.*not.?found/i.test(body)) {
      throw httpError(503, `모델 '${OLLAMA_MODEL}' 을 찾을 수 없습니다. 'ollama pull ${OLLAMA_MODEL}' 로 다운로드하세요.`);
    }
    throw httpError(502, `Ollama 응답 오류: ${r.status} ${body.slice(0, 200)}`);
  }
  const data = await r.json();
  return data.response || '';
}

async function callGemini(b64, mimeType) {
  if (!GEMINI_API_KEY) {
    throw httpError(503, 'GEMINI_API_KEY 가 설정되지 않았습니다. .env 에 키를 추가하세요.');
  }
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${GEMINI_API_KEY}`;
  let r;
  try {
    r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          parts: [
            { text: PROMPT },
            { inlineData: { mimeType, data: b64 } },
          ],
        }],
        generationConfig: {
          temperature: 0.2,
          // Gemma 4 는 thinking 모드를 끌 수 없어 답 외에 사고 토큰도 소비 → 넉넉히
          maxOutputTokens: 1000,
        },
      }),
      signal: AbortSignal.timeout(60000),
    });
  } catch (err) {
    const code = err?.cause?.code || err?.code || err?.name;
    if (code === 'TimeoutError') throw httpError(504, 'Gemini 응답 시간이 초과되었습니다.');
    throw httpError(502, `Gemini 호출 실패: ${err.message}`);
  }
  if (!r.ok) {
    const body = await r.text().catch(() => '');
    if (r.status === 400 && /api[_ ]?key/i.test(body)) {
      throw httpError(503, 'Gemini API 키가 유효하지 않습니다. .env 의 GEMINI_API_KEY 를 확인하세요.');
    }
    if (r.status === 401 || r.status === 403) {
      throw httpError(503, 'Gemini API 키 인증/권한 오류입니다.');
    }
    if (r.status === 429) {
      throw httpError(429, 'Gemini 무료 한도를 초과했습니다. 잠시 후 다시 시도하세요.');
    }
    throw httpError(502, `Gemini 응답 오류: ${r.status} ${body.slice(0, 200)}`);
  }
  let data;
  try {
    data = await r.json();
  } catch {
    throw httpError(502, 'Gemini 응답을 파싱하지 못했습니다.');
  }
  const parts = data?.candidates?.[0]?.content?.parts || [];
  const answerPart = parts.find((p) => !p.thought && typeof p.text === 'string') || parts[0];
  const text = answerPart?.text;
  return typeof text === 'string' ? text : '';
}

function httpError(statusCode, message) {
  const e = new Error(message);
  e.statusCode = statusCode;
  return e;
}

function postProcessWord(text) {
  if (typeof text !== 'string') return '';
  let w = text.trim().split(/\r?\n/)[0] || '';
  w = w.split(/\s+/)[0] || '';
  w = w.replace(/[.,!?'"`()\[\]{}<>「」『』【】、。·•\-—~:;]/g, '');
  return w.trim();
}

// ---------- /api/health ----------
app.get('/api/health', async (_req, res) => {
  const result = { server: 'ok', provider: LLM_PROVIDER };
  if (LLM_PROVIDER === 'gemini') {
    result.gemini = { model: GEMINI_MODEL, hasKey: !!GEMINI_API_KEY, reachable: false };
    if (!GEMINI_API_KEY) {
      result.gemini.error = 'GEMINI_API_KEY 미설정';
    } else {
      try {
        const r = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models?key=${GEMINI_API_KEY}`,
          { signal: AbortSignal.timeout(3000) }
        );
        result.gemini.reachable = r.ok;
        if (!r.ok) result.gemini.status = r.status;
      } catch (err) {
        result.gemini.error = err.message;
      }
    }
  } else {
    result.ollamaHost = OLLAMA_HOST;
    result.model = OLLAMA_MODEL;
    result.ollama = { reachable: false };
    try {
      const r = await fetch(`${OLLAMA_HOST}/api/tags`, { signal: AbortSignal.timeout(2500) });
      if (!r.ok) {
        result.ollama = { reachable: false, status: r.status };
      } else {
        const data = await r.json();
        const names = (data.models || []).map((m) => m.name);
        result.ollama = {
          reachable: true,
          modelInstalled: names.includes(OLLAMA_MODEL),
          availableModels: names,
        };
      }
    } catch (err) {
      result.ollama = { reachable: false, error: err.message };
    }
  }
  res.json(result);
});

// ---------- /api/guess ----------
app.post('/api/guess', async (req, res) => {
  const dataUrl = req.body && req.body.image;
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
    return res.status(400).json({ error: '이미지 데이터가 올바르지 않습니다.' });
  }
  const mimeMatch = dataUrl.match(/^data:(image\/\w+);base64,/);
  const mimeType = mimeMatch ? mimeMatch[1] : 'image/png';
  const b64 = dataUrl.replace(/^data:image\/\w+;base64,/, '');

  try {
    const raw = LLM_PROVIDER === 'gemini'
      ? await callGemini(b64, mimeType)
      : await callOllama(b64);
    const word = postProcessWord(raw);
    if (!word) {
      return res.status(502).json({ error: '모델이 빈 응답을 반환했습니다.' });
    }
    return res.json({ word, raw, provider: LLM_PROVIDER });
  } catch (err) {
    const status = err?.statusCode || 500;
    return res.status(status).json({ error: err?.message || '알 수 없는 오류' });
  }
});

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
  if (LLM_PROVIDER === 'gemini') {
    console.log(`LLM: Gemini (model: ${GEMINI_MODEL}, key: ${GEMINI_API_KEY ? 'set' : 'MISSING'})`);
  } else {
    console.log(`LLM: Ollama (${OLLAMA_HOST}, model: ${OLLAMA_MODEL})`);
  }
});
