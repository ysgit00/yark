// 픽셀 아이콘. 글자 하나 = 도트 하나.
// k = 테두리, a = 아이콘 색, b = 흰색, c = 연보라. '.' = 빈칸

/** 한 색(currentColor) 아이콘(대부분 10×9): 탭·버튼용 */
export const GLYPHS: Record<string, string[]> = {
  home: ['....##....', '...####...', '..######..', '.########.', '##########', '.##....##.', '.##.##.##.', '.##.##.##.', '.########.'],
  history: ['#########.', '#.......#.', '#.##.##.#.', '#.......#.', '#.##.##.#.', '#.......#.', '#.##.##.#.', '#.......#.', '#########.'],
  stats: ['........##', '........##', '....##..##', '....##..##', '##..##..##', '##..##..##', '##..##..##', '##########', '..........'],
  assets: ['...####...', '..#....#..', '.########.', '#........#', '#..####..#', '#........#', '#..####..#', '#........#', '.########.'],
  settings: ['............', '.###........', '############', '.###........', '............', '......###...', '############', '......###...', '............', '...###......', '############', '...###......'], // 슬라이더(조절)
  edit: ['.......##..', '......#..#.', '.....#.#..#', '....#...##.', '...#...#...', '..#...#....', '.#...#.....', '.##.#......', '.###.......', '...........'],
  star: ['.....#.....', '.....#.....', '....###....', '....###....', '###########', '.#########.', '..#######..', '..#######..', '.####.####.', '.##.....##.'],
  check: ['........##', '.......##.', '......##..', '##...##...', '.##.##....', '..###.....', '...#......'],
  up: ['....##....', '...####...', '..##..##..', '.##....##.', '##......##'],
  down: ['##......##', '.##....##.', '..##..##..', '...####...', '....##....'],
  left: ['.....##...', '....##....', '...##.....', '..##......', '.##.......', '..##......', '...##.....', '....##....', '.....##...'],
  right: ['...##.....', '....##....', '.....##...', '......##..', '.......##.', '......##..', '.....##...', '....##....', '...##.....'],
  plus: ['....##....', '....##....', '....##....', '##########', '##########', '....##....', '....##....', '....##....', '..........'],
  search: ['..####....', '.##..##...', '##....##..', '##....##..', '##....##..', '.##..##...', '..######..', '.....####.', '......####', '.......##.'],
  ban: ['...#####...', '..#######..', '.###...###.', '####....###', '##..#....##', '##...#...##', '##....#..##', '###....####', '.###...###.', '..#######..', '...#####...'], // 금지: 정산 안 받기
  doc: ['.######...', '.#....##..', '.#.....##.', '.#.####.#.', '.#......#.', '.#.####.#.', '.#......#.', '.#.###..#.', '.########.'],
  planet: [
    '...........##########...........',
    '.........######################.',
    '........########################',
    '........########################',
    '.......##################..#####',
    '.......##################...###.',
    '.......##################..####.',
    '.......##################..####.',
    '.....###################.####...',
    '...##################...###.....',
    '.####..##################.......',
    '.####..############..####.......',
    '.###...#########...######.......',
    '#####...........#########.......',
    '########################........',
    '########################........',
    '.######################.........',
    '...........##########...........',
  ], // 앱 표시: favicon-32.png 행성의 실루엣, 고리 앞쪽 위에 한 줄 틈. 32×18
};

