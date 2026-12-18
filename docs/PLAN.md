# yark 기획안

개인 전용(나만 사용) 생활 허브 앱. 첫 모듈은 **가계부(money)**, 이후 다른 기능을 모듈로 추가한다.

## 전제 / 제약
- 개인 사용, **무료** 운영, 사용자 1명·기기 1대(Android)
- 은행·카드·페이·주식 등 자산과 소비 현황을 한눈에
- 입력은 **채팅형 수동 입력**이 기본. 자동 수집은 써 보고 필요할 때 추가

## 설계 원칙
1. **미리 만들지 않는다** — 지금 쓰는 기능만 만든다. 나중에 쉽게 붙일 수 있는 구조(범용 API, 자동 시트 생성)만 지킨다
2. **저장하지 않고 계산한다** — 잔액, 카드 청구월·결제 예정액, 할부 회차, 보유 종목은 원본 기록에서 계산한다. 데이터가 서로 어긋날 일이 없다
3. **로직은 한 곳에** — 계산과 파싱은 전부 앱(`domain/`)에 두고 테스트한다. 서버는 저장만 한다
4. **의존성 최소** — Vue 3, Vant, Vite, TypeScript, Vitest. 그 외 라이브러리는 필요해질 때 추가

## 아키텍처 (결정)
```
PWA (Vue 3 + Vant + Vite + TypeScript, Cloudflare Pages)
 ├─ domain/: 잔액·청구월·카드값 차감·제안·파서 (순수 함수 + 테스트)
 └─ 앱을 열면 전체 데이터를 받아 메모리에 두고, localStorage에 캐시
   ↕ POST JSON (Content-Type: text/plain → CORS preflight 회피)
Google Apps Script 웹앱 = 저장 API (load / save / remove, 토큰 인증, 독립 실행형 스크립트)
   ↕
Google Sheets = DB  (+ 주간 백업 트리거)
```

### 데이터 흐름
- **읽기**: 앱을 열면 캐시로 바로 화면을 그리고, `load`로 전체를 받아 교체. 수년치도 1MB 안팎이라 변경분 동기화는 하지 않는다
- **쓰기**: 화면에 바로 반영하고 즉시 `save`/`remove` 전송. 실패하면 "저장 실패 n건 · 재시도" 표시 (실패 목록만 localStorage에 보관)
- **삭제**: 행을 실제로 지운다. 단, 거래가 참조하는 계좌·카테고리는 지우지 않고 `archived`로 보관

### API
| 동작 | 요청 | 처리 |
|---|---|---|
| `load` | `{token, op:"load"}` | 모든 시트의 행을 `{테이블: [행...]}`으로 반환 |
| `save` | `{token, op:"save", table, rows}` | id 기준 upsert. **시트나 칸이 없으면 자동으로 만든다** → 새 기능·새 칸을 추가할 때 서버를 고치지 않음 |
| `remove` | `{token, op:"remove", table, ids}` | 해당 행 삭제 |

- 시트 구조(칸 이름·타입·참조)는 앱의 `schema.ts` 한 곳에서만 정의. 서버는 스키마를 모른다
- 시트는 첫 줄의 칸 이름으로 읽고 쓴다(칸 위치에 의존하지 않음). 쓰기는 `LockService`로 직렬화
- 토큰은 Script Properties에 보관, POST 본문으로만 전송. 앱은 첫 실행 때 입력받아 localStorage에 저장
- 배포: "나로 실행 / 모든 사용자 접근". 업데이트는 같은 배포를 새 버전으로 수정해 URL 유지
- 스크립트는 시트에 묶지 않는 **독립 실행형**. `setup()`이 스프레드시트를 만들고 id를 Script Properties에 저장 → 주간 백업 사본에 스크립트가 같이 복사되지 않음
- 설치 절차는 [SETUP.md](SETUP.md)

### 알림
- Apps Script로는 웹 푸시를 보내기 어렵다 → 알림은 **홈 화면의 제안 카드**로만 표시

## 시트 구조 (MVP)
공통 규칙
- `id`는 앱이 만드는 UUID. 참조는 모두 id로
- 칸 이름과 코드값은 영문, 날짜는 `2027-01-05` **문자열**, 금액은 원 단위 **정수**, 시간대 `Asia/Seoul`
- 계좌번호 전체·비밀번호는 저장하지 않음
- 빈 칸은 `null`로 읽힌다. 시트 값의 타입(숫자/문자열)은 앱이 `schema.ts` 기준으로 맞춘다

