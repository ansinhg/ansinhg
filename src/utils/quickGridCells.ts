import { TimeLog } from '../types';
import { formatWorkNumber5, WORK_NUMBER_CODES } from './timeFormat';

export interface QuickTaskCell {
  id: string;
  categoryId: string;
  taskName: string;
  detailLabel: string;
  subDescription?: string;
  workNumber?: string;
  meterBlocks?: number[];
  location?: string;
  suggestedMinutes: number;
  badgeType: 'field-num' | 'meter-block' | 'prep' | 'meeting' | 'transit' | 'break' | 'sales' | 'general';
}

export const STORAGE_KEY_12CELLS = 'chronolog_quick12_cells_v3';
export const STORAGE_KEY_AUTO_RANKING = 'chronolog_auto_ranking_enabled';
export const QUICK_GRID_SYNC_EVENT = 'chronolog_quickgrid_sync';

export function getDefaultQuickCells(
  workNum: string = '11011',
  lastNum: string = '11011'
): QuickTaskCell[] {
  const baseNumInt = parseInt(
    workNum.replace(/\D/g, '') || lastNum.replace(/\D/g, '') || '1',
    10
  );
  const curFormatted = formatWorkNumber5(baseNumInt);

  return [
    {
      id: 'cell-1',
      categoryId: 'meter',
      taskName: '検針',
      detailLabel: '検針 [1,2,3]',
      subDescription: '中央区検針',
      meterBlocks: [1, 2, 3],
      workNumber: WORK_NUMBER_CODES.METER,
      suggestedMinutes: 45,
      badgeType: 'meter-block',
    },
    {
      id: 'cell-2',
      categoryId: 'meter',
      taskName: '検針準備及び処理',
      detailLabel: '検針準備・処理',
      subDescription: '端末同期・伝票',
      workNumber: WORK_NUMBER_CODES.METER,
      suggestedMinutes: 30,
      badgeType: 'prep',
    },
    {
      id: 'cell-3',
      categoryId: 'field',
      taskName: '作業',
      detailLabel: `現場作業 No.${curFormatted}`,
      subDescription: '施工作業',
      workNumber: curFormatted || WORK_NUMBER_CODES.FIELD,
      suggestedMinutes: 60,
      badgeType: 'field-num',
    },
    {
      id: 'cell-4',
      categoryId: 'field',
      taskName: '書類作成',
      detailLabel: '現場 書類作成',
      subDescription: '現場日報・安全書類',
      workNumber: WORK_NUMBER_CODES.FIELD,
      suggestedMinutes: 30,
      badgeType: 'general',
    },
    {
      id: 'cell-5',
      categoryId: 'field',
      taskName: '現場会議',
      detailLabel: '現場会議(朝礼KY)',
      subDescription: '現場詰所',
      workNumber: WORK_NUMBER_CODES.MEETING,
      suggestedMinutes: 30,
      badgeType: 'meeting',
    },
    {
      id: 'cell-6',
      categoryId: 'inspection',
      taskName: '点検・保守巡回',
      detailLabel: '点検・保守巡回',
      subDescription: '設備定期巡回',
      workNumber: curFormatted || WORK_NUMBER_CODES.FIELD,
      suggestedMinutes: 45,
      badgeType: 'general',
    },
    {
      id: 'cell-7',
      categoryId: 'transit',
      taskName: '移動',
      detailLabel: '移動',
      subDescription: '現場・顧客間移動',
      workNumber: WORK_NUMBER_CODES.TRANSIT,
      suggestedMinutes: 30,
      badgeType: 'transit',
    },
    {
      id: 'cell-8',
      categoryId: 'break',
      taskName: '休憩',
      detailLabel: '休憩',
      subDescription: '昼食・休憩',
      workNumber: WORK_NUMBER_CODES.BREAK,
      suggestedMinutes: 60,
      badgeType: 'break',
    },
    {
      id: 'cell-9',
      categoryId: 'meeting',
      taskName: 'ミーティング',
      detailLabel: 'ミーティング',
      subDescription: '打合せ・協議',
      workNumber: WORK_NUMBER_CODES.MEETING,
      suggestedMinutes: 45,
      badgeType: 'meeting',
    },
    {
      id: 'cell-10',
      categoryId: 'office',
      taskName: '書類作成',
      detailLabel: '事務所 書類作成',
      subDescription: '請求書・報告書作成',
      workNumber: WORK_NUMBER_CODES.OFFICE,
      suggestedMinutes: 30,
      badgeType: 'general',
    },
    {
      id: 'cell-11',
      categoryId: 'office',
      taskName: '入力',
      detailLabel: '入力 No.00053',
      subDescription: '場所・5桁数字の記入',
      workNumber: '00053',
      suggestedMinutes: 10,
      badgeType: 'general',
    },
    {
      id: 'cell-12',
      categoryId: 'sales',
      taskName: '顧客先打ち合わせ',
      detailLabel: '顧客先訪問協議',
      subDescription: '対面打合せ・調査',
      workNumber: WORK_NUMBER_CODES.FIELD,
      suggestedMinutes: 60,
      badgeType: 'sales',
    },
  ];
}

