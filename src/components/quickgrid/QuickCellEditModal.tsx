import React from 'react';
import { Edit2, Trash2, RotateCcw, Save, X } from 'lucide-react';
import { Category } from '../../types';
import { QuickTaskCell } from '../../utils/quickGridCells';

interface QuickCellEditModalProps {
  editingCell: QuickTaskCell | null;
  categories: Category[];
  draftDetailLabel: string;
  setDraftDetailLabel: (v: string) => void;
  draftTaskName: string;
  setDraftTaskName: (v: string) => void;
  draftCategoryId: string;
  setDraftCategoryId: (v: string) => void;
  draftWorkNumber: string;
  setDraftWorkNumber: (v: string) => void;
  draftMeterBlocks: number[];
  setDraftMeterBlocks: (blocks: number[]) => void;
  onClose: () => void;
  onSave: () => void;
  onDelete: () => void;
  onResetAll: () => void;
}

export const QuickCellEditModal: React.FC<QuickCellEditModalProps> = ({
  editingCell,
  categories,
  draftDetailLabel,
  setDraftDetailLabel,
  draftTaskName,
  setDraftTaskName,
  draftCategoryId,
  setDraftCategoryId,
  draftWorkNumber,
  setDraftWorkNumber,
  draftMeterBlocks,
  setDraftMeterBlocks,
  onClose,
  onSave,
  onDelete,
  onResetAll,
}) => {
  if (!editingCell) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-150 space-y-4 p-5">
        <div className="flex items-center justify-between pb-2 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center">
              <Edit2 className="w-4 h-4" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-slate-900">コマの編集・削除</h4>
              <p className="text-[11px] text-slate-500">枠の内容を変更または初期化できます</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-3 text-xs">
          <div>
            <label className="font-bold text-slate-700 block mb-1">表示名（ラベル）</label>
            <input
              type="text"
              value={draftDetailLabel}
              onChange={(e) => setDraftDetailLabel(e.target.value)}
              placeholder="例: 現場 書類作成"
              className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 font-bold"
            />
          </div>

          <div>
            <label className="font-bold text-slate-700 block mb-1">作業内容（タスク名）</label>
            <input
              type="text"
              value={draftTaskName}
              onChange={(e) => setDraftTaskName(e.target.value)}
              placeholder="例: 書類作成"
              className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div>
            <label className="font-bold text-slate-700 block mb-1">所属カテゴリ</label>
            <select
              value={draftCategoryId}
              onChange={(e) => setDraftCategoryId(e.target.value)}
              className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-white"
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="font-bold text-slate-700 block mb-1">
              現場作業番号（5桁、空欄可）
            </label>
            <input
              type="text"
              value={draftWorkNumber}
              onChange={(e) => setDraftWorkNumber(e.target.value)}
              placeholder="例: 00051 / 15425"
              className="w-full text-xs font-mono font-bold px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          {draftCategoryId === 'meter' && (
            <div className="p-2.5 bg-sky-50 rounded-lg border border-sky-200 space-y-1.5">
              <span className="font-bold text-sky-900 block">検針ブロック選択 (1〜11)</span>
              <div className="grid grid-cols-11 gap-1">
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => {
                      if (draftMeterBlocks.includes(b)) {
                        const filtered = draftMeterBlocks.filter((x) => x !== b);
                        setDraftMeterBlocks(filtered.length ? filtered : [b]);
                      } else {
                        setDraftMeterBlocks([...draftMeterBlocks, b].sort((x, y) => x - y));
                      }
                    }}
                    className={`h-6 text-xs font-mono font-bold rounded ${
                      draftMeterBlocks.includes(b)
                        ? 'bg-sky-600 text-white'
                        : 'bg-white text-slate-700 border border-slate-200'
                    }`}
                  >
                    {b}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Modal Actions */}
        <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onDelete}
              className="inline-flex items-center gap-1 px-3 py-2 bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200 rounded-lg text-xs font-bold transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>この枠を削除</span>
            </button>
            <button
              type="button"
              onClick={onResetAll}
              className="inline-flex items-center gap-1 px-2.5 py-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg text-xs font-medium transition-colors cursor-pointer"
              title="全コマを初期状態に戻す"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">初期化</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-2 text-slate-600 hover:bg-slate-100 rounded-lg text-xs font-bold transition-colors cursor-pointer"
            >
              キャンセル
            </button>
            <button
              type="button"
              onClick={onSave}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition-colors shadow-xs cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>保存する</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
