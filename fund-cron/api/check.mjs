// 설정 점검용 (임시): 배포된 커밋·리전과 환경변수가 들어 있는지만 보여준다. 값은 길이와 해시 앞 6자리만.
import { createHash } from 'node:crypto';

const fp = (v) => (v ? { length: v.length, sha6: createHash('sha256').update(v).digest('hex').slice(0, 6) } : null);

export function GET() {
  return Response.json({
    commit: (process.env.VERCEL_GIT_COMMIT_SHA ?? '').slice(0, 7),
    region: process.env.VERCEL_REGION ?? null,
    CRON_SECRET: fp(process.env.CRON_SECRET),
    YARK_API_URL: Boolean(process.env.YARK_API_URL),
    YARK_TOKEN: Boolean(process.env.YARK_TOKEN),
  });
}
