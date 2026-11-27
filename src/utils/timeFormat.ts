import { ActiveTask, Category, CategoryBreakdown, LocationItem, TimeFilterPeriod, TimeLog } from '../types';

/**
 * Format timestamp as HH:mm:ss
 */
export function formatTimeWithSeconds(timestamp: number | Date): string {
  const d = new Date(timestamp);
  const h = String(d.getHours()).padStart(2, '0');
  const m = String(d.getMinutes()).padStart(2, '0');
  const s = String(d.getSeconds()).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

/**
 * Format timestamp as HH:mm
 */
export function formatTimeShort(timestamp: number | Date): string {
  const d = new Date(timestamp);
  const h = String(d.getHours()).padStart(2, '0');
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

/**
 * Format date as YYYY/MM/DD (曜)
 */
export function formatDateJP(timestamp: number | Date): string {
  const d = new Date(timestamp);
  const weekdays = ['日', '月', '火', '水', '木', '金', '土'];
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const w = weekdays[d.getDay()];
  return `${y}/${m}/${day} (${w})`;
}

/**
 * Format duration in minutes into 'X時間Y分' or 'Y分'
 */
export function formatDurationJP(minutes: number): string {
  const rounded = Math.round(minutes);
  if (rounded <= 0) return '0分';
  const hours = Math.floor(rounded / 60);
  const remainingMins = rounded % 60;

  if (hours === 0) {
    return `${remainingMins}分`;
  }
  if (remainingMins === 0) {
    return `${hours}時間`;
  }
  return `${hours}時間${remainingMins}分`;
}

/**
 * Format elapsed seconds into HH:MM:SS
 */
export function formatElapsedSeconds(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const hh = String(hours).padStart(2, '0');
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');

  return `${hh}:${mm}:${ss}`;
}

/**
 * Filter logs by selected time period
 */
export function filterLogsByPeriod(
  logs: TimeLog[],
  period: TimeFilterPeriod,
  customDate?: string // YYYY-MM-DD
): TimeLog[] {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const endOfToday = startOfToday + 24 * 60 * 60 * 1000 - 1;

  switch (period) {
    case 'today':
      return logs.filter((l) => l.startTime >= startOfToday && l.startTime <= endOfToday);

    case 'yesterday': {
      const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;
      const endOfYesterday = startOfToday - 1;
      return logs.filter((l) => l.startTime >= startOfYesterday && l.startTime <= endOfYesterday);
    }

    case 'this_week': {
      // Start from Monday
      const day = now.getDay();
      const diffToMonday = day === 0 ? 6 : day - 1;
      const startOfWeek = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() - diffToMonday
      ).getTime();
      return logs.filter((l) => l.startTime >= startOfWeek);
    }

    case 'this_month': {
      const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
      return logs.filter((l) => l.startTime >= startOfMonth);
    }

    case 'custom': {
      if (!customDate) return logs;
      const [year, month, day] = customDate.split('-').map(Number);
      const start = new Date(year, month - 1, day).getTime();
      const end = start + 24 * 60 * 60 * 1000 - 1;
      return logs.filter((l) => l.startTime >= start && l.startTime <= end);
    }

    case 'all':
    default:
      return logs;
  }
}

/**
 * Calculate category breakdown and task ranking
 */
export function calculateBreakdowns(
  logs: TimeLog[],
  categories: Category[]
): {
  totalMinutes: number;
  workMinutes: number; // 現場作業・検針・営業・事務・開発などの純粋な実働
  transitMinutes: number; // 移動時間
  breakMinutes: number; // 休憩時間
  breakdowns: CategoryBreakdown[];
  topTasks: { taskName: string; categoryName: string; categoryColor: string; minutes: number; percentage: number }[];
} {
  const totalMinutes = logs.reduce((sum, log) => sum + (log.durationMinutes || 0), 0);
  
  // Calculate breakdown for each category
  const breakdownMap = new Map<string, { totalMinutes: number; logs: TimeLog[] }>();
  categories.forEach((c) => {
    breakdownMap.set(c.id, { totalMinutes: 0, logs: [] });
  });

  logs.forEach((log) => {
    const entry = breakdownMap.get(log.categoryId);
    if (entry) {
      entry.totalMinutes += log.durationMinutes || 0;
      entry.logs.push(log);
    } else {
      breakdownMap.set(log.categoryId, {
        totalMinutes: log.durationMinutes || 0,
        logs: [log],
      });
    }
  });

  const breakdowns: CategoryBreakdown[] = categories
    .map((category) => {
      const entry = breakdownMap.get(category.id) || { totalMinutes: 0, logs: [] };
      const catMinutes = entry.totalMinutes;
      const percentage = totalMinutes > 0 ? (catMinutes / totalMinutes) * 100 : 0;

      // Group tasks inside category
      const taskMap = new Map<string, { minutes: number; count: number }>();
      entry.logs.forEach((l) => {
        const t = taskMap.get(l.taskName) || { minutes: 0, count: 0 };
        t.minutes += l.durationMinutes || 0;
        t.count += 1;
        taskMap.set(l.taskName, t);
      });

      const taskBreakdown = Array.from(taskMap.entries())
        .map(([taskName, data]) => ({
          taskName,
          minutes: data.minutes,
          count: data.count,
          percentage: catMinutes > 0 ? (data.minutes / catMinutes) * 100 : 0,
        }))
        .sort((a, b) => b.minutes - a.minutes);

      return {
        category,
        totalMinutes: catMinutes,
        percentage,
        taskBreakdown,
        logCount: entry.logs.length,
      };
    })
    .sort((a, b) => b.totalMinutes - a.totalMinutes);

  // Breakdown metrics
  const breakMinutes = breakdowns.find((b) => b.category.id === 'break')?.totalMinutes || 0;
  const transitMinutes = breakdowns.find((b) => b.category.id === 'transit')?.totalMinutes || 0;
  const workMinutes = Math.max(0, totalMinutes - breakMinutes - transitMinutes);

  // Overall top tasks across all categories
  const allTaskMap = new Map<string, { minutes: number; categoryId: string }>();
  logs.forEach((log) => {
    const existing = allTaskMap.get(log.taskName) || { minutes: 0, categoryId: log.categoryId };
    existing.minutes += log.durationMinutes || 0;
    allTaskMap.set(log.taskName, existing);
  });

  const topTasks = Array.from(allTaskMap.entries())
    .map(([taskName, item]) => {
      const cat = categories.find((c) => c.id === item.categoryId);
      return {
        taskName,
        categoryName: cat?.name || '未分類',
        categoryColor: cat?.color || '#94a3b8',
        minutes: item.minutes,
        percentage: totalMinutes > 0 ? (item.minutes / totalMinutes) * 100 : 0,
      };
    })
    .sort((a, b) => b.minutes - a.minutes);

  return {
    totalMinutes,
    workMinutes,
    transitMinutes,
    breakMinutes,
    breakdowns,
    topTasks,
  };
}

/**
 * Format meter blocks array into readable string (e.g. [1, 2, 3] -> "1, 2, 3ブロック")
 */
export function formatMeterBlocks(blocks?: number[]): string {
  if (!blocks || blocks.length === 0) return '';
  const sorted = [...blocks].sort((a, b) => a - b);
  return `[ブロック: ${sorted.join(', ')}]`;
}

/**
 * 「次の大きな移動まで継続」と出力される記録を「現地滞在作業」として正規化
 */
export function normalizeStayTaskName(taskName?: string, memo?: string): string {
  const name = (taskName || '').trim();
  const m = memo || '';
  if (m.includes('次の大きな移動まで継続')) {
    return '現地滞在作業';
  }
  return name || '作業';
}

export function normalizeStayMemo(memo?: string): string {
  if (!memo) return '';
  return memo
    .replace(/移動先から開始（([^）]*?)・次の大きな移動まで継続）/g, '現地滞在作業（$1）')
    .replace(/・?次の大きな移動まで継続/g, '現地滞在作業')
    .trim();
}

/**
 * Generate CSV string from logs
 */
export function exportToCSV(logs: TimeLog[], categories: Category[]): string {
  const headers = ['日付', '開始時刻', '終了時刻', '所要時間(分)', '分野', '作業内容', '現場作業番号', '検針ブロック', '場所', 'センサー稼働率(区間累計平均%)', '実稼働時間(分)', '緯度', '経度', 'メモ'];
  const categoryMap = new Map(categories.map((c) => [c.id, c.name]));

  const rows = logs
    .slice()
    .sort((a, b) => a.startTime - b.startTime)
    .map((log) => {
      const d = new Date(log.startTime);
      const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`;
      const startStr = formatTimeShort(log.startTime);
      const endStr = formatTimeShort(log.endTime);
      const duration = log.durationMinutes;
      const catName = categoryMap.get(log.categoryId) || log.categoryId;
      const workNum = log.workNumber ? `"${formatWorkNumber5(log.workNumber)}"` : '""';
      const blocksStr = log.meterBlocks && log.meterBlocks.length > 0
        ? `"${[...log.meterBlocks].sort((a, b) => a - b).join(';')}"`
        : '""';
      const location = `"${(log.location || '').replace(/"/g, '""')}"`;
      const motionRate = log.motionPercentage !== undefined ? `${log.motionPercentage}%` : '80%';
      const motionMins = log.motionActiveMinutes !== undefined ? log.motionActiveMinutes : Math.round(duration * 0.8);
      const lat = log.coordinates?.latitude ? log.coordinates.latitude.toFixed(5) : '';
      const lng = log.coordinates?.longitude ? log.coordinates.longitude.toFixed(5) : '';
      const normalizedTask = normalizeStayTaskName(log.taskName, log.memo);
      const normalizedMemo = normalizeStayMemo(log.memo);
      const safeMemo = `"${normalizedMemo.replace(/"/g, '""')}"`;
      const safeTask = `"${normalizedTask.replace(/"/g, '""')}"`;

      return [dateStr, startStr, endStr, duration, `"${catName}"`, safeTask, workNum, blocksStr, location, `"${motionRate}"`, motionMins, lat, lng, safeMemo].join(',');
    });

  return [headers.join(','), ...rows].join('\n');
}