export function computeAutoRankedCells(
  currentLogs: TimeLog[],
  effWorkNum: string,
  lastNum: string
): QuickTaskCell[] {
  const baseTemplates = getDefaultQuickCells(effWorkNum, lastNum);
  const now = Date.now();

  const taskStats = new Map<
    string,
    { count: number; lastUsedTime: number; sampleLog: TimeLog }
  >();

  if (currentLogs && currentLogs.length > 0) {
    for (const log of currentLogs) {
      if (!log.taskName) continue;
      const key = `${log.taskName.trim()}___${log.categoryId || 'other'}`;
      const logTime =
        typeof log.endTime === 'number'
          ? log.endTime
          : Number(log.endTime || log.startTime || 0);

      const existing = taskStats.get(key);
      if (!existing) {
        taskStats.set(key, { count: 1, lastUsedTime: logTime, sampleLog: log });
      } else {
        existing.count += 1;
        if (logTime > existing.lastUsedTime) {
          existing.lastUsedTime = logTime;
          existing.sampleLog = log;
        }
      }
    }
  }

  interface CandidateItem {
    key: string;
    cell: QuickTaskCell;
    score: number;
  }

  const candidates: CandidateItem[] = [];
  const seenKeys = new Set<string>();

  const computeRecencyScore = (lastUsedTime: number) => {
    const diffHours = Math.max(0, (now - lastUsedTime) / (1000 * 60 * 60));
    if (diffHours <= 0.5) return 150;
    if (diffHours <= 2) return 110;
    if (diffHours <= 6) return 80;
    if (diffHours <= 24) return 55;
    if (diffHours <= 48) return 35;
    if (diffHours <= 168) return 20;
    return 5;
  };

  baseTemplates.forEach((tpl, idx) => {
    const key = `${tpl.taskName.trim()}___${tpl.categoryId}`;
    seenKeys.add(key);

    const stats = taskStats.get(key);
    let score = 30 - idx;
    if (stats) {
      score += stats.count * 15 + computeRecencyScore(stats.lastUsedTime);
    }

    candidates.push({ key, cell: { ...tpl }, score });
  });

  taskStats.forEach((stats, key) => {
    if (seenKeys.has(key)) return;
    const log = stats.sampleLog;
    if (log.taskName.includes('選択待ち') || log.taskName.includes('退勤')) return;

    const score = 10 + stats.count * 15 + computeRecencyScore(stats.lastUsedTime);
    const badgeType: QuickTaskCell['badgeType'] =
      log.categoryId === 'meter'
        ? 'meter-block'
        : log.categoryId === 'field'
        ? 'field-num'
        : log.categoryId === 'meeting'
        ? 'meeting'
        : log.categoryId === 'transit'
        ? 'transit'
        : log.categoryId === 'break'
        ? 'break'
        : log.categoryId === 'sales'
        ? 'sales'
        : 'general';

    candidates.push({
      key,
      cell: {
        id: `auto_${candidates.length + 1}`,
        categoryId: log.categoryId || 'other',
        taskName: log.taskName,
        detailLabel: log.taskName,
        subDescription: log.location || '直近使用',
        workNumber: log.workNumber ? formatWorkNumber5(log.workNumber) : undefined,
        meterBlocks: log.meterBlocks,
        location: log.location,
        suggestedMinutes: log.durationMinutes > 0 ? log.durationMinutes : 30,
        badgeType,
      },
      score,
    });
  });

  candidates.sort((a, b) => b.score - a.score);
  return candidates.slice(0, 12).map((item, idx) => ({
    ...item.cell,
    id: `cell-${idx + 1}`,
  }));
}

export function loadQuickGridAutoRanking(): boolean {
  try {
    const saved = localStorage.getItem(STORAGE_KEY_AUTO_RANKING);
    return saved !== null ? saved === 'true' : true;
  } catch {
    return true;
  }
}

export function loadQuickGridCells(
  logs: TimeLog[],
  workNum: string,
  lastNum: string
): QuickTaskCell[] {
  try {
    const saved = localStorage.getItem(STORAGE_KEY_12CELLS);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length === 12) {
        return parsed.map((c: QuickTaskCell) =>
          (c.categoryId === 'transit' || c.taskName === '移動') && c.workNumber === '00051'
            ? { ...c, workNumber: WORK_NUMBER_CODES.TRANSIT }
            : c
        );
      }
    }
  } catch {}
  return computeAutoRankedCells(logs, workNum, lastNum);
}
