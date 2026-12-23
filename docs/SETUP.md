# 설치

## 한눈에
1. **서버**: `npm run gas:init` — Apps Script 프로젝트 만들기·코드 올리기·웹앱 배포
2. **권한 승인**: 브라우저에서 웹앱 주소를 한 번 열어 승인
3. **앱**: GitHub Pages로 배포하고 휴대폰에서 열어 웹앱 주소를 붙여넣기 → 앱의 안내(시작일 → 계좌·카드 → 개시 잔액)

토큰을 직접 복사하거나 JSON을 쓸 일은 없다.

## 1. 서버
```bash
npm run gas:init
```
- 처음이면 구글 로그인 브라우저가 열린다 (`clasp login`)
- 처음이면 https://script.google.com/home/usersettings 에서 **Google Apps Script API**를 켜야 한다 (안 켜져 있으면 스크립트가 안내하고 멈춘다)
- 끝나면 웹앱 주소(`https://script.google.com/macros/s/<배포ID>/exec`)를 보여 주고, 배포 ID와 주소를 `.env`에 `YARK_DEPLOYMENT_ID`·`YARK_API_URL`로 적는다
- 이미 된 단계는 건너뛰므로 중간에 실패하면 고친 뒤 다시 실행하면 된다. 예전에 배포해 둔 프로젝트면 새 배포를 만들지 않고 그 배포를 쓴다
- 생성된 `.clasp.json`과 `.env`는 git에 올리지 않음

웹앱 권한은 매니페스트(`gas/appsscript.json`)를 따른다: 실행 사용자 **나**, 액세스 **모든 사용자**. 요청은 API 토큰으로 막는다.

## 2. 권한 승인
구글 계정으로 로그인한 브라우저에서 웹앱 주소를 연다 → 권한 검토 → 허용.
"yark API가 준비됐어요"가 보이면 끝.

- 승인 화면이 안 뜨고 오류가 나면: `npx @google/clasp open-script` → 함수 목록에서 `setup` 실행 → 승인
- 승인 전에는 앱이 "아직 권한 승인 전"이라고 알려 준다
- 나중에 새 구글 서비스를 쓰도록 코드를 고치면 다시 승인해야 한다

## 3. 앱 배포 (GitHub Pages)
`main`에 push하면 `.github/workflows/deploy.yml`이 테스트·타입 검사·빌드 후 배포한다.

처음 한 번: 저장소 **Settings → Pages → Build and deployment → Source: GitHub Actions**
(설정 전 첫 실행은 실패하므로, 설정 후 Actions 탭에서 **Re-run** 하거나 다시 push)

- 주소: `https://<GitHub 아이디>.github.io/yark/`
- 앱은 상대 경로(`base: './'`)로 빌드되어 하위 경로든 루트 도메인(Cloudflare Pages 등)이든 그대로 동작한다

## 4. 휴대폰에서 연결
배포 주소를 Android Chrome으로 열고
1. 웹앱 주소를 붙여넣고 **연결** → 서버가 시트·토큰·백업/시세 트리거를 만들고 토큰은 이 기기에 저장된다
2. 첫 실행 안내를 따른다
   - **시작일**: 이날부터 기록한다. 월초(1일)가 카드 청구 계산이 깔끔하다
   - **계좌·카드**: 입출금 통장을 먼저 넣으면 카드의 결제 계좌로 고를 수 있다. 카드는 결제일과 이용 마감(카드사 앱의 '이용 기간' 끝나는 날)을 넣는다. 기본 카테고리 15개와 기본값 설정은 자동으로 들어간다
   - **개시 잔액**: 시작일 아침 기준. 카드·후불·대출은 갚을 금액을 양수로. 카드는 시작일에 남은 청구월별로 칸이 나온다. "나중에 하기"를 눌렀으면 설정 → **개시 잔액**
3. Chrome 메뉴 → **홈 화면에 추가** (앱 설치). 아이콘을 길게 누르면 "빠른 입력" 바로가기

체크카드·간편결제·정기 지출·예산은 앱의 설정에서 추가한다.