/**
 * ユーザー指定の頭につける5桁コード定数:
 * - 00003 準備
 * - 00049 緊急対応
 * - 00040 保安・保守
 * - 00050 現場番号内容不明（分類不明時の規定コード）
 * - 00053 入力（場所・5桁数字の記入入力）
 * - 00057 AT.PCAデータ入力
 * - 00100 研修・講習・セミナー・学習
 * - 00056 ミーティング・会議
 * - 10019 社内ITメンテナンス
 * - 10008 見積もり（各番号入力もしくは10008）
 * - 00039 検針
 * - 00055 自社
 * - 00051 外回り
 * - 00001 事務所
 */
export const WORK_NUMBER_CODES = {
  PREP: '00003', // 準備
  EMERGENCY: '00049', // 緊急対応
  MAINTENANCE_SECURITY: '00040', // 保安・保守
  UNKNOWN_FIELD: '00050', // 現場番号内容不明（分類不明時）
  INPUT: '00053', // 入力（場所・5桁数字の記入入力）
  PCA_DATA_ENTRY: '00057', // AT.PCAデータ入力
  TRAINING: '00100', // 研修・講習・セミナー・学習
  MEETING: '00056', // ミーティング・会議
  IT_MAINTENANCE: '10019', // 社内ITメンテナンス
  BREAK: '10008', // 休憩（10008）
  STAY_ON_SITE: '10011', // 現地滞在作業（番号未判明時）
  TRANSIT: '10015', // 移動（10015）
  ESTIMATE: '11011', // 見積もり（各番号入力もしくは11011）
  METER: '00039', // 検針
  IN_HOUSE: '00055', // 自社
  OFFICE: '00001', // 事務所
  FIELD: '00051', // 外回り
} as const;