/** 여러 색 아이콘 12×12: 카테고리용 */
export const SPRITES: Record<string, { a: string; rows: string[] }> = {
  rice: { a: '#5FD6C6', rows: ['............', '...cccccc...', '..cbbbbbbc..', '.cbbbbbbbbc.', 'kkkkkkkkkkkk', 'kaaaaaaaaaak', '.kaaaaaaaak.', '.kaaaaaaaak.', '..kaaaaaak..', '...kkkkkk...', '...kaaaak...', '...kkkkkk...'] },
  coffee: { a: '#FFB36B', rows: ['..c..c......', '...c..c.....', '..c..c......', '............', 'kkkkkkkkk...', 'kbbbbbbbkkk.', 'kaaaaaaak.k.', 'kaaaaaaak.k.', 'kaaaaaaakkk.', '.kaaaaak....', '..kkkkk.....', 'kkkkkkkkkk..'] },
  cart: { a: '#7FC4FF', rows: ['kk..........', '.k..........', '.kkkkkkkkkkk', '.kaaaaaaaaak', '..kaaaaaaak.', '..kaaaaaaak.', '...kkkkkkkk.', '...k........', '...kkkkkkkk.', '............', '...kk...kk..', '...kk...kk..'] },
  bus: { a: '#FFE27A', rows: ['............', '..kkkkkkkk..', '.kaaaaaaaak.', '.kbbbbbbbbk.', '.kbbbbbbbbk.', '.kbbbbbbbbk.', '.kaaaaaaaak.', '.kakaaaakak.', '.kaaaaaaaak.', '.kkkkkkkkkk.', '..kk....kk..', '............'] },
  house: { a: '#FF8CC0', rows: ['.....kk.....', '....kaak....', '...kaaaak...', '..kaaaaaak..', '.kaaaaaaaak.', 'kkkkkkkkkkkk', '.kbbbbbbbbk.', '.kbkkbbbbbk.', '.kbkkbkkkbk.', '.kbbbbkakbk.', '.kbbbbkakbk.', '.kkkkkkkkkk.'] },
  phone: { a: '#B7A2FF', rows: ['...kkkkkk...', '..kaaaaaak..', '..kbbbbbbk..', '..kbbbbbbk..', '..kbbbbbbk..', '..kbbbbbbk..', '..kbbbbbbk..', '..kbbbbbbk..', '..kaaaaaak..', '..kaakkaak..', '..kaaaaaak..', '...kkkkkk...'] },
  health: { a: '#FF6B6B', rows: ['............', '....kkkk....', '....kaak....', '....kaak....', '.kkkkaakkkk.', '.kaaaaaaaak.', '.kaaaaaaaak.', '.kkkkaakkkk.', '....kaak....', '....kaak....', '....kkkk....', '............'] },
  shirt: { a: '#5FD6C6', rows: ['............', '..kkk..kkk..', '.kaaakkaaak.', 'kaaaaaaaaaak', 'kaakaaaakaak', 'kkkkaaaakkkk', '...kaaaak...', '...kaaaak...', '...kaaaak...', '...kaaaak...', '...kkkkkk...', '............'] },
  film: { a: '#B7A2FF', rows: ['............', '.kkkkkkkkkk.', '.kbbkkbbkkk.', '.kkkkkkkkkk.', '.kaaaaaaaak.', '.kaaaaaaaak.', '.kaaabaaaak.', '.kaaabbaaak.', '.kaaabaaaak.', '.kaaaaaaaak.', '.kkkkkkkkkk.', '............'] },
  gift: { a: '#FF5FA2', rows: ['..kkk..kkk..', '.kbbbkkbbbk.', '..kkkbbkkk..', 'kkkkkbbkkkkk', 'kaaaabbaaaak', 'kkkkkbbkkkkk', '.kaaabbaaak.', '.kaaabbaaak.', '.kaaabbaaak.', '.kaaabbaaak.', '.kkkkkkkkkk.', '............'] },
  book: { a: '#7FC4FF', rows: ['............', '.kkkkkkkkkk.', '.kaaaaaaaak.', '.kakkkkkkak.', '.kaaaaaaaak.', '.kaaaaaaaak.', '.kaaaaaaaak.', '.kaaaaaaaak.', '.kkkkkkkkkk.', '.kbbbbbbbbk.', '.kkkkkkkkkk.', '............'] },
  question: { a: '#FFE27A', rows: ['............', '...kkkkkk...', '..kaaaaaak..', '..kaakkaak..', '..kkk.kaak..', '.....kaak...', '....kaak....', '....kaak....', '....kkkk....', '....kaak....', '....kkkk....', '............'] },
  bill: { a: '#5FD6C6', rows: ['............', '............', 'kkkkkkkkkkkk', 'kaaaaaaaaaak', 'kaaaakkaaaak', 'kakakbbkakak', 'kakakbbkakak', 'kaaaakkaaaak', 'kaaaaaaaaaak', 'kkkkkkkkkkkk', '............', '............'] },
  coin: { a: '#FFE27A', rows: ['............', '...kkkkkk...', '..kaaaaaak..', '.kaakkkkaak.', '.kakbaaaakak', '.kakaaaaakak', '.kakaaaaakak', '.kakaaaaakak', '.kaakkkkaak.', '..kaaaaaak..', '...kkkkkk...', '............'] },
  up: { a: '#5FD6C6', rows: ['............', '.....kk.....', '....kaak....', '...kaaaak...', '..kaaaaaak..', '.kkkaaaakkk.', '...kaaaak...', '...kaaaak...', '...kaaaak...', '...kkkkkk...', '............', '............'] },
  heart: { a: '#FF5FA2', rows: ['............', '.kkkk..kkkk.', 'kabaakkaaaak', 'kbaaaaaaaaak', 'kaaaaaaaaaak', '.kaaaaaaaak.', '..kaaaaaak..', '...kaaaak...', '....kaak....', '.....kk.....', '............', '............'] },
  transfer: { a: '#7FC4FF', rows: ['............', '........k...', 'kkkkkkkkak..', 'kaaaaaaaaak.', 'kkkkkkkkak..', '........k...', '...k........', '..kakkkkkkkk', '.kaaaaaaaaak', '..kakkkkkkkk', '...k........', '............'] },
  scale: { a: '#B7A2FF', rows: ['............', '.....kk.....', '.kkkkkkkkkk.', '.k...kk...k.', 'k.k..kk..k.k', 'kkkk.kk.kkkk', 'kaak.kk.kaak', '.kk..kk..kk.', '.....kk.....', '....kkkk....', '...kaaaak...', '...kkkkkk...'] },
};

