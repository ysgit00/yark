// 예스24: 책 검색(서버가 API 키를 갖고 대신 부른다)과 책등 이미지. 이미지는 저장하지 않고 상품 번호로 그때그때 받는다
import { call } from '../../core/api';
import { splitAuthors } from './domain/edit';
import { spineWidth } from './domain/shelf';

export interface FoundBook {
  itemId: number;
  title: string;
  author: string;
  translator: string;
  publisher: string;
  /** 'YYYYMMDD' */
  publishDate: string;
  pages: number | null;
}

export const coverUrl = (itemId: number) => `https://image.yes24.com/goods/${itemId}/L`;
export const productUrl = (itemId: number) => `https://www.yes24.com/product/goods/${itemId}`;
const spineUrl = (itemId: number) => `https://image.yes24.com/goods/${itemId}/SIDE/L`;

const MESSAGES: [pattern: RegExp, message: string][] = [
  [/unknown op/, '서버를 새 버전으로 올려야 검색할 수 있어요 (npm run gas:deploy)'],
  [/YES24_API_KEY|AUTH_00/, '서버에 넣은 예스24 API 키를 확인하세요'],
  [/HTTP 429/, '오늘 검색 한도를 넘었어요'],
];

export async function searchBooks(query: string): Promise<FoundBook[]> {
  try {
    const { items } = await call<{ items: FoundBook[] }>({ op: 'searchBooks', query });
    return items.map((b) => ({ ...b, ...splitAuthors(b.author) }));
  } catch (e) {
    const text = (e as Error).message;
    throw new Error(MESSAGES.find(([p]) => p.test(text))?.[1] ?? '검색하지 못했어요. 잠시 뒤 다시 해 보세요');
  }
}

export interface SpineImage {
  /** 도트로 줄인 책등 (PNG data URL) */
  pixel: string;
  original: string;
  /** 너비 ÷ 높이 */
  ratio: number;
}

const DOTS = 120; // 책등 높이 180px ÷ 1.5px
const spines = new Map<string, Promise<SpineImage | null>>();

/** 책등 이미지. 두께는 쪽수에 맞춰 가로로 늘이거나 줄이고, 쪽수를 모르면 사진 비율대로. 등록된 책등이 없거나 못 받으면 null */
export function spineImage(itemId: number, pages: number | null): Promise<SpineImage | null> {
  const key = `${itemId}:${pages ?? ''}`;
  let found = spines.get(key);
  if (!found) {
    found = loadSpine(itemId, pages).catch(() => {
      spines.delete(key); // 연결이 끊겼던 것일 수 있으니 다음에 다시 받는다
      return null;
    });
    spines.set(key, found);
  }
  return found;
}

async function loadSpine(itemId: number, pages: number | null): Promise<SpineImage | null> {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = spineUrl(itemId);
  await img.decode();
  const ratio = img.naturalWidth / img.naturalHeight;
  if (ratio > 0.5) return null; // 책등이 없으면 '이미지 준비중' 그림(280×400)이 온다

  const canvas = document.createElement('canvas');
  canvas.height = DOTS;
  canvas.width = pages ? Math.round(spineWidth(pages) / 1.5) : Math.max(6, Math.round(DOTS * ratio));
  const g = canvas.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, 0, 0, canvas.width, canvas.height);
  const d = g.getImageData(0, 0, canvas.width, canvas.height);
  const step = 255 / 7; // 채널마다 8단계
  for (let i = 0; i < d.data.length; i++) {
    if (i % 4 === 3) continue;
    d.data[i] = Math.round(Math.min(255, Math.max(0, (d.data[i]! - 128) * 1.15 + 128)) / step) * step;
  }
  g.putImageData(d, 0, 0);
  return { pixel: canvas.toDataURL(), original: img.src, ratio: canvas.width / DOTS };
}
