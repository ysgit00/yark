// Apps Script 서버 설치·배포를 한 줄로 (clasp를 감싼다)
//   npm run gas:init    처음: 프로젝트 만들기 → 코드 올리기 → 웹앱 배포. 배포 ID는 .env의 YARK_DEPLOYMENT_ID에
//   npm run gas:deploy  코드를 고친 뒤: 올리고 같은 배포를 새 버전으로 (웹앱 주소가 유지된다)
// 이미 된 단계(.clasp.json, YARK_DEPLOYMENT_ID가 있으면)는 건너뛰므로 실패한 뒤 다시 실행해도 된다.

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';

const root = new URL('..', import.meta.url).pathname;
const ENV = `${root}.env`;
const CLASP_JSON = `${root}.clasp.json`;
const MANIFEST = `${root}gas/appsscript.json`;

/** clasp 실행. capture면 출력을 돌려주면서 화면에도 보여 준다 */
function clasp(args, { capture = false } = {}) {
  const r = spawnSync('npx', ['--yes', '@google/clasp', ...args], {
    cwd: root,
    stdio: capture ? ['inherit', 'pipe', 'pipe'] : 'inherit',
    encoding: 'utf8',
  });
  if (capture) process.stdout.write((r.stdout ?? '') + (r.stderr ?? ''));
  if (r.status !== 0) {
    console.error(`\n✗ clasp ${args[0]} 실패`);
    if (args[0] === 'create' || args[0] === 'push') {
      console.error('  처음이라면 https://script.google.com/home/usersettings 에서 Google Apps Script API를 켜고 다시 실행하세요');
    }
    process.exit(1);
  }
  return capture ? (r.stdout ?? '') + (r.stderr ?? '') : '';
}

// ---------- .env (KEY=VALUE 줄만 다룬다) ----------
const readEnv = () =>
  existsSync(ENV)
    ? Object.fromEntries(
        readFileSync(ENV, 'utf8')
          .split('\n')
          .map((l) => l.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/))
          .filter(Boolean)
          .map((m) => [m[1], m[2].trim()]),
      )
    : {};

function setEnv(key, value) {
  const text = existsSync(ENV) ? readFileSync(ENV, 'utf8') : '';
  const line = `${key}=${value}`;
  const re = new RegExp(`^${key}=.*$`, 'm');
  writeFileSync(ENV, re.test(text) ? text.replace(re, line) : `${text}${text && !text.endsWith('\n') ? '\n' : ''}${line}\n`);
}

const webAppUrl = (id) => `https://script.google.com/macros/s/${id}/exec`;

// ---------- 명령 ----------
function init() {
  if (!existsSync(`${homedir()}/.clasprc.json`)) {
    console.log('▶ 구글 계정 로그인 (브라우저가 열립니다)');
    clasp(['login']);
  }

  if (existsSync(CLASP_JSON)) {
    console.log('✓ .clasp.json이 있어 프로젝트 만들기는 건너뜀');
  } else {
    console.log('▶ Apps Script 프로젝트 만들기');
    // create가 매니페스트를 기본값으로 덮어쓰므로 되돌린다
    const manifest = readFileSync(MANIFEST, 'utf8');
    try {
      clasp(['create', '--type', 'standalone', '--title', 'yark', '--rootDir', 'gas']);
    } finally {
      writeFileSync(MANIFEST, manifest);
    }
  }

  console.log('▶ 코드 올리기');
  clasp(['push', '--force']); // --force: 매니페스트 변경 확인 질문을 건너뜀

  let id = readEnv().YARK_DEPLOYMENT_ID;
  // 예전에 배포해 둔 프로젝트면 새로 만들지 않는다 (새 배포는 웹앱 주소가 달라진다)
  const existing = id
    ? []
    : [...clasp(['list-deployments'], { capture: true }).matchAll(/^- (\S+) @\d+/gm)].map((m) => m[1]);
  if (existing.length > 1) {
    console.error('✗ 배포가 여러 개입니다. 앱에 넣은 주소의 배포 ID를 .env에 YARK_DEPLOYMENT_ID=… 로 넣고 다시 실행하세요');
    process.exit(1);
  }
  if (existing.length === 1) {
    id = existing[0];
    setEnv('YARK_DEPLOYMENT_ID', id);
    console.log('✓ 기존 배포를 그대로 씀 (코드 반영은 npm run gas:deploy)');
  } else if (id) {
    console.log('✓ YARK_DEPLOYMENT_ID가 있어 배포 만들기는 건너뜀 (코드 반영은 npm run gas:deploy)');
  } else {
    console.log('▶ 웹앱 배포');
    const out = clasp(['create-deployment', '--description', 'yark'], { capture: true });
    id = out.match(/Deployed (\S+) @/)?.[1];
    if (!id) {
      console.error('✗ 배포 ID를 찾지 못했습니다. `npx @google/clasp list-deployments`로 확인해 .env에 YARK_DEPLOYMENT_ID=… 로 넣어 주세요');
      process.exit(1);
    }
    setEnv('YARK_DEPLOYMENT_ID', id);
  }
  if (!readEnv().YARK_API_URL) setEnv('YARK_API_URL', webAppUrl(id));

  console.log(`
✓ 서버 준비 끝. 웹앱 주소:
  ${webAppUrl(id)}

다음 할 일
  1. 구글 계정으로 로그인한 브라우저에서 위 주소를 열어 권한을 승인하세요
     ("yark API가 준비됐어요"가 보이면 끝. 승인 화면이 안 뜨면: npx @google/clasp open-script → 아무 함수나 실행 → 승인)
  2. 휴대폰에서 앱을 열고 이 주소를 붙여넣으면 나머지는 앱이 안내합니다`);
}

function deploy() {
  const id = readEnv().YARK_DEPLOYMENT_ID;
  if (!id) {
    console.error('✗ .env에 YARK_DEPLOYMENT_ID가 없습니다. 처음이면 npm run gas:init');
    process.exit(1);
  }
  console.log('▶ 코드 올리기');
  clasp(['push', '--force']);
  console.log('▶ 같은 배포를 새 버전으로');
  clasp(['update-deployment', id, '--description', new Date().toISOString().slice(0, 10)]);
  console.log(`✓ 반영됨: ${webAppUrl(id)}`);
}

const command = process.argv[2];
if (command === 'init') init();
else if (command === 'deploy') deploy();
else {
  console.error('사용: node scripts/gas.mjs init | deploy');
  process.exit(1);
}
