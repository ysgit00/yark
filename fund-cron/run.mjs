// 손으로 한 번 돌리기 (한국 IP에서): node --env-file=../.env run.mjs
import { refreshFunds } from './fund.mjs';

const r = await refreshFunds({ url: process.env.YARK_API_URL, token: process.env.YARK_TOKEN });
console.log(`펀드 ${r.total}개 중 ${r.updated}개 갱신`, r.errors);
