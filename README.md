# OpenLab Game

로컬 환경에서 동작하는 단순 손그림 추론 미니게임.
사용자가 정해진 시간 동안 그림을 그리면, **로컬 Ollama** 가 그 그림을 보고 한국어 한 단어로 무엇인지 추측합니다.

- 프론트엔드: plain HTML / CSS / JavaScript (Pointer Events 캔버스)
- 백엔드: Node.js + Express
- 추론: **로컬 Ollama 또는 Google Gemini API** (환경변수 토글)
- 데이터베이스 / 빌드 / TypeScript 없음

## 파일 구조

```
openlab_game/
├── server.js                  # Express + /api/guess (Ollama 호출) + /api/health
├── package.json
├── package-lock.json
├── .env.example
├── README.md
├── img/                       # 결과 화면용 이미지 (정적 서빙)
│   ├── good.jpg               # 성공 시 도장
│   └── fail.png               # 실패 시 우는 이모지
└── public/                    # 정적 서빙
    ├── index.html
    ├── style.css
    ├── app.js                 # 상태 머신 / 캔버스 / 타이머 / 추론 호출
    └── assets/
        └── stamp.svg
```

## 설치

```bash
git clone <repo>            # 또는 폴더 이동
cd openlab_game
npm install
```

## LLM 백엔드 선택

`.env` 의 `LLM_PROVIDER` 로 둘 중 하나를 고릅니다.

### A) Ollama (로컬, 기본값)

