# 설치 (1단계: 저장 API)

## 1. Apps Script 프로젝트 만들기
```bash
npx @google/clasp login
cp gas/appsscript.json /tmp/appsscript.json.bak      # create가 기본값으로 덮어쓰므로 백업
npx @google/clasp create --type standalone --title yark --rootDir gas
cp /tmp/appsscript.json.bak gas/appsscript.json      # 되돌리기
npx @google/clasp push --force                       # 매니페스트 변경 확인 질문을 건너뜀
```
- 처음이면 https://script.google.com/home/usersettings 에서 **Google Apps Script API**를 켜야 한다
- 생성된 `.clasp.json`은 git에 올리지 않음 (`.clasp.json.example` 참고)

## 2. setup() 실행
1. `npx @google/clasp open-script` 로 편집기를 연다 (구버전 clasp는 `clasp open`)
2. 함수 목록에서 `setup` 선택 → 실행 → 권한 승인
3. 실행 로그에서 **스프레드시트 주소**와 **API_TOKEN**을 확인

`setup()`이 하는 일 (다시 실행해도 기존 값은 유지)
- 내 드라이브에 `yark` 스프레드시트 생성 (시간대 Asia/Seoul)
- API 토큰 생성 → Script Properties에 저장
- 매주 일요일 04시 백업 트리거 등록 (`yark-backup` 폴더, 최근 8개 유지)

## 3. 웹앱 배포
편집기 → 배포 → 새 배포 → 유형 **웹 앱**
- 실행 사용자: **나**
- 액세스 권한: **모든 사용자**

또는 CLI로: `npx @google/clasp create-deployment --description "v1"` (권한은 매니페스트의 `webapp` 설정을 따른다)

배포 후 나오는 웹앱 URL(`https://script.google.com/macros/s/<배포ID>/exec`)을 보관한다.
코드를 고친 뒤에는 `clasp push --force` 후 **같은 배포를 새 버전으로** 올려야 URL이 유지된다.
```bash
npx @google/clasp update-deployment <배포ID> --description "v2"
```
- 확인: `curl -sL -d '{"token":"x","op":"load"}' <웹앱 URL>` → `{"ok":false,"error":"unauthorized"}`가 나오면 정상
- `setup()`을 실행(권한 승인)하기 전에는 JSON 대신 구글 HTML 페이지가 돌아온다

## 4. 초기 데이터 입력
```bash
cp scripts/seed.data.example.json scripts/seed.data.json   # 내 계좌·카드·결제일로 고친다 (git에 안 올라감)
YARK_API_URL='<웹앱 URL>' YARK_TOKEN='<API_TOKEN>' npm run seed
```
계좌, 결제수단, 결제일 규칙, 카테고리(공통 기본값 15개), 정기 지출, 설정이 들어가고 시트가 자동으로 만들어진다.
이미 데이터가 있으면 중단된다.

## 5. 시작일(2027-01-01)에 할 일
`transactions`에 `opening` 거래로 입력 (앱이 준비되기 전이면 시트에 직접 입력)
- 입출금 계좌·페이머니: 1월 1일 기준 잔액
- 카드·후불: 아직 결제되지 않은 금액을 **청구월별로** 음수 금액 + `billingMonth` 지정
  - 예: 카드 대금 중 1월 결제일에 빠져나갈 금액 → `amount: -350000, billingMonth: 2027-01`
  - 앱의 자산 탭에서 계좌를 누르고 **개시 잔액 입력**으로 넣을 수도 있다

## 6. 앱 배포 (Cloudflare Pages)
방법 A — GitHub 연결 (push하면 자동 배포)
1. Cloudflare 대시보드 → Workers & Pages → 만들기 → Pages → Git에 연결 → 이 저장소 선택
2. 빌드 설정: 루트 디렉터리 `app`, 빌드 명령 `npm ci && npm run build`, 출력 디렉터리 `dist`
3. 프로덕션 브랜치는 `main` (`mvp`를 병합한 뒤)

방법 B — 직접 올리기
```bash
cd app && npm run build
npx wrangler login
npx wrangler pages deploy dist --project-name yark
```

배포 주소(`https://yark.pages.dev` 등)를 Android Chrome으로 열고
1. 웹앱 주소와 API 토큰 입력 → 연결 (토큰은 이 기기에만 저장됨)
2. Chrome 메뉴 → **홈 화면에 추가** (앱 설치). 아이콘을 길게 누르면 "빠른 입력" 바로가기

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