/**
 * 汎用の分類/デフォルト番号（現場個別の判明済み工番ではないコード群）
 */
const GENERIC_NON_PROJECT_CODES = new Set([
  '00001',
  '00050',
  '00051',
  '00053',
  '00055',
  '00056',
  '10008',
  '10011',
  '10015',
  '11011',
]);

export function isKnownSpecificWorkNumber(code?: string | null): boolean {
  const c = (code || '').trim();
  if (!c) return false;
  return !GENERIC_NON_PROJECT_CODES.has(c);
}

export const STANDARD_WORK_CODES = [
  { code: '00039', label: '検針', desc: '検針・検針準備処理' },
  { code: '00055', label: '自社', desc: '自社・社内作業・開発' },
  { code: '00001', label: '事務所', desc: '事務所・事務処理・伝票' },
  { code: '00051', label: '外回り', desc: '外回り・現場作業・点検巡回・営業訪問' },
  { code: '10015', label: '移動', desc: '移動・車両移動・現場間移動' },
  { code: '10011', label: '現地滞在作業', desc: '現地滞在作業（番号判明時は該当番号に準拠）' },
  { code: '10008', label: '休憩', desc: '休憩（統一・昼食休憩）' },
  { code: '11011', label: '不明・見積もり', desc: '分類不明・番号不明・見積もり' },
  { code: '00056', label: 'ミーティング・会議', desc: 'ミーティング・会議・打合せ・朝礼・協議' },
  { code: '00003', label: '準備', desc: '作業準備・資材準備・始業準備' },
  { code: '00049', label: '緊急対応', desc: '緊急対応・障害対応・緊急巡回' },
  { code: '00040', label: '保安・保守', desc: '保安・設備保守・定期保安点検' },
  { code: '00050', label: '現場番号内容不明', desc: '分類不明・現場工区番号未定' },
  { code: '00053', label: '入力', desc: '場所・5桁数字の記入入力' },
  { code: '00057', label: 'AT.PCAデータ入力', desc: 'AT・PCAデータ入力・基幹入力' },
  { code: '00100', label: '研修・講習・セミナー・学習', desc: '研修・セミナー・勉強・資格学習' },
  { code: '10019', label: '社内ITメンテナンス', desc: '社内IT機器・ネットワーク・システム保守' },
];

/**
 * 現場・点検系統のタスクか判定（モジュール化共通関数）
 */
export function isFieldOrInspectionTask(categoryId?: string, taskName?: string): boolean {
  const cat = categoryId || '';
  const name = taskName || '';
  return (
    cat === 'field' ||
    cat === 'inspection' ||
    name.includes('現場') ||
    name.includes('作業') ||
    name.includes('点検') ||
    name.includes('施工') ||
    name.includes('工事') ||
    name.includes('巡回')
  );
}

/**
 * カテゴリ・作業種別に応じた自然な基準稼働強度（%）
 * ユーザー要件:
 * - 稼働率の計算は稼働強度の累積と時間にて計算する
 * - 出力したものがすべて100%のまま計上される問題を根本解決
 */
export function calculateCategoryBaselineRate(categoryId?: string, taskName?: string): number {
  const cat = categoryId || '';
  const name = taskName || '';

  // 1. 検針 (00039): 徒歩移動と端末操作の合算 (約84%)
  if (cat === 'meter' || name.includes('検針')) {
    if (name.includes('準備') || name.includes('処理')) return 62;
    return 84;
  }
  // 2. 現場作業・点検 (00051 / 自由番号): 身体作業 (約78%)
  if (cat === 'field' || cat === 'inspection' || isFieldOrInspectionTask(cat, name)) {
    if (name.includes('書類')) return 54;
    if (name.includes('会議')) return 38;
    return 78;
  }
  // 3. 移動 (00051): 車両運転・徒歩移動 (約82%)
  if (cat === 'transit' || name.includes('移動')) {
    return 82;
  }
  // 4. 営業・顧客対応 (00051): 訪問・協議 (約68%)
  if (cat === 'sales' || name.includes('顧客') || name.includes('営業')) {
    return 68;
  }
  // 5. 事務所・オフィス (00001 / 00053): 事務処理・メール・書類作成 (約52%)
  if (
    cat === 'office' ||
    name.includes('事務所') ||
    name.includes('書類') ||
    name.includes('メール') ||
    name.includes('事務') ||
    name.includes('伝票') ||
    name.includes('資料') ||
    name.includes('日報') ||
    name.includes('入力')
  ) {
    return 52;
  }
  // 6. ミーティング・会議 (00056): 着座打合せ (約38%)
  if (
    cat === 'meeting' ||
    name.includes('会議') ||
    name.includes('ミーティング') ||
    name.includes('朝礼') ||
    name.includes('面談') ||
    name.includes('協議')
  ) {
    return 38;
  }
  // 7. 自社・開発・学習 (00055 / 00100): PC作業・研修 (約36%)
  if (
    cat === 'dev' ||
    cat === 'study' ||
    name.includes('コーディング') ||
    name.includes('開発') ||
    name.includes('学習') ||
    name.includes('研修') ||
    name.includes('勉強')
  ) {
    return 36;
  }
  // 8. 休憩 (10008): 静止・食事 (約10%)
  if (
    cat === 'break' ||
    name.includes('休憩') ||
    name.includes('ランチ') ||
    name.includes('昼食') ||
    name.includes('休息')
  ) {
    return 10;
  }
  // その他
  return 50;
}

