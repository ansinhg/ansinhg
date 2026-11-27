import { Category } from '../types';

export interface ClassificationResult {
  categoryId: string;
  categoryName: string;
  matchedKeyword?: string;
  isOther: boolean;
  confidence: number; // 0.0 - 1.0
  reason: string;
}

/**
 * キーワード定義辞書
 * 各カテゴリに対する代表的な業務表現・同義語・関連語
 */
const CATEGORY_RULES: {
  id: string;
  defaultName: string;
  keywords: string[];
  exactMatches?: string[];
  patterns?: RegExp[];
}[] = [
  {
    id: 'meeting',
    defaultName: '会議・打合せ',
    keywords: [
      '会議',
      'ミーティング',
      'mtg',
      'MTG',
      '朝礼',
      '夕礼',
      '終礼',
      '1on1',
      '1対1',
      '協議',
      '打合せ',
      '打ち合わせ',
      'zoom',
      'teams',
      'google meet',
      '定例',
      '面談',
      '審議',
      '検討会',
      '報告会',
      '共有会',
      'キックオフ',
      'カンファレンス',
      'ディスカッション',
      '相談',
      'ヒアリング会',
      '株主総会',
      '取締役会',
    ],
    patterns: [/ミーティング/i, /会議/i, /mtg/i, /1on1/i, /朝礼/i, /打合/i],
  },
  {
    id: 'dev',
    defaultName: '開発・技術',
    keywords: [
      '開発',
      'コーディング',
      'プログラミング',
      '実装',
      'デバッグ',
      'バグ',
      'プルリク',
      'pr',
      'PR',
      'git',
      'github',
      'gitlab',
      'issue',
      'リファクタ',
      'テストコード',
      '単体テスト',
      '結合テスト',
      'api',
      'API',
      '設計',
      '基本設計',
      '詳細設計',
      'typescript',
      'javascript',
      'python',
      'react',
      'vue',
      'node',
      'sql',
      'システム開発',
      'バグ調査',
      '不具合修正',
      'ビルド',
      'リリース作業',
      'デプロイ',
      'フロントエンド',
      'バックエンド',
      'インフラ',
      'aws',
      'gcp',
      'docker',
      'ci/cd',
      'コードレビュー',
      '障害対応',
    ],
    patterns: [/開発/i, /実装/i, /コード/i, /バグ/i, /レビュー/i, /debug/i, /coding/i],
  },
  {
    id: 'study',
    defaultName: '学習・研修',
    keywords: [
      '学習',
      '勉強',
      '研修',
      '読書',
      'セミナー',
      '資格',
      '講習',
      'リサーチ',
      'インプット',
      '調査',
      'ドキュメント読み',
      'チュートリアル',
      '講座',
      'トレーニング',
      '勉強会',
      '復習',
      '予習',
      '調べ物',
      'キャッチアップ',
      'eラーニング',
      'ウェビナー',
      '技術書',
      '新技術検証',
      '情報収集',
      '自己研鑽',
      '教材',
    ],
    patterns: [/学習/i, /勉強/i, /研修/i, /セミナー/i, /資格/i, /リサーチ/i],
  },
  {
    id: 'break',
    defaultName: '休憩',
    keywords: [
      '休憩',
      'ランチ',
      '昼食',
      'ご飯',
      '昼休み',
      '散歩',
      'カフェ',
      '喫煙',
      'タバコ',
      '一服',
      '休息',
      '息抜き',
      '仮眠',
      'お昼',
      '昼ごはん',
      'お弁当',
      'コーヒーブレイク',
      'ティータイム',
      'トイレ',
      '軽食',
      '間食',
    ],
    patterns: [/休憩/i, /ランチ/i, /昼食/i, /昼休み/i, /休息/i],
  },
  {
    id: 'meter',
    defaultName: '検針',
    keywords: [
      '検針',
      'メーター',
      'ガスメーター',
      '水道メーター',
      '電気メーター',
      '指針',
      '検針準備',
      '検針処理',
      '00039',
      '39',
      'ブロック検針',
      '検針巡回',
      '指針確認',
      '検針票',
      'ハンディ端末',
    ],
    patterns: [/検針/i, /メーター/i, /00039/, /^39/],
  },
  {
    id: 'inspection',
    defaultName: '点検・保守巡回',
    keywords: [
      '点検',
      '保守',
      '巡回',
      'メンテナンス',
      '設備点検',
      '安全確認',
      '定期点検',
      '定期保守',
      'チェック',
      '異常確認',
      '保安巡回',
      '消防点検',
      '点検作業',
      '自主点検',
      'パトロール',
    ],
    patterns: [/点検/i, /保守/i, /巡回/i, /メンテナンス/i],
  },
  {
    id: 'field',
    defaultName: '現場作業',
    keywords: [
      '現場',
      '工事',
      '施工',
      '配管',
      '補修',
      '解体',
      '設置',
      '据付',
      '片付け',
      '現場作業',
      '作業',
      '養生',
      '搬入',
      '搬出',
      '資材',
      '工具',
      '配線',
      '取付',
      '取替',
      '溶接',
      '掘削',
      '埋め戻し',
      '現場清掃',
      '足場',
      '安全帯',
      '工区',
    ],
    patterns: [/現場/i, /工事/i, /施工/i, /配管/i, /補修/i, /据付/i],
  },
  {
    id: 'transit',
    defaultName: '移動',
    keywords: [
      '移動',
      '運転',
      '車両',
      '電車',
      '移動中',
      '往復',
      '直行',
      '直帰',
      '出発',
      '到着',
      '交通',
      'バス',
      'タクシー',
      'ドライブ',
      '現場へ移動',
      '帰社',
      '外出',
      '回送',
      '高速道路',
      '移動時間',
    ],
    patterns: [/移動/i, /運転/i, /直行/i, /直帰/i, /帰社/i],
  },
  {
    id: 'sales',
    defaultName: '営業・顧客対応',
    keywords: [
      '営業',
      '商談',
      '訪問',
      'ヒアリング',
      '見積',
      '見積もり',
      '見積書',
      '提案',
      'クライアント',
      '顧客',
      '顧客先',
      'アポ',
      '挨拶回り',
      'プレゼン',
      '電話対応',
      '問い合わせ対応',
      '受注',
      '契約',
      '新規開拓',
      'アフターフォロー',
      '顧客対応',
    ],
    patterns: [/営業/i, /商談/i, /見積/i, /顧客/i, /クライアント/i],
  },
  {
    id: 'office',
    defaultName: 'オフィス・事務',
    keywords: [
      '事務',
      'メール',
      '伝票',
      '請求書',
      '領収書',
      '書類',
      '報告書',
      '日報',
      '週報',
      '経理',
      '精算',
      '交通費',
      '資料作成',
      '発注',
      '申請',
      '稟議',
      'エクセル',
      'スプレッドシート',
      '印刷',
      'ファイリング',
      '整理',
      '雑務',
      '電話取り次ぎ',
      'スキャン',
      '事務処理',
    ],
    patterns: [/事務/i, /メール/i, /日報/i, /書類/i, /伝票/i, /請求/i, /資料/i],
  },
];

