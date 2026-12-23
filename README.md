# yark

혼자 쓰는 생활 허브 앱. 첫 모듈은 **가계부**다.
은행·카드·페이·증권을 한곳에 모아 잔액, 카드 결제 예정액, 이번 달 지출을 한눈에 본다.
서버 비용 없이 Google Sheets에 저장하고, 휴대폰에 설치해 쓰는 웹앱(PWA)이다.

## 할 수 있는 것
- **채팅으로 입력**: `점심 12000 C`, `커피 4.5천 네페 어제`, `훠궈 98300 2명`처럼 한 줄로. 카테고리는 키워드로 고르고, 고치면 배운다
- **내역 붙여넣기**: 은행·카드·페이 앱의 내역 표를 붙여 넣으면 분류해 보여 주고, 중복은 거른다
- **카드 청구 계산**: 결제일·이용 마감 규칙으로 청구월과 결제 예정액을 계산한다. 결제일이 바뀐 달도 처리한다. 결제일이 지나면 카드 대금 이체를 제안한다
- **자산**: 계좌별 잔액, 가용 현금(입출금 잔액 − 결제 안 된 카드 대금), 보유 종목 평가(주식·환율·펀드 시세 매일 갱신)
- **정산·환불·정기 지출**: 나눠 낸 결제의 받을 돈 추적, 환불 연결, 정기 지출 등록 알림
- **통계·예산**: 월별 지출·저축·남은 돈, 카테고리별 예산 대비. 홈의 행성은 순자산 단계에 따라 모습이, 지출 속도에 따라 색이 바뀐다
- **독서 기록**: 읽은 쪽수·완독일·별점·감상평을 남기고 책장에 꽂는다. 홈의 비행선은 그해 완독한 권수에 따라 바뀐다

## 구조
```
PWA (GitHub Pages)          Vue 3 · Vant · Vite · TypeScript
   ↕ POST JSON (토큰)
Google Apps Script 웹앱      load / save / remove, 시트·칸 자동 생성, 주간 백업, 시세 갱신
   ↕
Google Sheets                내 드라이브
```
- **저장하지 않고 계산한다**: 잔액·청구액·통계는 거래 기록에서 앱이 계산한다. 서버는 스키마를 모르고 저장만 한다
- **오프라인에 강하다**: 쓰기는 화면에 먼저 반영하고, 전송에 실패한 것만 모아 다시 보낸다
- 펀드 기준가는 해외 IP를 막는 사이트라 서울 리전 Vercel 함수(`fund-cron/`)가 받는다 (선택)

## 설치
준비물: Google 계정, GitHub 계정, Node.js 22 이상

```bash
npm run gas:init     # 1. Apps Script 서버 만들기·배포 → 웹앱 주소가 나온다
```
2. 브라우저에서 웹앱 주소를 열어 권한 승인
3. 이 저장소를 GitHub Pages로 배포(Settings → Pages → Source: GitHub Actions)하고, 휴대폰에서 열어 **웹앱 주소만 붙여넣기**
   → 앱의 안내(시작일 → 계좌·카드 → 개시 잔액)를 따르면 끝

자세한 내용, 다른 기기 연결, 펀드 시세 설정은 [docs/SETUP.md](docs/SETUP.md)

## 개발
```bash
cd app
npm install
npm run dev         # 같은 와이파이의 휴대폰에서 Network 주소로 접속 가능
npm test            # domain/ 계산·파싱 로직 (Vitest)
npm run typecheck
```
```bash
npm test             # (루트) gas/Code.js를 가짜 Apps Script 환경에서 검증
npm run gas:deploy   # 서버 코드를 고친 뒤 같은 웹앱 주소로 반영
```
`main`에 push하면 GitHub Actions가 테스트·빌드 후 Pages에 배포한다.

## 폴더
| 경로 | 내용 |
|---|---|
| `app/src/core/` | 저장 API·로컬 캐시(`store.ts`), 시트 구조 정의(`schema.ts`), 라우터, 연결·설정 화면 |
| `app/src/modules/money/domain/` | 가계부 계산 로직과 테스트: 잔액, 청구월, 정산, 통계, 채팅 파서, 내역 가져오기 |
| `app/src/modules/money/views/` | 요약·내역·통계·자산, 첫 실행 안내, 개시 잔액 |
| `app/src/modules/books/` | 독서 기록: 책장, 비행선 계산과 그림 ([기획안](docs/BOOKS.md)) |
| `app/src/Home.vue` | 첫 화면: 가계부 창과 독서 창 |
| `gas/` | Apps Script 저장 API (`Code.js` 한 파일) |
| `fund-cron/` | 펀드 기준가를 받는 Vercel 함수 |
| `scripts/` | `gas:init`·`gas:deploy`, 대량 입력용 seed |
| `docs/` | [기획안·계산 규칙·채팅 문법](docs/PLAN.md), [설치](docs/SETUP.md) |

## 개인 정보
계좌·카드·거래는 내 Google 드라이브의 시트에만 있다. 저장소에는 개인 데이터를 두지 않는다(`.env`, `.clasp.json`, `scripts/seed.data.json`은 git 제외).
은행·카드 비밀번호나 인증서 같은 로그인 정보는 받지도 저장하지도 않는다. 계좌번호는 넣고 싶을 때만 넣고, 넣어도 시트에만 저장된다.

## 라이선스
- 폰트: [Galmuri](https://github.com/quiple/galmuri) © Lee Minseo, SIL Open Font License 1.1. 한글·영문·기호만 남기도록 서브셋함. 전문은 [`app/src/assets/fonts/OFL.md`](app/src/assets/fonts/OFL.md)에 있고, 배포한 앱에서는 `licenses/Galmuri-OFL.md`
