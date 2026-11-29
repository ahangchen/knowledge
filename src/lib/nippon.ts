/**
 * 日本传统色（nipponcolors.com）调色板。
 * 文章与分类只用两个色系：绿色系与橙色系（含主题色 kokikuchinashi），高亮色 rikancha 为橄榄色中性色，其余为纸色 / 灰色中性色。
 * 首页知识图谱是唯一的例外：树干 / 树枝用褐色（鳶、雀茶，色相仍在橙色段），叶子有绿 / 橙 / 红三色（赤紅）。
 * 不要加入蓝色、紫色、黄色等其他色系。
 */
export const NIPPON = {
  // 高亮
  rikancha: '#616138', // 璃寛茶（高亮色，橄榄色中性色）
  // 中性色
  shironeri: '#FCFAF2', // 白練（页面底色）
  gofun: '#FFFFFB', // 胡粉（卡片 / 纸面）
  torinoko: '#DAC9A6', // 鳥の子（柔和的底色）
  sumi: '#1C1C1C', // 墨（正文）
  aisumicha: '#373C38', // 藍墨茶（次级正文）
  sunezumi: '#787D7B', // 素鼠（弱化文字）
  shironezumi: '#BDC0BA', // 白鼠（分割线 / 边框）
  haizakura: '#D7C4BB', // 灰桜
  // 绿色系（由深到浅，色相 141–151°）
  tokiwa: '#1B813E', // 常磐
  midori: '#227D51', // 緑
  wakatake: '#5DAC81', // 若竹
  byakuroku: '#A8D8B9', // 白緑（淡色底 / 浅色分类）
  // 橙色系（由深到浅，色相 21–30°）
  taisya: '#A36336', // 代赭（深，适合做文字色）
  kohaku: '#CA7A2C', // 琥珀
  kokikuchinashi: '#FB9966', // 深支子（主题色）
  kanzo: '#FC9F4D', // 萱草
  usugaki: '#ECB88A', // 薄柿（淡色底）
  // 树干 / 树枝（仅首页知识图谱，色相 21–22°，是橙色系的深褐一端）
  tobi: '#724832', // 鳶（树干）
  suzumecha: '#8F5A3C', // 雀茶（树枝）
  // 红色（仅首页知识图谱的叶子）
  akabeni: '#CB4042', // 赤紅
} as const;

/** 首页知识图谱里叶子的颜色（tree.json 一级节点的 `leaf` 字段） */
export const LEAF_TONES = { green: 'wakatake', orange: 'kanzo', red: 'akabeni' } as const;

export type NipponKey = keyof typeof NIPPON;

export const NIPPON_NAMES: Record<NipponKey, { jp: string; romaji: string }> = {
  kokikuchinashi: { jp: '深支子', romaji: 'KOKIKUCHINASHI' },
  rikancha: { jp: '璃寛茶', romaji: 'RIKANCHA' },
  shironeri: { jp: '白練', romaji: 'SHIRONERI' },
  gofun: { jp: '胡粉', romaji: 'GOFUN' },
  torinoko: { jp: '鳥の子', romaji: 'TORINOKO' },
  sumi: { jp: '墨', romaji: 'SUMI' },
  aisumicha: { jp: '藍墨茶', romaji: 'AISUMICHA' },
  sunezumi: { jp: '素鼠', romaji: 'SUNEZUMI' },
  shironezumi: { jp: '白鼠', romaji: 'SHIRONEZUMI' },
  haizakura: { jp: '灰桜', romaji: 'HAIZAKURA' },
  tokiwa: { jp: '常磐', romaji: 'TOKIWA' },
  midori: { jp: '緑', romaji: 'MIDORI' },
  wakatake: { jp: '若竹', romaji: 'WAKATAKE' },
  byakuroku: { jp: '白緑', romaji: 'BYAKUROKU' },
  taisya: { jp: '代赭', romaji: 'TAISYA' },
  kohaku: { jp: '琥珀', romaji: 'KOHAKU' },
  kanzo: { jp: '萱草', romaji: 'KANZO' },
  usugaki: { jp: '薄柿', romaji: 'USUGAKI' },
  tobi: { jp: '鳶', romaji: 'TOBI' },
  suzumecha: { jp: '雀茶', romaji: 'SUZUMECHA' },
  akabeni: { jp: '赤紅', romaji: 'AKABENI' },
};

/** 分类没有指定颜色时，按顺序轮换使用的配色。 */
export const CATEGORY_FALLBACKS: NipponKey[] = [
  'tokiwa',
  'kokikuchinashi',
  'midori',
  'kohaku',
  'wakatake',
  'taisya',
  'byakuroku',
  'kanzo',
  'usugaki',
];

/** 把颜色键（调色板键名或 #hex）解析成 hex。 */
export function resolveColor(key?: string, fallback: string = NIPPON.kokikuchinashi): string {
  if (!key) return fallback;
  if (key.startsWith('#')) return key;
  const v = NIPPON[key as NipponKey];
  return v ?? fallback;
}

/**
 * 把分类色转成可当文字用的深色：本身够深就原样返回；太浅则换成同一色系的深色（橙 → 代赭，绿 → 常磐）。
 */
export function deepAccent(hex: string): string {
  const n = parseInt(hex.replace('#', ''), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  if (lum <= 0.55) return hex;
  return r > g ? NIPPON.taisya : NIPPON.tokiwa;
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
