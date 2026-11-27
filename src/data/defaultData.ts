import { Category, TaskPreset, LocationItem } from '../types';

export const DEFAULT_LOCATIONS: LocationItem[] = [
  { id: 'loc-1', name: '本社オフィス', type: 'office', isDefault: true, notes: '事務処理・社内会議・伝票整理' },
  { id: 'loc-2', name: '中央区第1検針地区', type: 'meter', notes: '第1検針エリア（1〜5ブロック）' },
  { id: 'loc-3', name: '中央区第2検針地区', type: 'meter', notes: '第2検針エリア（6〜11ブロック）' },
  { id: 'loc-4', name: '第1工区現場', type: 'field', notes: 'メイン配管工事・定期点検' },
  { id: 'loc-5', name: '第2工区現場', type: 'field', notes: '改修工事・設備更新' },
  { id: 'loc-6', name: '顧客先（A社様）', type: 'client', notes: '定期訪問・打合せ協議' },
  { id: 'loc-7', name: '顧客先（B社様）', type: 'client', notes: '現地調査・見積提示' },
  { id: 'loc-8', name: '移動中', type: 'transit', notes: '現場・検針・顧客先間の移動' },
  { id: 'loc-9', name: 'リモート / 自宅', type: 'remote', notes: 'テレワーク・事務作業' },
];

export const FREQUENT_LOCATION_PRESETS = DEFAULT_LOCATIONS.map((l) => l.name);

export const DEFAULT_CATEGORIES: Category[] = [
  {
    id: 'meter',
    name: '検針',
    color: '#0284c7', // Sky-600
    textColor: '#0369a1',
    iconName: 'Compass',
  },
  {
    id: 'inspection',
    name: '点検・保守巡回',
    color: '#0d9488', // Teal-600
    textColor: '#0f766e',
    iconName: 'ShieldCheck',
  },
  {
    id: 'field',
    name: '現場作業',
    color: '#2563eb', // Blue-600
    textColor: '#1d4ed8',
    iconName: 'FolderKanban',
  },
  {
    id: 'transit',
    name: '移動',
    color: '#8b5cf6', // Violet-500
    textColor: '#7c3aed',
    iconName: 'Navigation',
  },
  {
    id: 'break',
    name: '休憩',
    color: '#64748b', // Slate-500
    textColor: '#475569',
    iconName: 'Coffee',
  },
  {
    id: 'sales',
    name: '営業・顧客対応',
    color: '#059669', // Emerald-600
    textColor: '#047857',
    iconName: 'Users',
  },
  {
    id: 'office',
    name: 'オフィス・事務',
    color: '#d97706', // Amber-600
    textColor: '#b45309',
    iconName: 'FileText',
  },
  {
    id: 'dev',
    name: '開発・技術',
    color: '#4f46e5', // Indigo-600
    textColor: '#4338ca',
    iconName: 'Code',
  },
  {
    id: 'meeting',
    name: '会議・打合せ',
    color: '#7c3aed', // Violet-600
    textColor: '#6d28d9',
    iconName: 'Users',
  },
  {
    id: 'study',
    name: '学習・研修',
    color: '#0891b2', // Cyan-600
    textColor: '#0e7490',
    iconName: 'BookOpen',
  },
  {
    id: 'other',
    name: 'その他（未分類）',
    color: '#94a3b8', // Slate-400
    textColor: '#475569',
    iconName: 'HelpCircle',
  },
];

export const DEFAULT_PRESETS: TaskPreset[] = [
  // 1. 検針 (検針: 1〜11のブロック選択、検針準備及び処理)
  { id: 'pre-meter-1', categoryId: 'meter', name: '検針', defaultMinutes: 45 },
  { id: 'pre-meter-2', categoryId: 'meter', name: '検針準備及び処理', defaultMinutes: 30 },

  // 2. 点検・保守巡回 (別項目として独立)
  { id: 'pre-insp-1', categoryId: 'inspection', name: '点検・保守巡回', defaultMinutes: 45 },

  // 3. 現場作業 (会議は現場にもある)
  { id: 'pre-field-1', categoryId: 'field', name: '作業', defaultMinutes: 60 },
  { id: 'pre-field-2', categoryId: 'field', name: '現場会議', defaultMinutes: 30 },
  { id: 'pre-field-doc', categoryId: 'field', name: '書類作成', defaultMinutes: 30 },
  { id: 'pre-field-3', categoryId: 'field', name: '工事・施工', defaultMinutes: 90 },
  { id: 'pre-field-4', categoryId: 'field', name: '現場片付け・安全確認', defaultMinutes: 20 },

  // 4. 移動 (移動は一つで統一)
  { id: 'pre-transit-1', categoryId: 'transit', name: '移動', defaultMinutes: 30 },

  // 5. 休憩 (小休憩昼休憩など分けず休憩にて統一)
  { id: 'pre-break-1', categoryId: 'break', name: '休憩', defaultMinutes: 60 },

  // 6. 営業・顧客対応
  { id: 'pre-sales-1', categoryId: 'sales', name: '顧客先打ち合わせ', defaultMinutes: 60 },
  { id: 'pre-sales-2', categoryId: 'sales', name: '見積もり', defaultMinutes: 30 },
  { id: 'pre-sales-3', categoryId: 'sales', name: '顧客先訪問・ヒアリング', defaultMinutes: 45 },

  // 7. オフィス・事務 (会議はオフィスにもある)
  { id: 'pre-office-input', categoryId: 'office', name: '入力', defaultMinutes: 10 },
  { id: 'pre-office-1', categoryId: 'office', name: '社内会議', defaultMinutes: 45 },
  { id: 'pre-office-doc', categoryId: 'office', name: '書類作成', defaultMinutes: 30 },
  { id: 'pre-office-2', categoryId: 'office', name: 'メール作成', defaultMinutes: 20 },
  { id: 'pre-office-3', categoryId: 'office', name: '資料作成', defaultMinutes: 45 },
  { id: 'pre-office-4', categoryId: 'office', name: '日報・報告書作成', defaultMinutes: 15 },

  // 8. 開発・技術
  { id: 'pre-dev-1', categoryId: 'dev', name: 'コーディング', defaultMinutes: 90 },
  { id: 'pre-dev-2', categoryId: 'dev', name: 'コードレビュー', defaultMinutes: 30 },
  { id: 'pre-dev-3', categoryId: 'dev', name: 'バグ調査・デバッグ', defaultMinutes: 45 },

  // 9. 会議・打合せ
  { id: 'pre-meet-1', categoryId: 'meeting', name: '定例会議', defaultMinutes: 45 },
  { id: 'pre-meet-2', categoryId: 'meeting', name: 'チームミーティング', defaultMinutes: 30 },
  { id: 'pre-meet-3', categoryId: 'meeting', name: '1on1面談', defaultMinutes: 30 },

  // 10. 学習・研修
  { id: 'pre-study-1', categoryId: 'study', name: '業務学習・リサーチ', defaultMinutes: 60 },
  { id: 'pre-study-2', categoryId: 'study', name: '技術研修・勉強会', defaultMinutes: 60 },
  { id: 'pre-study-3', categoryId: 'study', name: '書籍・ドキュメント確認', defaultMinutes: 30 },

  // 11. その他（未分類）
  { id: 'pre-other-1', categoryId: 'other', name: 'その他作業', defaultMinutes: 30 },
];

