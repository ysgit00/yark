// Vercel 예약 실행(vercel.json crons)이 매일 부른다. CRON_SECRET이 맞는 요청만 받는다.
import { refreshFunds } from '../fund.mjs';

export async function GET(request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return new Response('Unauthorized', { status: 401 });
  }
  try {
    const result = await refreshFunds({ url: process.env.YARK_API_URL, token: process.env.YARK_TOKEN });
    console.log(`펀드 ${result.total}개 중 ${result.updated}개 갱신`, result.errors);
    return Response.json(result, { status: result.errors.length ? 502 : 200 });
  } catch (err) {
    console.error(err.message);
    return Response.json({ error: err.message }, { status: 500 });
  }
}
