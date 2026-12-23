export interface Book {
  id: string;
  title: string;
  author: string | null;
  /** 옮긴이 */
  translator: string | null;
  pages: number | null;
  /** 완독일을 모르는 책 때문에 날짜와 따로 둔다 */
  status: 'reading' | 'done';
  startedAt: string | null;
  finishedAt: string | null;
  currentPage: number;
  /** 0.5 단위, 최대 5 */
  rating: number | null;
  review: string | null;
  /** 책등 색 이름. 비우면 id로 고른다 */
  color: string | null;
  /** 예스24 상품 번호 (표지·책등·상품 링크) */
  itemId: number | null;
  createdAt: string;
}