### 다른 기기 · 토큰을 잃어버렸을 때
- 연결된 기기의 **설정 → 다른 기기 연결**로 링크를 보내 새 기기에서 열면 바로 연결된다 (링크를 가진 사람은 가계부를 읽고 쓸 수 있으니 내 기기로만)
- 이미 설치된 서버에 주소만 넣으면 토큰 칸이 나온다. 토큰은 연결된 기기의 **설정 → API 토큰 복사**, 또는 Apps Script 편집기에서 `setup` 실행 후 로그에서 확인

## 코드를 고친 뒤 서버 반영
```bash
npm run gas:deploy   # push 후 같은 배포를 새 버전으로 (웹앱 주소 유지)
```
- 확인: `curl -sL -d '{"token":"x","op":"load"}' <웹앱 주소>` → `{"ok":false,"error":"unauthorized"}`가 나오면 정상

## (선택) 책 검색: 예스24 API
없어도 책을 직접 입력할 수 있다. 권한이 하나 늘어나므로 **승인을 먼저 하고 배포**한다. 순서를 바꾸면 승인할 때까지 가계부 저장도 막힐 수 있다.

1. [예스24 개발자센터](https://developers.yes24.com/docs/apikey)에서 API 키 발급 (예스24 로그인, 바로 나온다)
2. `npx @google/clasp push --force`로 코드만 올린다 (쓰던 배포는 그대로)
3. `npx @google/clasp open-script` → 프로젝트 설정 → 스크립트 속성에 `YES24_API_KEY` 추가
4. 편집기에서 `checkYes24` 실행 → 권한 승인 → 로그에 책 정보가 나오면 정상
5. `npm run gas:deploy`

## (선택) 펀드 기준가: fund-cron
주식·환율 시세는 Apps Script(GOOGLEFINANCE)가 매일 07시에 받는다. 펀드 기준가는 금융투자협회 사이트가 해외 IP를 막아서, 서울 리전 Vercel 함수(`fund-cron/`)가 받는다. 펀드가 없으면 건너뛴다.

1. Vercel에서 이 저장소를 가져오고 **Root Directory: `fund-cron`**
2. 환경변수
   - `YARK_API_URL`: 웹앱 주소
   - `YARK_TOKEN`: 앱의 **설정 → API 토큰 복사**
   - `CRON_SECRET`: 아무 긴 임의 문자열 (Vercel이 예약 실행 요청에 붙인다)
3. 배포. 리전(`icn1`)과 예약 실행(매일 22:00 UTC = 07:00 KST)은 `fund-cron/vercel.json`에 있다

손으로 한 번 돌려 보기 (한국 IP에서): `.env`에 `YARK_TOKEN`을 넣고 `cd fund-cron && node --env-file=../.env run.mjs`

## (고급) seed 스크립트로 한 번에 넣기
계좌·결제수단·정기 지출이 많거나 테스트 서버를 채울 때. 첫 실행 안내 대신 쓴다 (계좌가 있으면 안내가 뜨지 않는다).
```bash
cp scripts/seed.data.example.json scripts/seed.data.json   # 내 계좌·카드·결제일로 고친다 (git에 안 올라감)
YARK_API_URL='<웹앱 주소>' YARK_TOKEN='<API 토큰>' npm run seed
```
이미 계좌가 있으면 중단된다. 개시 잔액은 앱의 설정 → **개시 잔액**.

## 서버가 하는 일
- 처음 연결(`init`) 또는 편집기의 `setup()`: 내 드라이브에 `yark` 스프레드시트(시간대 Asia/Seoul), API 토큰, 트리거 두 개
  - 매주 일요일 04시 백업 (`yark-backup` 폴더, 최근 8개 유지)
  - 매일 07시 시세 갱신
- `init`은 토큰이 아직 없을 때만 동작한다 (먼저 부른 쪽이 토큰을 갖는다). 그 뒤로는 모든 요청에 토큰이 필요하다

## 로컬 개발
```bash
cd app
npm run dev        # 같은 와이파이의 휴대폰에서 Network 주소로 접속 가능
npm test           # domain/ 계산 로직 테스트
npm run typecheck
```
- 개발 서버(http)에서는 PWA 설치와 서비스 워커가 동작하지 않는다. 설치는 배포 주소(https)에서

## 테스트
```bash
npm test   # (루트) gas/Code.js를 가짜 Apps Script 환경에서 검증
```