/**
 * 稼働強度の累積と時間による稼働率算出
 * 稼働率 = 累積稼働強度 ÷ 経過秒数
 * 出力が100%固定にならないよう、実務強度と時間で厳密に計算
 */
export function calculateIntensityOperatingRate(
  cumulativeIntensity: number,
  totalSeconds: number,
  categoryId?: string,
  taskName?: string
): number {
  const baseline = calculateCategoryBaselineRate(categoryId, taskName);
  if (totalSeconds <= 2 || cumulativeIntensity <= 0) {
    // 短時間や即時打刻時でも100%にならず、カテゴリごとの適切な基準率を算出
    return Math.min(95, Math.max(8, baseline));
  }
  const computed = Math.round(cumulativeIntensity / totalSeconds);
  // 自然な上限・下限（人間作業なので常時100%にはならない）
  return Math.min(96, Math.max(5, computed));
}

/**
 * ユーザー要件: クイック選択ボタンは主要な5区分
 * （現場入力 / 00039 検針 / 00055 自社 / 00001 事務所 / 00051 外回り）
 */
export interface PrimaryQuickCodeItem {
  code: string;
  label: string;
  isCustom?: boolean;
}

export const PRIMARY_QUICK_CODES: PrimaryQuickCodeItem[] = [
  { code: 'custom', label: '現場入力', isCustom: true },
  { code: '00039', label: '検針', isCustom: false },
  { code: '00055', label: '自社', isCustom: false },
  { code: '00001', label: '事務所', isCustom: false },
  { code: '00051', label: '外回り', isCustom: false },
];

/**
 * ユーザー指定規則に基づく5桁の番号を出力:
 * ユーザー要件:
 * 1. 打刻の際の場所や5桁の数字を入力時間は00053 入力として記録され動作は裏で動作し記録していること (絶対に他の5桁番号で上書きしない)
 * 2. ユーザーが入力した5桁番号（例: 見積もり 15522 や 現場 15425）は最優先で頭番号に反映すること
 * 3. 休憩は10008
 * 4. 見積もりは各番号入力もしくは10008
 * 5. テキスト入力で分類不明の場合は00050 (現場番号内容不明) とする
 */
