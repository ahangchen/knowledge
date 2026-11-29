/**
 * 日本传统色（nipponcolors.com）调色板。
 * 主题色 kokikuchinashi，高亮色 rikancha，其余为中性色与分类配色。
 */
export const NIPPON = {
  // 主题 / 高亮
  kokikuchinashi: '#FB9966', // 深支子（主题色）
  rikancha: '#616138', // 璃寛茶（高亮色）
  // 中性色
  shironeri: '#FCFAF2', // 白練（页面底色）
  gofun: '#FFFFFB', // 胡粉（卡片 / 纸面）
  torinoko: '#DAC9A6', // 鳥の子（柔和的底色）
  shiracha: '#BC9F77', // 白茶
  sumi: '#1C1C1C', // 墨（正文）
  aisumicha: '#373C38', // 藍墨茶（次级正文）
  sunezumi: '#787D7B', // 素鼠（弱化文字）
  shironezumi: '#BDC0BA', // 白鼠（分割线 / 边框）
  haizakura: '#D7C4BB', // 灰桜
  // 分类配色：绿色系为主（用户要求不用蓝色系）
  tokiwa: '#1B813E', // 常磐
  midori: '#227D51', // 緑
  moegi: '#7BA23F', // 萌黄（另见下）
  yanagizome: '#91AD70', // 柳染
  chitosemidori: '#36563C', // 千歳緑
  yamabuki: '#FFB11B', // 山吹
  kohaku: '#CA7A2C', // 琥珀
  wakatake: '#5DAC81', // 若竹
  kurenai: '#CB1B45', // 紅
  byakuroku: '#A8D8B9', // 白緑
} as const;

export type NipponKey = keyof typeof NIPPON;

export const NIPPON_NAMES: Record<NipponKey, { jp: string; romaji: string }> = {
  kokikuchinashi: { jp: '深支子', romaji: 'KOKIKUCHINASHI' },
  rikancha: { jp: '璃寛茶', romaji: 'RIKANCHA' },
  shironeri: { jp: '白練', romaji: 'SHIRONERI' },
  gofun: { jp: '胡粉', romaji: 'GOFUN' },
  torinoko: { jp: '鳥の子', romaji: 'TORINOKO' },
  shiracha: { jp: '白茶', romaji: 'SHIRACHA' },
  sumi: { jp: '墨', romaji: 'SUMI' },
  aisumicha: { jp: '藍墨茶', romaji: 'AISUMICHA' },
  sunezumi: { jp: '素鼠', romaji: 'SUNEZUMI' },
  shironezumi: { jp: '白鼠', romaji: 'SHIRONEZUMI' },
  haizakura: { jp: '灰桜', romaji: 'HAIZAKURA' },
  tokiwa: { jp: '常磐', romaji: 'TOKIWA' },
  midori: { jp: '緑', romaji: 'MIDORI' },
  moegi: { jp: '萌黄', romaji: 'MOEGI' },
  yanagizome: { jp: '柳染', romaji: 'YANAGIZOME' },
  chitosemidori: { jp: '千歳緑', romaji: 'CHITOSEMIDORI' },
  yamabuki: { jp: '山吹', romaji: 'YAMABUKI' },
  kohaku: { jp: '琥珀', romaji: 'KOHAKU' },
  wakatake: { jp: '若竹', romaji: 'WAKATAKE' },
  kurenai: { jp: '紅', romaji: 'KURENAI' },
  byakuroku: { jp: '白緑', romaji: 'BYAKUROKU' },
};

/** 分类没有指定颜色时，按顺序轮换使用的配色。 */
export const CATEGORY_FALLBACKS: NipponKey[] = [
  'tokiwa',
  'moegi',
  'midori',
  'yamabuki',
  'kohaku',
  'yanagizome',
  'kurenai',
  'chitosemidori',
  'byakuroku',
];

/** 把颜色键（调色板键名或 #hex）解析成 hex。 */
export function resolveColor(key?: string, fallback: string = NIPPON.kokikuchinashi): string {
  if (!key) return fallback;
  if (key.startsWith('#')) return key;
  const v = NIPPON[key as NipponKey];
  return v ?? fallback;
}

/** 给 hex 颜色加透明度，返回 rgba()。 */
export function alpha(hex: string, a: number): string {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

/** 判断一个深色背景上应该用深色还是浅色文字。 */
export function readableOn(hex: string): string {
  const h = hex.replace('#', '');
  const n = parseInt(h, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.72 ? NIPPON.sumi : NIPPON.gofun;
}
