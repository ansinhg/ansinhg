import React, { useState, useRef } from 'react';
import {
  X,
  Plus,
  Trash2,
  RotateCcw,
  Check,
  Edit2,
  GripVertical,
  ChevronDown,
  ChevronUp,
  Info,
} from 'lucide-react';
import { Category, TaskPreset } from '../types';
import { ConfirmDialog, useConfirmDialog } from './ConfirmDialog';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  categories: Category[];
  presets: TaskPreset[];
  onUpdateCategories: (categories: Category[]) => void;
  onUpdatePresets: (presets: TaskPreset[]) => void;
  onResetDefaults: () => void;
}

const COLOR_PALETTE = [
  '#2563eb', // Blue
  '#7c3aed', // Violet
  '#0891b2', // Cyan
  '#059669', // Emerald
  '#d97706', // Amber
  '#e11d48', // Rose
  '#4f46e5', // Indigo
  '#0d9488', // Teal
  '#ea580c', // Orange
  '#64748b', // Slate
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  categories,
  presets,
  onUpdateCategories,
  onUpdatePresets,
  onResetDefaults,
}) => {
  const { openConfirm, openAlert, dialogProps } = useConfirmDialog();
  const [activeTab, setActiveTab] = useState<'presets' | 'categories'>('presets');

  // Drag and Drop state
  const [draggedPresetId, setDraggedPresetId] = useState<string | null>(null);
  const [dragOverCategoryId, setDragOverCategoryId] = useState<string | null>(null);
  const [feedbackToast, setFeedbackToast] = useState<string | null>(null);

  // Expanded categories in the categories tab
  const [expandedCategoryIds, setExpandedCategoryIds] = useState<Set<string>>(() => {
    // Default all expanded so user immediately sees what belongs to each category
    return new Set(categories.map((c) => c.id));
  });

  const toggleCategoryExpand = (catId: string) => {
    setExpandedCategoryIds((prev) => {
      const next = new Set(prev);
      if (next.has(catId)) next.delete(catId);
      else next.add(catId);
      return next;
    });
  };

  // Editing preset modal (triggered by long-press or edit button)
  const [editingPreset, setEditingPreset] = useState<TaskPreset | null>(null);
  const [editPresetName, setEditPresetName] = useState('');
  const [editPresetCatId, setEditPresetCatId] = useState('');
  const [editPresetDuration, setEditPresetDuration] = useState('30');

  // Long press timer refs for touch devices
  const longPressTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isLongPressTriggeredRef = useRef(false);

  // New Category Form state
  const [newCatName, setNewCatName] = useState('');
  const [newCatColor, setNewCatColor] = useState(COLOR_PALETTE[0]);

  // New Preset Form state
  const [newPresetCatId, setNewPresetCatId] = useState(categories[0]?.id || '');
  const [newPresetName, setNewPresetName] = useState('');
  const [newPresetDuration, setNewPresetDuration] = useState('30');

  if (!isOpen) return null;

  const openEditPreset = (preset: TaskPreset) => {
    setEditingPreset(preset);
    setEditPresetName(preset.name);
    setEditPresetCatId(preset.categoryId);
    setEditPresetDuration(String(preset.defaultMinutes || 30));
  };

  const handleSavePresetEdit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!editingPreset || !editPresetName.trim() || !editPresetCatId) return;

    const updated: TaskPreset = {
      ...editingPreset,
      name: editPresetName.trim(),
      categoryId: editPresetCatId,
      defaultMinutes: parseInt(editPresetDuration, 10) || 30,
    };

    onUpdatePresets(presets.map((p) => (p.id === editingPreset.id ? updated : p)));
    setEditingPreset(null);
    setFeedbackToast(`「${updated.name}」の変更を保存しました`);
    setTimeout(() => setFeedbackToast(null), 2500);
  };

  // ドラッグ＆ドロップによる所属カテゴリー変更
  const handleMovePresetToCategory = (presetId: string, targetCatId: string) => {
    const preset = presets.find((p) => p.id === presetId);
    if (!preset || preset.categoryId === targetCatId) return;

    const targetCat = categories.find((c) => c.id === targetCatId);
    onUpdatePresets(presets.map((p) => (p.id === presetId ? { ...p, categoryId: targetCatId } : p)));
    setFeedbackToast(`「${preset.name}」を分野「${targetCat?.name || '分野'}」へ所属変更しました`);
    setTimeout(() => setFeedbackToast(null), 3000);
  };

  // タッチ長押しハンドラー
  const handleItemTouchStart = (preset: TaskPreset) => {
    isLongPressTriggeredRef.current = false;
    if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = setTimeout(() => {
      isLongPressTriggeredRef.current = true;
      openEditPreset(preset);
    }, 500);
  };

  const handleItemTouchEnd = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleItemTouchMove = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleAddCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;

    const newId = `custom-cat-${Date.now()}`;
    const newCategory: Category = {
      id: newId,
      name: newCatName.trim(),
      color: newCatColor,
      textColor: newCatColor,
      iconName: 'Zap',
    };

    onUpdateCategories([...categories, newCategory]);
    setExpandedCategoryIds((prev) => new Set([...prev, newId]));
    setNewCatName('');
    setFeedbackToast(`分野「${newCategory.name}」を追加しました`);
    setTimeout(() => setFeedbackToast(null), 2500);
  };

  const handleDeleteCategory = (id: string) => {
    if (categories.length <= 1) {
      openAlert('最低1つの分野が必要です');
      return;
    }
    openConfirm(
      {
        title: '分野の削除',
        message: 'この分野を削除しますか？紐付く作業プリセットも削除されます。',
        confirmLabel: '削除する',
      },
      () => {
        onUpdateCategories(categories.filter((c) => c.id !== id));
        onUpdatePresets(presets.filter((p) => p.categoryId !== id));
      }
    );
  };

  const handleAddPreset = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPresetName.trim() || !newPresetCatId) return;

    const newPreset: TaskPreset = {
      id: `custom-pre-${Date.now()}`,
      categoryId: newPresetCatId,
      name: newPresetName.trim(),
      defaultMinutes: parseInt(newPresetDuration, 10) || 30,
    };

    onUpdatePresets([...presets, newPreset]);
    setNewPresetName('');
    setFeedbackToast(`作業「${newPreset.name}」を追加しました`);
    setTimeout(() => setFeedbackToast(null), 2500);
  };

  const handleDeletePreset = (id: string) => {
    const target = presets.find((p) => p.id === id);
    onUpdatePresets(presets.filter((p) => p.id !== id));
    if (editingPreset?.id === id) setEditingPreset(null);
    if (target) {
      setFeedbackToast(`「${target.name}」を削除しました`);
      setTimeout(() => setFeedbackToast(null), 2500);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
      <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150 flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              分野・作業プリセットの管理設定
            </h3>
            <p className="text-xs text-slate-500">
              項目の長押しで編集、ドラッグ＆ドロップで所属カテゴリーを変更できます
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Feedback Toast */}
        {feedbackToast && (
          <div className="px-6 py-2 bg-emerald-50 border-b border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-1.5 animate-in fade-in">
            <Check className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{feedbackToast}</span>
          </div>
        )}

        {/* Tab switch */}
        <div className="flex border-b border-slate-200 px-6 bg-slate-50">
          <button
            onClick={() => setActiveTab('presets')}
            className={`py-3 px-4 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'presets'
                ? 'border-blue-600 text-blue-700 bg-white'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            作業選択プリセット ({presets.length}件)
          </button>
          <button
            onClick={() => setActiveTab('categories')}
            className={`py-3 px-4 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'categories'
                ? 'border-blue-600 text-blue-700 bg-white'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            分野カテゴリー ({categories.length}個)
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 flex-1 overflow-y-auto space-y-6 text-xs">
          {activeTab === 'presets' ? (
            <>
              {/* Add new preset form */}
              <form
                onSubmit={handleAddPreset}
                className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-3"
              >
                <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                  <Plus className="w-3.5 h-3.5 text-blue-600" />
                  <span>新規作業ボタンの追加</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <div className="sm:col-span-4">
                    <label className="block text-[11px] text-slate-500 mb-1">
                      所属分野
                    </label>
                    <select
                      value={newPresetCatId}
                      onChange={(e) => setNewPresetCatId(e.target.value)}
                      className="w-full p-2 bg-white border border-slate-300 rounded text-xs focus:ring-1 focus:ring-blue-500"
                    >
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-5">
                    <label className="block text-[11px] text-slate-500 mb-1">
                      作業内容名
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="例: 仕様書作成、テスト実施"
                      value={newPresetName}
                      onChange={(e) => setNewPresetName(e.target.value)}
                      className="w-full p-2 bg-white border border-slate-300 rounded text-xs focus:ring-1 focus:ring-blue-500"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <label className="block text-[11px] text-slate-500 mb-1">
                      目安所要時間
                    </label>
                    <select
                      value={newPresetDuration}
                      onChange={(e) => setNewPresetDuration(e.target.value)}
                      className="w-full p-2 bg-white border border-slate-300 rounded text-xs focus:ring-1 focus:ring-blue-500"
                    >
                      <option value="15">15分</option>
                      <option value="30">30分</option>
                      <option value="45">45分</option>
                      <option value="60">60分</option>
                      <option value="90">90分</option>
                      <option value="120">120分</option>
                    </select>
                  </div>
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded font-medium shadow-xs cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>追加する</span>
                  </button>
                </div>
              </form>

              {/* Guide banner for drag & drop and long-press */}
              <div className="flex items-center gap-2 p-2.5 bg-blue-50/70 border border-blue-200 rounded-lg text-blue-900 text-[11px]">
                <Info className="w-4 h-4 text-blue-600 shrink-0" />
                <span>
                  💡 項目を<strong>長押し（または鉛筆マーク）</strong>で編集、<strong>ドラッグ＆ドロップ</strong>で別カテゴリーへ所属を移動できます。
                </span>
              </div>

              {/* Existing presets list grouped by category */}
              <div className="space-y-4">
                <div className="font-semibold text-slate-700">登録済み作業一覧:</div>
                {categories.map((cat) => {
                  const catPresets = presets.filter((p) => p.categoryId === cat.id);
                  const isDragOver = dragOverCategoryId === cat.id;

                  return (
                    <div
                      key={cat.id}
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'move';
                        if (dragOverCategoryId !== cat.id) setDragOverCategoryId(cat.id);
                      }}
                      onDragLeave={(e) => {
                        if (e.currentTarget === e.target) {
                          setDragOverCategoryId(null);
                        }
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        const presetId = e.dataTransfer.getData('text/plain') || draggedPresetId;
                        if (presetId) {
                          handleMovePresetToCategory(presetId, cat.id);
                        }
                        setDragOverCategoryId(null);
                        setDraggedPresetId(null);
                      }}
                      className={`border rounded-lg p-3 transition-all ${
                        isDragOver
                          ? 'bg-blue-50/70 border-blue-500 ring-2 ring-blue-400'
                          : 'bg-white border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                        <div className="flex items-center gap-2 font-semibold text-slate-800">
                          <span
                            className="w-2.5 h-2.5 rounded-full"
                            style={{ backgroundColor: cat.color }}
                          />
                          <span>{cat.name}</span>
                          <span className="text-[11px] text-slate-400 font-normal">
                            ({catPresets.length}件)
                          </span>
                        </div>
                        {isDragOver && (
                          <span className="text-[10px] font-bold text-blue-700 bg-blue-100 px-2 py-0.5 rounded">
                            ドロップしてこの分野に所属変更
                          </span>
                        )}
                      </div>

                      <div className="mt-2 divide-y divide-slate-100 min-h-[38px]">
                        {catPresets.map((preset) => (
                          <div
                            key={preset.id}
                            draggable={true}
                            onDragStart={(e) => {
                              e.dataTransfer.setData('text/plain', preset.id);
                              setDraggedPresetId(preset.id);
                            }}
                            onDragEnd={() => {
                              setDraggedPresetId(null);
                              setDragOverCategoryId(null);
                            }}
                            onTouchStart={() => handleItemTouchStart(preset)}
                            onTouchEnd={handleItemTouchEnd}
                            onTouchMove={handleItemTouchMove}
                            onDoubleClick={() => openEditPreset(preset)}
                            className="py-2 px-2 flex items-center justify-between text-xs hover:bg-slate-50 rounded cursor-grab active:cursor-grabbing select-none group transition-colors"
                            title="ドラッグで所属変更 / 長押しまたはクリックで編集"
                          >
                            <div className="flex items-center gap-2 flex-1 min-w-0">
                              <GripVertical className="w-3.5 h-3.5 text-slate-300 group-hover:text-slate-500 shrink-0" />
                              <span className="text-slate-800 font-medium truncate">
                                {preset.name}
                              </span>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-slate-400 font-mono-numbers text-[11px]">
                                {preset.defaultMinutes || 30}分
                              </span>
                              <button
                                type="button"
                                onClick={() => openEditPreset(preset)}
                                className="text-slate-400 hover:text-blue-600 p-1 rounded hover:bg-slate-100 cursor-pointer"
                                title="編集（長押しでも可）"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeletePreset(preset.id)}
                                className="text-slate-400 hover:text-red-600 p-1 rounded hover:bg-slate-100 cursor-pointer"
                                title="削除"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}

                        {catPresets.length === 0 && (
                          <div className="py-3 text-center text-slate-400 text-xs border border-dashed border-slate-200 rounded-md my-1">
                            {isDragOver
                              ? 'ここにドロップして所属変更'
                              : 'この分野のプリセットはありません（項目をドラッグして追加可能）'}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <>
              {/* Add category form */}
              <form
                onSubmit={handleAddCategory}
                className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-3"
              >
                <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                  <Plus className="w-3.5 h-3.5 text-blue-600" />
                  <span>新規分野カテゴリーの追加</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <div className="sm:col-span-6">
                    <label className="block text-[11px] text-slate-500 mb-1">
                      分野カテゴリー名
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="例: デザイン、マーケティング、営業"
                      value={newCatName}
                      onChange={(e) => setNewCatName(e.target.value)}
                      className="w-full p-2 bg-white border border-slate-300 rounded text-xs focus:ring-1 focus:ring-blue-500"
                    />
                  </div>

                  <div className="sm:col-span-6">
                    <label className="block text-[11px] text-slate-500 mb-1">
                      テーマカラー選択
                    </label>
                    <div className="flex items-center gap-1.5 flex-wrap pt-1">
                      {COLOR_PALETTE.map((color) => (
                        <button
                          type="button"
                          key={color}
                          onClick={() => setNewCatColor(color)}
                          className={`w-6 h-6 rounded-full flex items-center justify-center transition-transform cursor-pointer ${
                            newCatColor === color ? 'scale-110 ring-2 ring-slate-800 ring-offset-1' : ''
                          }`}
                          style={{ backgroundColor: color }}
                        >
                          {newCatColor === color && (
                            <Check className="w-3 h-3 text-white" />
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded font-medium shadow-xs cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>分野を追加する</span>
                  </button>
                </div>
              </form>

              {/* Guide banner */}
              <div className="flex items-center gap-2 p-2.5 bg-blue-50/70 border border-blue-200 rounded-lg text-blue-900 text-[11px]">
                <Info className="w-4 h-4 text-blue-600 shrink-0" />
                <span>
                  💡 <strong>「○個の作業項目」</strong>をクリックして所属一覧を展開・確認できます。項目を他の分野へ<strong>ドラッグ＆ドロップ</strong>して所属を変更できます。
                </span>
              </div>

              {/* Categories list with expandable items and drop zones */}
              <div className="space-y-3">
                <div className="font-semibold text-slate-700">
                  登録済み分野と所属作業項目 ({categories.length}個):
                </div>

                <div className="space-y-2.5">
                  {categories.map((c) => {
                    const catPresets = presets.filter((p) => p.categoryId === c.id);
                    const isExpanded = expandedCategoryIds.has(c.id);
                    const isDragOver = dragOverCategoryId === c.id;

                    return (
                      <div
                        key={c.id}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.dataTransfer.dropEffect = 'move';
                          if (dragOverCategoryId !== c.id) setDragOverCategoryId(c.id);
                        }}
                        onDragLeave={(e) => {
                          if (e.currentTarget === e.target) {
                            setDragOverCategoryId(null);
                          }
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          const presetId = e.dataTransfer.getData('text/plain') || draggedPresetId;
                          if (presetId) {
                            handleMovePresetToCategory(presetId, c.id);
                          }
                          setDragOverCategoryId(null);
                          setDraggedPresetId(null);
                        }}
                        className={`border rounded-xl p-3.5 transition-all ${
                          isDragOver
                            ? 'bg-blue-50/80 border-blue-500 ring-2 ring-blue-400'
                            : 'bg-white border-slate-200'
                        }`}
                      >
                        {/* Category Header Row */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className="w-4 h-4 rounded-full shrink-0 shadow-xs"
                              style={{ backgroundColor: c.color }}
                            />
                            <span className="font-bold text-slate-900 text-sm truncate">
                              {c.name}
                            </span>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {/* ユーザー要件: 2個の作業項目となっている部分に何が所属しているか確認できるようにする */}
                            <button
                              type="button"
                              onClick={() => toggleCategoryExpand(c.id)}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                                isExpanded
                                  ? 'bg-blue-50 text-blue-700 border-blue-200'
                                  : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                              }`}
                              title="クリックして所属している作業項目一覧を表示・非表示"
                            >
                              <span>{catPresets.length}個の作業項目</span>
                              {isExpanded ? (
                                <ChevronUp className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5" />
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => handleDeleteCategory(c.id)}
                              className="text-slate-400 hover:text-red-600 p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"
                              title="分野を削除"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Collapsed Preview Chips */}
                        {!isExpanded && catPresets.length > 0 && (
                          <div className="mt-2 flex items-center gap-1.5 flex-wrap">
                            <span className="text-[10px] text-slate-400">所属:</span>
                            {catPresets.slice(0, 5).map((p) => (
                              <span
                                key={p.id}
                                className="px-2 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-700 border border-slate-200"
                              >
                                {p.name}
                              </span>
                            ))}
                            {catPresets.length > 5 && (
                              <span className="text-[10px] text-slate-400 font-mono">
                                他 {catPresets.length - 5} 件
                              </span>
                            )}
                          </div>
                        )}

                        {/* Expanded Items List with Drag-and-Drop and Long-Press Edit */}
                        {isExpanded && (
                          <div className="mt-3 pt-3 border-t border-slate-100 space-y-1.5 animate-in fade-in duration-100">
                            <div className="flex items-center justify-between text-[11px] text-slate-500 pb-1">
                              <span>所属している作業項目一覧（長押し・クリックで編集、ドラッグで移動）:</span>
                              <span className="text-[10px] font-bold text-slate-400">
                                計 {catPresets.length} 件
                              </span>
                            </div>

                            <div className="space-y-1.5 min-h-[36px]">
                              {catPresets.map((preset) => (
                                <div
                                  key={preset.id}
                                  draggable={true}
                                  onDragStart={(e) => {
                                    e.dataTransfer.setData('text/plain', preset.id);
                                    setDraggedPresetId(preset.id);
                                  }}
                                  onDragEnd={() => {
                                    setDraggedPresetId(null);
                                    setDragOverCategoryId(null);
                                  }}
                                  onTouchStart={() => handleItemTouchStart(preset)}
                                  onTouchEnd={handleItemTouchEnd}
                                  onTouchMove={handleItemTouchMove}
                                  onDoubleClick={() => openEditPreset(preset)}
                                  className="py-1.5 px-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg flex items-center justify-between text-xs cursor-grab active:cursor-grabbing select-none group transition-all"
                                  title="ドラッグして他の分野へ移動 / 長押しまたはクリックで編集"
                                >
                                  <div className="flex items-center gap-2 min-w-0 flex-1">
                                    <GripVertical className="w-3.5 h-3.5 text-slate-300 group-hover:text-slate-500 shrink-0" />
                                    <span className="font-semibold text-slate-800 truncate">
                                      {preset.name}
                                    </span>
                                  </div>

                                  <div className="flex items-center gap-2 shrink-0">
                                    <span className="text-slate-500 font-mono text-[11px]">
                                      目安: {preset.defaultMinutes || 30}分
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => openEditPreset(preset)}
                                      className="text-slate-400 hover:text-blue-600 p-1 rounded hover:bg-white cursor-pointer"
                                      title="編集（長押しでも可）"
                                    >
                                      <Edit2 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeletePreset(preset.id)}
                                      className="text-slate-400 hover:text-red-600 p-1 rounded hover:bg-white cursor-pointer"
                                      title="削除"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                              ))}

                              {catPresets.length === 0 && (
                                <div className="py-2.5 text-center text-slate-400 text-xs border border-dashed border-slate-200 rounded-lg">
                                  {isDragOver
                                    ? 'ここにドロップして所属変更'
                                    : 'この分野には現在作業項目がありません（ドラッグして追加可能）'}
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex items-center justify-between">
          <button
            onClick={onResetDefaults}
            className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-800 text-xs transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>初期プリセットに戻す</span>
          </button>

          <button
            onClick={onClose}
            className="px-5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
          >
            完了
          </button>
        </div>

        {/* Edit Preset Modal (ユーザー要件: 長押しすることで記入などの編集を行えるようにする) */}
        {editingPreset && (
          <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-100">
            <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-md p-5 space-y-4 animate-in zoom-in-95 duration-100">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center font-bold">
                    <Edit2 className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">作業プリセットの編集</h4>
                    <p className="text-[11px] text-slate-500">作業名や所属分野カテゴリーを変更できます</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingPreset(null)}
                  className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSavePresetEdit} className="space-y-3.5 text-xs">
                <div>
                  <label className="block text-slate-700 font-bold mb-1">作業名</label>
                  <input
                    type="text"
                    required
                    value={editPresetName}
                    onChange={(e) => setEditPresetName(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-medium focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    placeholder="作業名を入力"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1">
                    所属分野カテゴリー（ドロップダウンでも変更可能）
                  </label>
                  <select
                    value={editPresetCatId}
                    onChange={(e) => setEditPresetCatId(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-medium focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1">目安所要時間</label>
                  <select
                    value={editPresetDuration}
                    onChange={(e) => setEditPresetDuration(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-medium focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  >
                    <option value="15">15分</option>
                    <option value="30">30分</option>
                    <option value="45">45分</option>
                    <option value="60">60分</option>
                    <option value="90">90分</option>
                    <option value="120">120分</option>
                  </select>
                </div>

                <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => handleDeletePreset(editingPreset.id)}
                    className="px-3 py-2 text-red-600 hover:bg-red-50 rounded-lg font-bold flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>削除</span>
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingPreset(null)}
                      className="px-3 py-2 text-slate-600 hover:bg-slate-100 rounded-lg font-bold cursor-pointer"
                    >
                      キャンセル
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold shadow-xs cursor-pointer"
                    >
                      保存する
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>

      <ConfirmDialog {...dialogProps} />
    </div>
  );
};