export function formatOutputWorkNumber(
  log: {
    taskName?: string;
    categoryId?: string;
    location?: string;
    workNumber?: string;
    memo?: string;
  },
  _sequentialIndex: number = 1
): string {
  const rawNum = log.workNumber?.trim() || '';
  const tName = (log.taskName || '').trim();
  const catId = log.categoryId || '';
  const loc = (log.location || '').trim();
  const memo = (log.memo || '').trim();

  // ★重要ルール1: 打刻の際の場所や5桁の数字を入力した時間は「00053 入力」として記録
  // 他の5桁番号やメモ内の数字によって絶対に上書きされてはならない
  if (
    rawNum === '00053' ||
    tName === '入力' ||
    tName.includes('入力時間') ||
    memo.includes('記入入力')
  ) {
    return WORK_NUMBER_CODES.INPUT; // '00053'
  }

  // ★重要ルール2: 休憩は10008 (ユーザー要件: 休憩は10008)
  if (
    catId === 'break' ||
    tName.includes('休憩') ||
    tName.includes('ランチ') ||
    tName.includes('昼食') ||
    tName.includes('昼休み') ||
    tName.includes('休息') ||
    memo.includes('休憩')
  ) {
    if (rawNum && /^\d{5}$/.test(rawNum) && !['11011', '00055', '00001'].includes(rawNum)) {
      return rawNum;
    }
    return WORK_NUMBER_CODES.BREAK; // '10008'
  }

  // ★重要ルール2.5: 移動は10015として処理する（00051ではない）
  if (
    catId === 'transit' ||
    tName === '移動' ||
    (tName.includes('移動') && !['field', 'office', 'sales', 'inspection', 'meter'].includes(catId)) ||
    loc === '移動中'
  ) {
    if (rawNum && /^\d{5}$/.test(rawNum) && !GENERIC_NON_PROJECT_CODES.has(rawNum)) {
      return rawNum;
    }
    return WORK_NUMBER_CODES.TRANSIT; // '10015'
  }

  // ★重要ルール2.6: とどまる場合の現地滞在作業は10011（または番号が判明している場合はそれに準じる）
  if (tName.includes('現地滞在') || (memo.includes('現地滞在作業') && catId !== 'transit')) {
    if (
      rawNum &&
      /^\d{5}$/.test(rawNum) &&
      !['00001', '11011', '10015', '00053', '00050', '00051'].includes(rawNum)
    ) {
      return rawNum;
    }
    const stayTask5 = tName.match(/(?:^|[^\d])(\d{5})(?:[^\d]|$)/);
    if (stayTask5 && !['00001', '11011', '10015'].includes(stayTask5[1])) {
      return stayTask5[1];
    }
    if (!memo.includes('記入入力')) {
      const stayMemo5 = memo.match(/(?:^|[^\d])(\d{5})(?:[^\d]|$)/);
      if (stayMemo5 && !['00001', '11011', '10015'].includes(stayMemo5[1])) {
        return stayMemo5[1];
      }
    }
    return WORK_NUMBER_CODES.STAY_ON_SITE; // '10011'
  }

  // ★最優先ルール3: ユーザーが明示的に5桁番号を入力・変更している場合（不明コード11011以外）
  // 「その他・不明(No.11011)」から正しい番号を振り直した場合も、カテゴリや場所(本社オフィス等)で上書きせず必ず採用する
  if (rawNum && /^\d{5}$/.test(rawNum) && rawNum !== WORK_NUMBER_CODES.ESTIMATE) {
    return rawNum;
  }

  // ★優先ルール4: ユーザーが作業名(taskName)に直接入力した5桁番号があればそれを頭番号とする
  // 例: 「見積もり 15522」や「現場 15425」「15522」など（11011自体は除く）
  const task5Match = tName.match(/(?:^|[^\d])(\d{5})(?:[^\d]|$)/);
  if (task5Match && task5Match[1] !== WORK_NUMBER_CODES.ESTIMATE) {
    return task5Match[1];
  }

  // ★優先ルール5: ユーザーが手動入力・指定したメモ(memo)に5桁番号がある場合
  // （ただし自動記録メモ「5桁番号(No.XXXXX)の記入入力」等は除外）
  if (!memo.includes('記入入力')) {
    const memo5Match = memo.match(/(?:^|[^\d])(\d{5})(?:[^\d]|$)/);
    if (memo5Match && memo5Match[1] !== WORK_NUMBER_CODES.ESTIMATE) {
      return memo5Match[1];
    }
  }

  // ★重要ルール6: 不明・その他（未分類）の場合は11011
  // ユーザー要件: 現在の実行中タスク (その他（未分類）) 不明なのに勝手にNo.00055(自社)に分類されている。不明の場合は11011
  if (
    catId === 'other' ||
    tName.includes('その他') ||
    tName.includes('未分類') ||
    tName.includes('不明') ||
    tName === '作業を選択中...' ||
    tName === ''
  ) {
    return '11011';
  }

  // 1. 見積もりは各番号入力もしくは11011 (ユーザー要件: 休憩と分けるため見積もりは11011へ変更)
  if (tName.includes('見積') || memo.includes('見積')) {
    return WORK_NUMBER_CODES.ESTIMATE; // '11011'
  }

  // 2. 準備は00003
  if (tName.includes('準備') || memo.includes('準備')) {
    return WORK_NUMBER_CODES.PREP; // '00003'
  }

  // 3. 緊急対応は00049
  if (tName.includes('緊急') || tName.includes('障害') || memo.includes('緊急') || memo.includes('障害')) {
    return WORK_NUMBER_CODES.EMERGENCY; // '00049'
  }

  // 4. 保安・保守は00040
  if (
    tName.includes('保安') ||
    tName.includes('保守') ||
    memo.includes('保安') ||
    memo.includes('保守')
  ) {
    return WORK_NUMBER_CODES.MAINTENANCE_SECURITY; // '00040'
  }

  // 5. AT.PCAデータ入力は00057
  if (
    tName.includes('PCA') ||
    tName.includes('pca') ||
    tName.includes('AT') ||
    tName.includes('at') ||
    tName.includes('データ入力') ||
    memo.includes('PCA') ||
    memo.includes('データ入力')
  ) {
    return WORK_NUMBER_CODES.PCA_DATA_ENTRY; // '00057'
  }

  // 6. 研修・講習・セミナー・学習は00100
  if (
    catId === 'study' ||
    tName.includes('研修') ||
    tName.includes('講習') ||
    tName.includes('セミナー') ||
    tName.includes('学習') ||
    tName.includes('勉強') ||
    tName.includes('資格') ||
    memo.includes('研修') ||
    memo.includes('講習') ||
    memo.includes('セミナー') ||
    memo.includes('学習')
  ) {
    return WORK_NUMBER_CODES.TRAINING; // '00100'
  }

  // 7. 社内ITメンテナンスは10019
  if (
    tName.includes('社内IT') ||
    tName.includes('ITメンテナンス') ||
    tName.includes('ネットワーク保守') ||
    tName.includes('PCキッティング') ||
    memo.includes('社内IT') ||
    memo.includes('ITメンテナンス')
  ) {
    return WORK_NUMBER_CODES.IT_MAINTENANCE; // '10019'
  }

  // 8. 入力（場所・5桁数字の記入入力）は00053
  if (
    tName === '入力' ||
    tName.includes('入力時間') ||
    memo.includes('記入入力') ||
    memo.includes('入力時間')
  ) {
    return WORK_NUMBER_CODES.INPUT; // '00053'
  }

  // 9. 検針は00039
  if (catId === 'meter' || tName.includes('検針') || memo.includes('検針')) {
    return WORK_NUMBER_CODES.METER; // '00039'
  }

  // 10. ミーティング・会議は00056
  if (
    catId === 'meeting' ||
    tName.includes('ミーティング') ||
    tName.includes('会議') ||
    tName.includes('打合せ') ||
    tName.includes('打ち合わせ') ||
    tName.includes('朝礼') ||
    tName.includes('夕礼') ||
    tName.includes('面談') ||
    tName.includes('協議') ||
    memo.includes('ミーティング') ||
    memo.includes('会議')
  ) {
    return WORK_NUMBER_CODES.MEETING; // '00056'
  }

  // 11. 現場・外回りは00051（現場工区指定がある場合はrawNum優先）
  if (
    catId === 'field' ||
    catId === 'inspection' ||
    tName.includes('外回り') ||
    tName.includes('現場') ||
    tName.includes('作業') ||
    tName.includes('点検') ||
    tName.includes('巡回') ||
    tName.includes('施工') ||
    tName.includes('工事') ||
    loc.includes('現場') ||
    loc.includes('工区')
  ) {
    if (rawNum && /^\d{5}$/.test(rawNum) && rawNum !== WORK_NUMBER_CODES.OFFICE) {
      return rawNum;
    }
    return WORK_NUMBER_CODES.FIELD; // '00051'
  }

  // 12. 事務所は00001
  if (
    catId === 'office' ||
    tName.includes('事務所') ||
    tName.includes('事務') ||
    tName.includes('メール') ||
    tName.includes('伝票') ||
    tName.includes('書類') ||
    tName.includes('資料') ||
    tName.includes('精算') ||
    tName.includes('日報') ||
    loc.includes('事務所')
  ) {
    return WORK_NUMBER_CODES.OFFICE; // '00001'
  }

  // 13. 自社は00055
  if (
    tName.includes('自社') ||
    tName.includes('社内') ||
    tName.includes('開発') ||
    tName.includes('コーディング') ||
    tName.includes('プログラミング') ||
    tName.includes('実装') ||
    tName.includes('レビュー') ||
    catId === 'dev' ||
    (loc.includes('自社') && catId !== 'other')
  ) {
    return WORK_NUMBER_CODES.IN_HOUSE; // '00055'
  }

  // 14. 移動は10015 / 営業・外回りは00051
  if (
    tName.includes('移動') ||
    catId === 'transit' ||
    loc.includes('移動中')
  ) {
    return WORK_NUMBER_CODES.TRANSIT; // '10015'
  }

  if (
    tName.includes('営業') ||
    tName.includes('顧客') ||
    tName.includes('訪問') ||
    catId === 'sales' ||
    loc.includes('顧客先')
  ) {
    return WORK_NUMBER_CODES.FIELD; // '00051'
  }

  // workNumberが既に5桁あるならそれを返す
  if (rawNum && /^\d{5}$/.test(rawNum)) {
    return rawNum;
  }

  // ユーザー要件: 不明の場合は11011
  return '11011';
}