/** 시트에는 이모지를 그대로 두고, 아는 이모지만 픽셀로 그린다. 앞쪽부터 아이콘 고르기에 나온다 */
export const EMOJI_SPRITE: Record<string, string> = {
  '🍚': 'rice', '☕': 'coffee', '🛒': 'cart', '🚇': 'bus', '🏠': 'house', '📱': 'phone', '🏥': 'health', '👕': 'shirt',
  '🎬': 'film', '🎁': 'gift', '📚': 'book', '❓': 'question', '💰': 'bill', '🪙': 'coin', '➕': 'up', '🤝': 'heart',
  '🔁': 'transfer', '⚖️': 'scale',
};

/** 카테고리 편집에서 고를 수 있는 아이콘 (이체·잔액 맞춤 전용은 뺀다) */
export const PICKABLE_ICONS = Object.keys(EMOJI_SPRITE).filter((e) => e !== '🔁' && e !== '⚖️');

const COLORS: Record<string, string> = { k: '#2A1B4A', b: '#FFFFFF', c: '#C9B8F5' };

function toPaths(rows: string[], color: (ch: string) => string) {
  const byColor = new Map<string, string>();
  rows.forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch === '.') return;
    const fill = color(ch);
    byColor.set(fill, (byColor.get(fill) ?? '') + `M${x} ${y}h1v1h-1z`);
  }));
  return [...byColor].map(([fill, d]) => ({ fill, d }));
}

export function glyph(name: string) {
  const rows = GLYPHS[name] ?? [];
  return { width: rows[0]?.length ?? 10, height: rows.length, layers: toPaths(rows, () => 'currentColor') };
}

/** 이모지에 맞는 카테고리 픽셀 아이콘. 모르는 이모지면 null */
export function sprite(emoji: string | null | undefined) {
  const s = emoji ? SPRITES[EMOJI_SPRITE[emoji] ?? ''] : undefined;
  if (!s) return null;
  return { width: 12, height: 12, layers: toPaths(s.rows, (ch) => (ch === 'a' ? s.a : COLORS[ch]!)) };
}