| 시트 | 칸 |
|---|---|
| `accounts` | id, name, type(`bank`/`deposit`/`savings`/`credit_card`/`postpaid`/`brokerage`), aliases(쉼표 구분), linkedAccountId(카드 결제계좌 또는 페이머니 충전계좌), maturityDate, sortOrder, archived |
| `instruments` | id, name, kind(`check_card`/`easy_pay`), accountId(기본 출금 계좌), aliases, sortOrder, archived |
| `card_cycles` | id, accountId, fromBillingMonth(`2027-01`), payDay, cutoffMonthOffset(-1=전월), cutoffDay(숫자 또는 `end`) |
| `categories` | id, kind(`expense`/`income`), name, icon, keywords(쉼표 구분), monthlyBudget, sortOrder, archived |
| `transactions` | id, date, type(`expense`/`income`/`transfer`/`opening`/`adjust`), amount, categoryId, accountId, toAccountId, instrumentId, memo, billingMonth(직접 지정할 때만), originalId(환불 원거래), recurringId, createdAt |
| `recurring` | id, name, amount(비우면 입력 시 물어봄), dayOfMonth(숫자 또는 `end`), accountId, instrumentId, categoryId, memo, active, skippedMonths(쉼표 구분) |
| `settings` | id(설정 키), value — `startDate`, `defaultAccountId`, `defaultExpenseCategoryId` |

나중에 추가 (시트 자동 생성이므로 그때 만들면 됨)
- `installments` — 첫 할부 결제 때
- `trades`, `prices`, `price_history` — 주식 단계
- `inbox` — 카드 알림 수집을 하기로 정하면

## 계산 규칙 (`domain/`)
### 잔액
- 계좌 잔액 = `opening` + `adjust` + `income` − `expense` ± `transfer`
- 시작 잔액은 `opening` 거래로 입력. 실제 잔액과 다르면 자산 탭에서 실제 금액을 입력 → 차액만큼 `adjust` 생성
- 카드·후불 계좌 잔액은 음수 = 갚아야 할 돈
- 통계·예산은 `expense`/`income`만 집계. 카드 사용은 지출, **카드 대금 결제는 이체** → 이중 집계 없음

### 결제수단
- `accountId` = 실제로 돈이 빠져나가는 곳, `instrumentId` = 거쳐 간 수단(체크카드·간편결제)
- `A체크` → 계좌 A은행 + 수단 A 체크카드 / `커피 4500 네페` → 계좌 네이버페이 머니 + 수단 네이버페이 / `점심 12000 네페 C` → 계좌 C카드 + 수단 네이버페이
- 페이머니는 일반 입출금 계좌(`bank`). 충전은 충전계좌 → 페이머니 이체. 포인트 적립은 `income`(적립·캐시백)

### 카드 청구월과 결제 예정액
- **소비 기준(통계·예산)**: 사용일에 지출 / **현금 기준(결제 예정액)**: 청구월에 빠져나갈 돈
- 청구월 = `billingMonth`가 있으면 그 값, 없으면 `card_cycles`로 계산 (결제일 15일·마감 전월 말일 → 11월 사용분은 12/15 청구)
- 결제일 규칙은 `fromBillingMonth`로 이력을 쌓는다. 청구월마다 마감일을 구해 거래일 이후 첫 마감일의 청구월로 배정 → 결제일을 바꾼 첫 달도 자동 처리
- 청구월 M의 청구액 = 그 기간 사용액 + 그 달 할부 회차 − 환불
- 결제 여부 = 카드로 들어온 이체 누계를 오래된 청구월부터 차감. 부분 즉시결제도 그대로 처리
- **가용 현금** = 입출금 계좌 잔액 합계 − 결제 안 된 카드 청구액(이번 달 + 다음 달)

### 환불
- 같은 계좌·카테고리로 **음수 금액 `expense`**, `originalId`로 원거래 연결. 통계와 청구액에서 자연히 빠짐