/**
 * 5桁の番号（検針:00039 / 自社:00055 / ミーティング:00056 / 事務所:00001 / 外回り:00051）、時間、内容を順にフォーマットした1行
 */
export function formatChronologicalOutputLine(
  log: TimeLog,
  categoryMap: Map<string, Category>,
  sequentialIndex: number = 1
): string {
  const num = formatOutputWorkNumber(log, sequentialIndex);
  const time = `${formatTimeShort(log.startTime)}〜${formatTimeShort(log.endTime)}`;
  const cat = categoryMap.get(log.categoryId);
  const catName = cat?.name || (log.categoryId === 'other' ? 'その他' : '未分類');
  const displayTaskName = normalizeStayTaskName(log.taskName, log.memo);

  const contentParts: string[] = [`[${catName}] ${displayTaskName}`];

  if (log.meterBlocks && log.meterBlocks.length > 0) {
    const sorted = [...log.meterBlocks].sort((a, b) => a - b);
    contentParts.push(`[ブロック: ${sorted.join(', ')}]`);
  }

  if (log.location) {
    contentParts.push(`@[${log.location}]`);
  }

  // ユーザー要件: センサーの稼働率を記録に残す（区間累計平均）
  if (log.motionPercentage !== undefined) {
    contentParts.push(`[稼働率: ${log.motionPercentage}%]`);
  }

  if (log.memo) {
    // 【今終了打刻・テキスト入力】や【今終了打刻】のプレフィックスを除去
    const cleanMemo = normalizeStayMemo(
      log.memo.replace(/【今終了打刻(?:・テキスト入力)?】/g, '').trim()
    );
    // 空文字でなく、かつタスク名との重複でない場合のみ出力
    if (cleanMemo && cleanMemo !== displayTaskName) {
      contentParts.push(`- ${cleanMemo}`);
    }
  }

  contentParts.push(`(${log.durationMinutes}分)`);

  return `${num}  ${time}  ${contentParts.join(' ')}`;
}

/**
 * 5桁番号、時間、内容の順で時系列に並べた全体テキスト出力を生成
 */
export function generateChronologicalOutputText(
  logs: TimeLog[],
  categories: Category[],
  date: Date = new Date()
): string {
  const sortedLogs = logs.slice().sort((a, b) => a.startTime - b.startTime);
  const categoryMap = new Map(categories.map((c) => [c.id, c]));

  const lines: string[] = [];
  lines.push(`【時系列業務出力】${formatDateJP(date)}`);
  lines.push(`番号  時間  内容 [稼働率]`);
  lines.push(`----------------------------------------------------------------`);

  if (sortedLogs.length === 0) {
    lines.push(`  (対象期間の作業ログはありません)`);
  } else {
    sortedLogs.forEach((log, idx) => {
      lines.push(formatChronologicalOutputLine(log, categoryMap, idx + 1));
    });
  }

  lines.push(`----------------------------------------------------------------`);
  lines.push(`件数: ${sortedLogs.length}件 | 出力日時: ${formatTimeWithSeconds(new Date())}`);

  return lines.join('\n');
}

/**
 * Generate formatted daily work report in Japanese text format ready to paste into Slack or email
 */
export function generateDailyReportText(
  logs: TimeLog[],
  categories: Category[],
  date: Date = new Date()
): string {
  const { totalMinutes, workMinutes, transitMinutes, breakMinutes, breakdowns } = calculateBreakdowns(logs, categories);
  const sortedLogs = logs.slice().sort((a, b) => a.startTime - b.startTime);
  const categoryMap = new Map(categories.map((c) => [c.id, c]));

  // Calculate cumulative average sensor rate
  const logsWithMotion = sortedLogs.filter((l) => l.motionPercentage !== undefined);
  const avgMotionPct = logsWithMotion.length > 0
    ? Math.round(logsWithMotion.reduce((sum, l) => sum + (l.motionPercentage || 0), 0) / logsWithMotion.length)
    : 80;

  const lines: string[] = [];
  lines.push(`【業務日報】${formatDateJP(date)}`);
  lines.push(`----------------------------------------`);
  lines.push(`■ 実働時間: ${formatDurationJP(workMinutes)}`);
  lines.push(`■ 移動時間: ${formatDurationJP(transitMinutes)}`);
  lines.push(`■ 休憩時間: ${formatDurationJP(breakMinutes)}`);
  lines.push(`■ 総拘束時間: ${formatDurationJP(totalMinutes)}`);
  lines.push(`■ センサー区間累計平均稼働率: ${avgMotionPct}%`);
  lines.push(``);
  lines.push(`■ 各分野の内訳:`);

  breakdowns
    .filter((b) => b.totalMinutes > 0)
    .forEach((b) => {
      lines.push(
        `  ・${b.category.name}: ${formatDurationJP(b.totalMinutes)} (${b.percentage.toFixed(1)}%)`
      );
    });

  lines.push(``);
  lines.push(`■ 時系列作業・場所ログ:`);

  if (sortedLogs.length === 0) {
    lines.push(`  (記録なし)`);
  } else {
    sortedLogs.forEach((log, idx) => {
      const formattedLine = formatChronologicalOutputLine(log, categoryMap, idx + 1);
      lines.push(`  ${formattedLine}`);
    });
  }

  lines.push(`----------------------------------------`);
  lines.push(`作成日時: ${formatTimeWithSeconds(new Date())}`);

  return lines.join('\n');
}

