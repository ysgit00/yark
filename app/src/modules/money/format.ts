const won = new Intl.NumberFormat('ko-KR');

export const formatWon = (n: number) => `${won.format(n)}원`;

export const formatDate = (date: string) => {
  const [, m, d] = date.split('-');
  return `${Number(m)}월 ${Number(d)}일`;
};