/**
 * ユーザーが入力した作業内容のテキストを解析し、
 * あらかじめ定義されたカテゴリに自動で割り当てる。
 * 分類できなかった場合は「その他」(other) を返す。
 */
export function classifyTaskText(
  inputText: string,
  categories: Category[]
): ClassificationResult {
  const text = (inputText || '').trim().toLowerCase();

  if (!text) {
    const otherCat = categories.find((c) => c.id === 'other');
    return {
      categoryId: otherCat ? 'other' : (categories[0]?.id || 'other'),
      categoryName: otherCat?.name || 'その他',
      isOther: true,
      confidence: 0,
      reason: 'テキストが未入力のため「その他」に分類しました',
    };
  }

  // 1. 各カテゴリのスコア計算
  let bestMatch: {
    ruleId: string;
    keyword?: string;
    score: number;
    reason: string;
  } | null = null;

  for (const rule of CATEGORY_RULES) {
    // パターンマッチチェック（高優先度）
    if (rule.patterns) {
      for (const pattern of rule.patterns) {
        if (pattern.test(text)) {
          const matchScore = 1.0;
          if (!bestMatch || matchScore > bestMatch.score) {
            bestMatch = {
              ruleId: rule.id,
              keyword: pattern.source,
              score: matchScore,
              reason: `パターン「${pattern.source}」に合致しました`,
            };
          }
        }
      }
    }

    // キーワード完全/部分一致チェック
    for (const kw of rule.keywords) {
      const lowerKw = kw.toLowerCase();
      if (text === lowerKw) {
        // 完全一致
        const score = 1.2;
        if (!bestMatch || score > bestMatch.score) {
          bestMatch = {
            ruleId: rule.id,
            keyword: kw,
            score,
            reason: `キーワード「${kw}」と完全に一致しました`,
          };
        }
      } else if (text.includes(lowerKw)) {
        // 部分一致：キーワードの長さで重要度を重み付け
        const score = 0.5 + Math.min(0.4, lowerKw.length * 0.08);
        if (!bestMatch || score > bestMatch.score) {
          bestMatch = {
            ruleId: rule.id,
            keyword: kw,
            score,
            reason: `キーワード「${kw}」が含まれています`,
          };
        }
      }
    }
  }

  // カテゴリ一覧から合致するカテゴリを探す
  if (bestMatch && bestMatch.score >= 0.5) {
    // アプリ内のカテゴリ一覧に存在するか検証
    const targetCat = categories.find((c) => c.id === bestMatch!.ruleId);
    if (targetCat) {
      return {
        categoryId: targetCat.id,
        categoryName: targetCat.name,
        matchedKeyword: bestMatch.keyword,
        isOther: false,
        confidence: Math.min(1.0, bestMatch.score),
        reason: bestMatch.reason,
      };
    }

    // もし meeting や study などのIDがカテゴリ一覧にまだ無い場合でも名前でマッチを試みる
    const ruleDef = CATEGORY_RULES.find((r) => r.id === bestMatch!.ruleId);
    if (ruleDef) {
      const byName = categories.find((c) => c.name.includes(ruleDef.defaultName.slice(0, 2)));
      if (byName) {
        return {
          categoryId: byName.id,
          categoryName: byName.name,
          matchedKeyword: bestMatch.keyword,
          isOther: false,
          confidence: Math.min(1.0, bestMatch.score),
          reason: bestMatch.reason,
        };
      }
    }
  }

  // 分類できなかった場合は「その他」
  const otherCat = categories.find((c) => c.id === 'other') || {
    id: 'other',
    name: 'その他',
    color: '#94a3b8',
    textColor: '#475569',
    iconName: 'HelpCircle',
  };

  return {
    categoryId: otherCat.id,
    categoryName: otherCat.name,
    isOther: true,
    confidence: 0.1,
    reason: '自動判定に該当しなかったため「その他」に設定されました（後から割り振れます）',
  };
}