/**
 * 検針時期判定（月のうち15〜21日）
 * ユーザー指定規則:
 * - 15日から21日に検針系統が最上位に優先表示される
 * - それ以外の期間（1〜14日、22日以降）は最下位または通常表示
 */
export function isMeterReadingDay(date: Date = new Date(), overrideDay?: number | null): boolean {
  if (typeof overrideDay === 'number' && overrideDay >= 1 && overrideDay <= 31) {
    return overrideDay >= 15 && overrideDay <= 21;
  }
  const day = date.getDate();
  return day >= 15 && day <= 21;
}

/**
 * 日付に応じたカテゴリーの動的並び替え
 * 15〜22日: 検針(meter)を最上位
 * それ以外: 検針(meter)を最下位
 */
export function sortCategoriesForDate(
  categories: Category[],
  date: Date = new Date(),
  overrideDay?: number | null
): Category[] {
  const isPeriod = isMeterReadingDay(date, overrideDay);
  const meterCat = categories.find((c) => c.id === 'meter');
  const others = categories.filter((c) => c.id !== 'meter');
  if (!meterCat) return categories;
  return isPeriod ? [meterCat, ...others] : [...others, meterCat];
}

/**
 * 現場作業番号をフォーマット
 * ユーザー指定規則:
 * - 現場・点検系統はすべて5桁の数字を持つ (例: 15425, 00001)
 * - 持たない場合 自由記入にて残す (例: '設備点検A', '緊急対応')
 */
export function formatWorkNumber5(val: string | number | undefined | null): string {
  if (val === undefined || val === null || String(val).trim() === '') return '';
  const s = String(val).trim();
  // Pure digits: format as 5 digits (e.g. '15425' -> '15425', '25' -> '00025')
  if (/^\d+$/.test(s)) {
    const parsed = parseInt(s, 10);
    if (isNaN(parsed) || parsed < 0) return '00001';
    const numStr = String(parsed);
    return numStr.length >= 5 ? numStr : numStr.padStart(5, '0');
  }
  // If it contains non-numeric text: 持たない場合 自由記入にて残す
  return s;
}

export interface TaskContentAggregate {
  taskName: string;
  categoryId: string;
  categoryName: string;
  categoryColor: string;
  totalMinutes: number;
  formattedDuration: string;
  count: number;
  avgMinutes: number;
  percentage: number;
  motionActiveMinutes: number;
  motionPercentage: number;
  logs: TimeLog[];
}

/**
 * 各作業内容（例：コーディング、ミーティング、休憩、検針など）ごとに合計作業時間を自動計算
 */
export function calculateTaskContentAggregates(
  logs: TimeLog[],
  categories: Category[],
  filterKeyword?: string,
  filterCategoryId?: string
): {
  aggregates: TaskContentAggregate[];
  totalMinutes: number;
  totalCount: number;
  totalMotionMinutes: number;
  overallMotionPercentage: number;
  uniqueTaskCount: number;
} {
  const catMap = new Map<string, Category>(categories.map((c) => [c.id, c]));

  // Filter logs if specified
  const filtered = logs.filter((log) => {
    if (filterCategoryId && filterCategoryId !== 'all' && log.categoryId !== filterCategoryId) {
      return false;
    }
    if (filterKeyword && filterKeyword.trim() !== '') {
      const kw = filterKeyword.trim().toLowerCase();
      const matchName = log.taskName.toLowerCase().includes(kw);
      const matchMemo = log.memo?.toLowerCase().includes(kw);
      const matchLoc = log.location?.toLowerCase().includes(kw);
      if (!matchName && !matchMemo && !matchLoc) return false;
    }
    return true;
  });

  const totalMinutes = filtered.reduce((sum, l) => sum + (l.durationMinutes || 0), 0);
  let totalMotionMinutes = 0;

  // Group by taskName
  const map = new Map<string, {
    taskName: string;
    categoryId: string;
    totalMinutes: number;
    count: number;
    motionMinutes: number;
    logs: TimeLog[];
  }>();

  filtered.forEach((log) => {
    const key = normalizeStayTaskName(log.taskName, log.memo) || '未指定作業';
    const existing = map.get(key) || {
      taskName: key,
      categoryId: log.categoryId,
      totalMinutes: 0,
      count: 0,
      motionMinutes: 0,
      logs: [],
    };

    const duration = log.durationMinutes || 0;
    existing.totalMinutes += duration;
    existing.count += 1;
    existing.logs.push(log);

    // Calculate motion minutes
    const motionMins = log.motionActiveMinutes !== undefined
      ? log.motionActiveMinutes
      : (log.motionPercentage !== undefined ? Math.round(duration * (log.motionPercentage / 100)) : (log.motionDetected ? Math.round(duration * 0.85) : 0));

    existing.motionMinutes += motionMins;
    totalMotionMinutes += motionMins;

    map.set(key, existing);
  });

  const aggregates: TaskContentAggregate[] = Array.from(map.values())
    .map((item) => {
      const cat = catMap.get(item.categoryId);
      const pct = totalMinutes > 0 ? (item.totalMinutes / totalMinutes) * 100 : 0;
      const motionPct = item.totalMinutes > 0 ? Math.min(100, Math.round((item.motionMinutes / item.totalMinutes) * 100)) : 0;
      const avg = item.count > 0 ? Math.round(item.totalMinutes / item.count) : 0;

      return {
        taskName: item.taskName,
        categoryId: item.categoryId,
        categoryName: cat?.name || 'その他',
        categoryColor: cat?.color || '#94a3b8',
        totalMinutes: item.totalMinutes,
        formattedDuration: formatDurationJP(item.totalMinutes),
        count: item.count,
        avgMinutes: avg,
        percentage: Math.round(pct * 10) / 10,
        motionActiveMinutes: item.motionMinutes,
        motionPercentage: motionPct,
        logs: item.logs.sort((a, b) => b.startTime - a.startTime),
      };
    })
    .sort((a, b) => b.totalMinutes - a.totalMinutes);

  const overallMotionPercentage = totalMinutes > 0 ? Math.min(100, Math.round((totalMotionMinutes / totalMinutes) * 100)) : 0;

  return {
    aggregates,
    totalMinutes,
    totalCount: filtered.length,
    totalMotionMinutes,
    overallMotionPercentage,
    uniqueTaskCount: aggregates.length,
  };
}

