export interface Category {
  id: string;
  name: string;
  color: string;
  textColor: string;
  iconName: string;
}

export interface TaskPreset {
  id: string;
  categoryId: string;
  name: string;
  description?: string;
  defaultMinutes?: number;
}

export interface TimeLog {
  id: string;
  categoryId: string;
  taskName: string;
  startTime: number; // epoch ms
  endTime: number; // epoch ms
  durationMinutes: number; // calculated rounded minutes or exact
  memo: string;
  location?: string; // 場所（現場名、顧客先名、住所、オフィス等）
  coordinates?: {
    latitude: number;
    longitude: number;
    accuracy?: number;
  };
  meterBlocks?: number[]; // 検針時に選択された1〜11の複数数字ブロック
  workNumber?: string; // 現場作業選択時の数字（直近番号を参考にした工区・現場番号等）
  tags?: string[];
  motionActiveMinutes?: number; // スマホ動作検知による実稼働時間（分）
  motionPercentage?: number; // 稼働割合（%）
  motionDetected?: boolean; // スマホ動作検知有無
}

export interface ActiveTask {
  categoryId: string;
  taskName: string;
  startTime: number;
  memo: string;
  location?: string;
  coordinates?: {
    latitude: number;
    longitude: number;
    accuracy?: number;
  };
  meterBlocks?: number[]; // 検針時に選択された1〜11の複数数字ブロック
  workNumber?: string; // 現場作業選択時の数字（直近番号を参考にした工区・現場番号等）
  tags?: string[];
  motionActiveSeconds?: number; // 計測中の累積スマホ動作秒数
  motionTrackingEnabled?: boolean; // モーション検知有効化フラグ
}

export type TimeFilterPeriod = 'today' | 'yesterday' | 'this_week' | 'this_month' | 'all' | 'custom';

export type LocationType = 'office' | 'field' | 'meter' | 'client' | 'transit' | 'remote' | 'other';

export interface LocationItem {
  id: string;
  name: string;
  type: LocationType;
  address?: string;
  notes?: string;
  isDefault?: boolean;
}

export interface CategoryBreakdown {
  category: Category;
  totalMinutes: number;
  percentage: number;
  taskBreakdown: {
    taskName: string;
    minutes: number;
    count: number;
    percentage: number;
  }[];
  logCount: number;
}
