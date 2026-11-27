import { WORK_NUMBER_CODES } from './timeFormat';

export interface WorkCodeBadgeMeta {
  badgeClass: string;
  label?: string;
}

const CODE_LABEL_MAP: Record<string, string> = {
  [WORK_NUMBER_CODES.MEETING]: '会議',
  [WORK_NUMBER_CODES.OFFICE]: '事務',
  [WORK_NUMBER_CODES.METER]: '検針',
  [WORK_NUMBER_CODES.BREAK]: '休憩',
  [WORK_NUMBER_CODES.ESTIMATE]: 'その他/不明',
  [WORK_NUMBER_CODES.IN_HOUSE]: '自社',
  [WORK_NUMBER_CODES.TRANSIT]: '移動',
  [WORK_NUMBER_CODES.STAY_ON_SITE]: '現地滞在',
  '00003': '準備',
  '00040': '保安',
  '00049': '緊急',
  '00053': '入力',
  '00057': 'PCA',
  '00100': '研修',
  '10019': '社内IT',
};

/**
 * 5桁作業管理番号に応じた共通バッジ配色と補足ラベルを返す
 */
export function getWorkCodeBadgeMeta(code: string, taskName?: string): WorkCodeBadgeMeta {
  if (code === WORK_NUMBER_CODES.TRANSIT || taskName === '移動') {
    return {
      badgeClass: 'bg-violet-100 text-violet-800 border-violet-300',
      label: CODE_LABEL_MAP[WORK_NUMBER_CODES.TRANSIT],
    };
  }
  if (code === WORK_NUMBER_CODES.STAY_ON_SITE || taskName?.includes('現地滞在')) {
    return {
      badgeClass: 'bg-blue-100 text-blue-800 border-blue-300',
      label: CODE_LABEL_MAP[WORK_NUMBER_CODES.STAY_ON_SITE],
    };
  }
  if (code === WORK_NUMBER_CODES.BREAK || taskName?.includes('休憩')) {
    return {
      badgeClass: 'bg-slate-200 text-slate-700 border-slate-300',
      label: CODE_LABEL_MAP[WORK_NUMBER_CODES.BREAK],
    };
  }
  if (code === WORK_NUMBER_CODES.METER || taskName?.includes('検針')) {
    return {
      badgeClass: 'bg-sky-100 text-sky-800 border-sky-300',
      label: CODE_LABEL_MAP[WORK_NUMBER_CODES.METER],
    };
  }
  if (code === WORK_NUMBER_CODES.MEETING) {
    return {
      badgeClass: 'bg-violet-100 text-violet-800 border-violet-300',
      label: CODE_LABEL_MAP[WORK_NUMBER_CODES.MEETING],
    };
  }
  if (code === WORK_NUMBER_CODES.OFFICE) {
    return {
      badgeClass: 'bg-amber-100 text-amber-800 border-amber-300',
      label: CODE_LABEL_MAP[WORK_NUMBER_CODES.OFFICE],
    };
  }
  if (code === '00053') {
    return {
      badgeClass: 'bg-amber-100 text-amber-800 border-amber-300',
      label: '入力',
    };
  }
  if (code === WORK_NUMBER_CODES.IN_HOUSE) {
    return {
      badgeClass: 'bg-indigo-100 text-indigo-800 border-indigo-300',
      label: CODE_LABEL_MAP[WORK_NUMBER_CODES.IN_HOUSE],
    };
  }
  if (code === WORK_NUMBER_CODES.ESTIMATE || taskName?.includes('見積')) {
    return {
      badgeClass: 'bg-teal-100 text-teal-800 border-teal-300',
      label: taskName?.includes('見積') ? '見積' : 'その他/不明',
    };
  }
  if (code === '00049') {
    return {
      badgeClass: 'bg-rose-100 text-rose-800 border-rose-300',
      label: '緊急',
    };
  }
  if (CODE_LABEL_MAP[code]) {
    return {
      badgeClass: 'bg-blue-50 text-blue-800 border-blue-200',
      label: CODE_LABEL_MAP[code],
    };
  }
  return {
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  };
}