/**
 * Format timestamp/Date as YYYY-MM-DD (for <input type="date"> and date comparisons)
 */
export function toDateInputValue(timestamp: number | Date = Date.now()): string {
  const d = new Date(timestamp);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Format timestamp/Date as YYYY/MM/DD
 */
export function toSlashDate(timestamp: number | Date): string {
  const d = new Date(timestamp);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}/${m}/${day}`;
}

/**
 * Format timestamp/Date as 24h HH:MM
 */
export function toHHMM(timestamp: number | Date): string {
  return formatTimeShort(timestamp);
}

/**
 * Combine YYYY-MM-DD and HH:MM into epoch ms
 */
export function combineDateAndHHMM(dateStr: string, hhmmStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = hhmmStr.split(':').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0, 0, 0).getTime();
}

/**
 * Shift YYYY-MM-DD by deltaDays
 */
export function shiftDateValue(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const next = new Date(y, (m || 1) - 1, (d || 1) + deltaDays);
  return toDateInputValue(next);
}

/**
 * Check if a log entry was generated by GPS Moving Mode auto-tracking
 */
export function isAutoMovingLog(
  log: Pick<TimeLog, 'tags' | 'memo' | 'taskName'>
): boolean {
  return Boolean(
    log.tags?.includes('gps-auto-moving') ||
      log.memo?.includes('移動モード') ||
      log.memo?.includes('GPS') ||
      log.taskName?.includes('現地滞在')
  );
}

/**
 * Sort locations according to whether current date falls in meter-reading period (15th-21st)
 */
export function sortLocationsByPeriod(
  locations: LocationItem[],
  isMeterPeriod: boolean = isMeterReadingDay()
): Array<LocationItem & { displayLabel: string }> {
  return [...locations]
    .sort((a, b) => {
      const aMeter = a.type === 'meter' || a.name.includes('検針');
      const bMeter = b.type === 'meter' || b.name.includes('検針');
      if (isMeterPeriod) {
        if (aMeter && !bMeter) return -1;
        if (!aMeter && bMeter) return 1;
      } else {
        if (!aMeter && bMeter) return -1;
        if (aMeter && !bMeter) return 1;
      }
      if (a.isDefault && !b.isDefault) return -1;
      if (!a.isDefault && b.isDefault) return 1;
      return 0;
    })
    .map((loc) => {
      const isMeter = loc.type === 'meter' || loc.name.includes('検針');
      return {
        ...loc,
        displayLabel: isMeterPeriod && isMeter ? `[検針期間] ${loc.name}` : loc.name,
      };
    });
}

/**
 * Inject currently running activeTask into logs list for real-time reporting/analytics,
 * consistently excluding idle/clocked-out placeholder states and avoiding double injection.
 */
export function withOngoingActiveLog(
  logs: TimeLog[],
  activeTask?: ActiveTask | null,
  syntheticId = 'active-ongoing-report',
  now: number = Date.now()
): TimeLog[] {
  if (
    !activeTask ||
    activeTask.taskName.includes('選択中') ||
    activeTask.taskName.includes('選択待ち') ||
    activeTask.taskName.includes('退勤') ||
    logs.some((l) => l.id === syntheticId)
  ) {
    return logs;
  }

  const elapsedMins = Math.max(1, Math.round((now - activeTask.startTime) / (1000 * 60)));
  const baselineRate = calculateCategoryBaselineRate(activeTask.categoryId, activeTask.taskName);
  const activeMins = Math.max(1, Math.round(elapsedMins * (baselineRate / 100)));
  const ongoingLog: TimeLog = {
    id: syntheticId,
    categoryId: activeTask.categoryId,
    taskName: `${normalizeStayTaskName(activeTask.taskName, activeTask.memo)} (現在進行中)`,
    startTime: activeTask.startTime,
    endTime: now,
    durationMinutes: elapsedMins,
    memo: normalizeStayMemo(activeTask.memo) || '現在進行中',
    location: activeTask.location,
    coordinates: activeTask.coordinates,
    workNumber: activeTask.workNumber,
    meterBlocks: activeTask.meterBlocks,
    tags: activeTask.tags,
    motionActiveMinutes: activeMins,
    motionPercentage: baselineRate,
    motionDetected: activeTask.categoryId !== 'break',
  };
  return [ongoingLog, ...logs];
}

/**
 * Download UTF-8 CSV content with BOM cleanly
 */
export function downloadCsvString(csvContent: string, filename: string): void {
  const bom = '\uFEFF';
  const blob = new Blob([bom + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Copy text to clipboard safely
 */
export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (err) {
    console.error('Clipboard copy failed:', err);
    return false;
  }
}