### 제안 카드 (홈) — 규칙 두 가지로 통일
1. **카드 대금**: 신용카드·후불 계좌의 결제일이 지났는데 그 청구월이 다 차감되지 않았으면 → "C카드 1/15 대금 ○○원 이체 등록" (금액 = 남은 청구액, 출금 = linkedAccountId)
2. **정기 지출**: 이번 달 dayOfMonth가 지났고, 그 달에 해당 recurringId 거래가 없고, skippedMonths에도 없으면 → 등록 제안. 생성되는 거래의 날짜는 오늘이 아니라 **규칙의 예정일**. 금액이 비어 있으면 입력을 물어봄. [이번 달 건너뛰기]는 skippedMonths에 추가

- 후불교통은 특수 처리 없이 위 두 규칙으로 해결: 정기 지출 "교통비"(금액 비움, 매월 `end`, 계좌 후불교통) + 카드 대금 제안(결제일에 결제계좌 → 후불교통)

### 할부 (첫 할부 때 추가, 현금흐름 기준)
- `installments`(accountId, title, categoryId, totalAmount, months, purchaseDate, firstBillingMonth, prepaidDate)에 한 행만 저장하고 회차는 계산
- 회차 i 청구월 = firstBillingMonth + (i−1), 날짜 = 그 달 결제일. 금액 = 총액 ÷ 개월수(나머지는 1회차)
- 오늘 이후 회차는 예정으로 표시하고 통계·예산에서 제외. 선결제는 prepaidDate만 기록 → 남은 회차를 그날 한 건으로 합침

## 시작 시점과 초기 데이터
- **시작일: 2027-01-01**. 이전 거래는 입력하지 않고, 계좌 잔액과 카드별 미결제 금액(청구월별, `billingMonth` 지정)을 `opening`으로 입력
  - 카드·후불의 `opening`은 **음수 금액** (갚아야 할 돈)
- 채팅 기본 계좌는 `settings.defaultAccountId`
- 초기 데이터는 `scripts/seed.ts`가 API(`save`)로 넣는다 (시트도 이때 자동 생성)
- **내 계좌·카드·결제일·정기 지출은 git에 올리지 않는 `scripts/seed.data.json`에 둔다.** 형식은 `scripts/seed.data.example.json` (가짜 은행 이름)
  - 실제 값은 구글 시트에 있고 앱 설정에서 관리하므로, 저장소에는 개인 정보가 없다

### 카테고리 (앱에서 수정 가능)
| kind | 카테고리 | 키워드 |
|---|---|---|
| expense | 🍚 식비 | 점심, 저녁, 아침, 식당, 배달, 배민, 쿠팡이츠 |
| expense | ☕ 카페·간식 | 커피, 카페, 스타벅스, 편의점, 빵 |
| expense | 🛒 생활·마트 | 마트, 다이소, 쿠팡, 생필품 |
| expense | 🚇 교통 | 버스, 지하철, 택시, 카카오T, 주유, 주차 |
| expense | 🏠 주거·공과금 | 월세, 관리비, 전기, 가스, 수도 |
| expense | 📱 통신·구독 | 통신비, 넷플릭스, 유튜브, 구독 |
| expense | 🏥 의료·건강 | 병원, 약국, 헬스 |
| expense | 👕 쇼핑 | 옷, 신발, 무신사 |
| expense | 🎬 문화·여가 | 영화, 여행, 숙소, 공연 |
| expense | 🎁 경조사·선물 | 축의금, 부조, 선물 |
| expense | 📚 교육·자기계발 | 강의, 학원, 책, 도서 |
| expense | ❓ 기타 | 키워드에 안 걸린 지출의 기본값 |
| income | 💰 급여 | 월급, 급여, 상여 |
| income | 🪙 적립·캐시백 | 적립, 캐시백, 포인트 |
| income | ➕ 기타수입 | 환급, 이자, 용돈 |

- 키워드가 여러 카테고리에 걸리면 더 긴 키워드 우선. 월예산은 설정에서 입력


## 화면
**하단 탭 4개 + 항상 떠 있는 입력창**
- **입력창** (홈·내역 화면 하단에 고정) — `점심 12000 C` 입력 → 결과 카드(카테고리·계좌·수단·날짜 칩 수정) → 저장. 카테고리를 고치면 "이 단어를 ○○에 추가할까요?"로 키워드 학습
- 🏠 **홈** — 가용 현금, 이번 달 지출/예산, 카드 결제 예정(이번 달·다음 달), 제안 카드, 최근 내역
- 📋 **내역** — 월별 목록, 계좌·카테고리 필터, 스와이프 수정·삭제·환불
- 🏦 **자산** — 계좌별 잔액, 순자산, 카드 결제 예정, 실제 잔액 맞추기, [+ 계좌]
- 📊 **통계** — 카테고리 도넛, 월별 지출 추이 (MVP 이후)
- ⚙ **설정** (상단 아이콘) — **스키마 기반 범용 목록·편집 화면 하나**로 계좌·결제수단·결제일 규칙·카테고리·정기 지출을 모두 관리. 보관/되돌리기, 참조 없는 행만 삭제. 결제일 규칙은 수정 없이 추가만