1. [Ollama](https://ollama.com/download) 설치 (Windows 설치 후 PATH 갱신을 위해 **터미널 새 창** 필요).
2. 모델 확인:
   ```bash
   ollama list
   ```
3. 필요 시 모델 pull (기본값 `gemma4:e2b` — 가벼운 비전 모델):
   ```bash
   ollama pull gemma4:e2b
   ```
   더 정확도가 필요하고 RAM 여유가 충분(8GB+ 여유)하면 더 큰 모델로 교체 가능:
   ```bash
   ollama pull gemma4:e4b
   ```
   교체 시 `.env` 의 `OLLAMA_MODEL` 도 함께 변경.
4. Ollama 데몬 실행 (Windows 트레이 앱이 자동으로 띄워줌. 수동 실행은):
   ```bash
   ollama serve
   ```

장점: 인터넷 불필요, 그림이 외부로 안 나감.
단점: 첫 호출 콜드 로드 길고 RAM 점유 큼. CPU 모드면 느림.

### B) Google Gemini API (무료 티어)

1. https://aistudio.google.com/apikey 에서 API 키 발급
2. `.env` 에 다음을 설정:
   ```
   LLM_PROVIDER=gemini
   GEMINI_API_KEY=발급받은_키
   GEMINI_MODEL=gemini-2.5-flash
   ```
3. 서버 재시작 (`npm start`)

장점: 응답 1~3초, RAM 부담 없음, 한국어 자연스러움.
단점: 인터넷 필요, 그림이 Google 서버로 전송됨, 분당/일일 호출 한도 있음.

## 실행

```bash
# (선택) 환경변수 파일 만들기
cp .env.example .env
# 필요 시 OLLAMA_HOST / OLLAMA_MODEL 수정

# 서버 시작 (기본 3000 포트)
npm start
```

브라우저에서 접속:

- 게임: http://localhost:3000
- 서버 헬스체크: http://localhost:3000/health
- Ollama 연결/모델 진단: http://localhost:3000/api/health

## 게임 사용 흐름

| 단계 | 화면 | 동작 |
|---|---|---|
| 1. setup | 시간 선택(60/90/120초) + 확인 | 시간을 고르고 확인을 누름 |
| 2. drawing | 캔버스 + 진행 바 + 펜/지우개/전체지우기 | 검정 펜으로 손그림. 진행 바가 줄어듦 |
| 3. loading | "결과 처리 중…" | 시간 종료 시 자동으로 PNG 가 서버로 전송됨 |
| 4. result | 추정 단어 + 성공/실패 버튼 | 모델이 추정한 한 단어가 표시. 성공/실패 직접 판정 |
| 5. 판정 후 | 도장(성공) 또는 우는 이모지(실패) + 다시 시작 | 다시 시작 누르면 1번 setup 으로 복귀 |

빈 캔버스로 시간이 끝나거나 추론에 실패하면 result 화면에 빨간 안내 메시지와 **다시 시작** 버튼만 노출됩니다.

## `/api/health` 사용법

서버와 Ollama 의 연결 상태를 한눈에 확인.

```bash
curl http://localhost:3000/api/health
```

응답 예시:

```json
{
  "server": "ok",
  "ollamaHost": "http://127.0.0.1:11434",
  "model": "gemma4:e2b",
  "ollama": {
    "reachable": true,
    "modelInstalled": true,
    "availableModels": ["gemma4:e2b"]
  }
}
```

핵심 필드:

- `ollama.reachable: false` → Ollama 데몬 꺼져 있음
- `ollama.modelInstalled: false` → 데몬은 켜져 있지만 모델 미설치 (`ollama pull`)
- `availableModels` 에 `OLLAMA_MODEL` 과 정확히 일치하는 이름이 들어있어야 정상

## 환경변수 (`.env`)

| 변수 | 기본값 | 설명 |
|---|---|---|
| `PORT` | `3000` | Express 서버 포트 |
| `OLLAMA_HOST` | `http://127.0.0.1:11434` | 로컬 Ollama 주소 |
| `OLLAMA_MODEL` | `gemma4:e2b` | 사용할 비전 모델. `ollama list` 의 NAME 컬럼과 정확히 일치해야 함 |

## 직접 테스트 체크리스트

브라우저에서 한 라운드를 끝까지 돌면서 아래를 점검.

- [ ] 시작 화면에 시간 60/90/120초 버튼이 보이고 90초가 기본 선택
- [ ] 확인 버튼을 누르면 캔버스가 활성화되고 진행 바가 채워진 상태에서 줄어들기 시작
- [ ] 마우스로 자연스럽게 검정 선이 그려짐
- [ ] 모바일/태블릿이 있다면 터치로도 그려지고, 스크롤이 발생하지 않음
- [ ] 펜 / 지우개 / 전체 지우기 버튼이 라운드 중에만 활성화
- [ ] 시간이 끝나면 자동으로 loading → result 로 전환
- [ ] result 화면에 한국어 한 단어가 큼지막하게 표시
- [ ] 성공 누르면 [img/good.jpg](img/good.jpg), 실패 누르면 [img/fail.png](img/fail.png) 표시
- [ ] 다시 시작 누르면 setup 으로 복귀, 캔버스가 흰색으로 초기화
- [ ] 그림을 전혀 그리지 않은 상태로 시간이 끝나면 "빈 캔버스입니다" 안내 + 다시 시작만 노출

## 자주 생기는 오류와 해결

| 증상 | 원인 / 확인 | 해결 |
|---|---|---|
| 결과화면에 `Ollama 서버에 연결할 수 없습니다` | Ollama 데몬 꺼짐 | 트레이의 Ollama 앱 시작, 또는 `ollama serve` |
| 결과화면에 `모델을 찾을 수 없습니다` | `OLLAMA_MODEL` 과 `ollama list` NAME 불일치 | `ollama pull <모델명>`, 또는 `.env` 의 모델명 수정 후 서버 재시작 |
| 첫 추론이 1분 넘게 걸림 | 모델이 디스크 → RAM 으로 처음 로드되는 중 | 정상. 두 번째 호출부터는 빠름. 서버 타임아웃은 120초 |
| 추론 중 PC 가 느려짐 / 멈춤 | 모델이 RAM 을 점유해 스왑 발생 | 다른 앱 정리해서 사용가능 RAM ≥ 8GB 확보. 또는 더 작은 모델로 교체 |
| `EADDRINUSE: address already in use :::3000` | 다른 프로세스가 3000 포트 점유 | `PORT=3100 npm start` 로 다른 포트 사용 |
| 모바일에서 그릴 때 화면이 같이 스크롤 | 캐시된 구버전 페이지 | 브라우저 강력 새로고침 (Ctrl+F5) |
| 결과 단어가 영어로 나옴 | 모델이 프롬프트를 무시한 응답 | 빈도가 높으면 더 큰 모델(`gemma4:e4b`) 시도 |
| `result` 가 비어있는 응답 → 빨간 메시지 | 모델 응답이 후처리 후 빈 문자열 | 다시 시작 후 더 명확한 그림으로 재시도 |

## 설계 메모

- 상태: `setup` → `drawing` → `loading` → `result`. result 안에 sub-phase `choose` / `done` / `error` 가 있어 판정 / 이미지 / 에러 화면을 분리.
- 캔버스는 내부 해상도 720×720 으로 고정. CSS 가 100% 너비로 표시 (max 720px). 좌표는 항상 `getBoundingClientRect()` 로 보정.
- 스크롤 차단은 CSS `touch-action: none` 으로 처리 (Pointer Events 와 자연스럽게 동작).
- 추론 호출은 프론트에서 직접 Ollama 를 부르지 않고 항상 `/api/guess` 경유. API 키 노출 위험 없음 (현재는 로컬 Ollama 라 키 자체가 없지만, 나중에 외부로 옮겨도 구조 유지 가능).
- 응답 후처리: trim → 첫 줄 → 첫 토큰 → 일반 구두점 제거 → 빈 문자열이면 502 에러.
