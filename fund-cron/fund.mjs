// 펀드 기준가를 금융투자협회 공시에서 받아 시트(prices)에 넣는다.
// 협회 사이트는 해외 IP를 막아서 서울 리전 Vercel 함수(api/fund-prices.mjs)가 매일 실행한다.
// 로그에는 개수만 남기고 코드·금액은 남기지 않는다.

const ymd = (d) => d.toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' }).replaceAll('-', '');

/** 최근 10일 기준가 중 가장 최근 것 (1000좌당 원) */
async function fundNav(code) {
  const to = new Date();
  const from = new Date(to.getTime() - 10 * 86_400_000);
  const xml = '<?xml version="1.0" encoding="utf-8"?><message><proframeHeader><pfmAppName>FS-DIS2</pfmAppName>' +
    '<pfmSvcName>DISFundStdPrcStutSO</pfmSvcName><pfmFnName>select</pfmFnName></proframeHeader><systemHeader></systemHeader>' +
    `<DISCondFuncDTO><tmpV30>${ymd(from)}</tmpV30><tmpV31>${ymd(to)}</tmpV31><tmpV10>0</tmpV10><tmpV12>${code}</tmpV12></DISCondFuncDTO></message>`;
  for (let i = 0; ; i++) {
    try {
      const res = await fetch('https://dis.kofia.or.kr/proframeWeb/XMLSERVICES/', {
        method: 'POST',
        headers: { 'Content-Type': 'text/xml; charset=utf-8', Referer: 'https://dis.kofia.or.kr/' },
        body: xml,
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const m = /<tmpV1>(\d{8})<\/tmpV1>\s*<tmpV2>([\d.]+)<\/tmpV2>/.exec(await res.text());
      if (!m) throw new Error('기준가 없음');
      return { price: Number(m[2]), date: `${m[1].slice(0, 4)}-${m[1].slice(4, 6)}-${m[1].slice(6)}` };
    } catch (err) {
      if (i === 2) throw err;
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}

/** 시트의 펀드 목록을 받아 기준가를 넣는다. 반환: { total, updated, errors } (코드는 담지 않는다) */
export async function refreshFunds({ url, token }) {
  if (!url || !token) throw new Error('YARK_API_URL, YARK_TOKEN 필요');
  const api = async (body) => {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ token, ...body }) });
    const out = await res.json();
    if (!out.ok) throw new Error(`API: ${out.error}`);
    return out;
  };
  const { symbols } = await api({ op: 'fundSymbols' });
  const fetchedAt = new Date().toISOString();
  const rows = [];
  const errors = [];
  await Promise.all(symbols.map(async (symbol) => {
    try {
      const { price, date } = await fundNav(symbol.slice(5));
      const row = { price, currency: 'KRW', date, fetchedAt };
      rows.push({ id: symbol, ...row }, { id: `${symbol}@${date.slice(0, 7)}`, ...row });
    } catch (err) {
      errors.push(err.message);
    }
  }));
  if (rows.length) await api({ op: 'save', table: 'prices', rows });
  return { total: symbols.length, updated: rows.length / 2, errors };
}