빠른 실행: PWA manifest `shortcuts`(아이콘 길게 누르기 → 입력창 포커스)

## 폴더 구조
```
yark/
├─ app/                      # Vite + Vue 3 + Vant + TypeScript
│  └─ src/
│     ├─ core/               # api.ts, store.ts(메모리+캐시+실패 재시도), schema.ts, 레이아웃·탭, 범용 편집 화면
│     └─ modules/
│        └─ money/
│           ├─ domain/       # 잔액, 청구월, 카드값 차감, 제안, 파서 — 순수 함수 + Vitest
│           └─ views/        # 홈, 내역, 자산
├─ gas/                      # Code.js: doPost(load/save/remove, 시트·칸 자동 생성, 토큰), setup(), 주간 백업 — clasp로 관리
├─ scripts/seed.ts           # 초기 데이터 입력
├─ test/                     # gas.test.mjs: 가짜 Apps Script 환경에서 Code.js 검증 (npm test)
└─ docs/
```

## 로드맵
**MVP (2027-01-01부터 사용 목표)**
1. ✅ Apps Script API (`load`/`save`/`remove`, 자동 시트 생성, 토큰) + 주간 백업 → `seed.ts`로 초기 데이터 입력 (코드 완료, 배포는 SETUP.md 절차)
2. ✅ `domain/` 계산 로직 + 테스트: 잔액, 청구월(결제일 변경 포함), 카드값 차감, 제안 카드, 파서
3. ✅ PWA: 입력창, 홈, 내역, 자산, 범용 설정 화면 (배포는 SETUP.md 6절)
   - 앱이 준비되기 전 거래는 시트에 직접 입력 (날짜는 문자열로)

**이후 (필요해지면 순서대로)**
4. 할부
5. 통계
6. 엑셀 업로드·대조 (월 1회 누락 점검)
7. 주식: 매매 기록(`trades`) + GOOGLEFINANCE 시세 트리거, 순자산 추이
8. 보류 목록: 카드 알림 자동 수집, 페이머니 자동충전, 카테고리 합치기, 채팅 조회 질문, 예적금 만기 알림

## 기본값으로 시작하고 조정할 것
- 후불교통 이용기간: 전월 1일~말일로 가정
- 페이머니 충전계좌: 기본 계좌로 가정

## 채팅 입력 문법 (2단계에서 정함)
예시의 A·B는 은행, C는 카드 별칭. 토큰 순서는 자유. 금액은 첫 번째 숫자 토큰, 계좌·수단은 이름 또는 별칭과 정확히 일치하는 토큰, 나머지는 메모.
| 입력 | 결과 |
|---|---|
| `점심 12000 C` | 지출, C카드, 식비(키워드 `점심`) |
| `문구 3000` | 지출, 기본 계좌, 기타 |
| `커피 4.5천 네페 어제` | 지출, 네이버페이 머니 + 수단 네이버페이, 어제 날짜 |
| `점심 12000 네페 C` | 지출, C카드 + 수단 네이버페이 |
| `월급 3000000 B` | 수입 (매칭된 카테고리가 수입), `수입 50000 중고거래`처럼 명시도 가능 |
| `취소 12000 C 점심` | 환불 = 음수 지출 (`환불`도 같음) |
| `이체 350000 C` | 이체, C카드의 결제계좌 → C카드 (카드 대금) |
| `이체 100000 A B` | 이체, 앞 → 뒤 |
| `충전 50000 네페` | 이체, 충전계좌 → 네이버페이 머니 |

- 금액: `12000`, `12,000`, `12000원`, `3만`, `1.2만`, `3만5천`, `5천`
- 날짜: `오늘`, `어제`, `그제`, `1/3`, `12.30`(미래면 작년), `3일`(미래면 지난달), `2027-01-02`. 없으면 오늘
- 보관된 계좌·카테고리는 인식하지 않음
