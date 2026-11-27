import React, { useState, useMemo } from 'react';
import {
  MapPin,
  Plus,
  Edit2,
  Trash2,
  Check,
  Star,
  ArrowUp,
  ArrowDown,
  Search,
  RotateCcw,
  Building,
  Compass,
  FolderKanban,
  Users,
  Navigation,
  Laptop,
  HelpCircle,
  X,
  GripVertical,
} from 'lucide-react';
import { LocationItem, LocationType, TimeLog } from '../types';
import { LocationMapModal } from './LocationMapModal';
import { ConfirmDialog, useConfirmDialog } from './ConfirmDialog';
import { acquireCurrentCoords, reverseGeocodeLocation } from '../utils/gpsTracker';

interface LocationManagerProps {
  locations: LocationItem[];
  logs: TimeLog[];
  onAddLocation: (loc: Omit<LocationItem, 'id'>) => void;
  onUpdateLocation: (id: string, updated: Partial<LocationItem>) => void;
  onDeleteLocation: (id: string) => void;
  onReorderLocations: (newOrder: LocationItem[]) => void;
  onSetDefaultLocation: (id: string) => void;
  onResetDefaultLocations: () => void;
  onSelectLocationForTracker?: (locationName: string) => void;
}

const TYPE_CONFIG: Record<
  LocationType,
  { label: string; bg: string; text: string; border: string; icon: React.ReactNode }
> = {
  office: {
    label: 'オフィス・事務',
    bg: 'bg-amber-50',
    text: 'text-amber-800',
    border: 'border-amber-200',
    icon: <Building className="w-3.5 h-3.5 text-amber-600" />,
  },
  meter: {
    label: '検針地区',
    bg: 'bg-sky-50',
    text: 'text-sky-800',
    border: 'border-sky-200',
    icon: <Compass className="w-3.5 h-3.5 text-sky-600" />,
  },
  field: {
    label: '現場・工区',
    bg: 'bg-blue-50',
    text: 'text-blue-800',
    border: 'border-blue-200',
    icon: <FolderKanban className="w-3.5 h-3.5 text-blue-600" />,
  },
  client: {
    label: '顧客先',
    bg: 'bg-emerald-50',
    text: 'text-emerald-800',
    border: 'border-emerald-200',
    icon: <Users className="w-3.5 h-3.5 text-emerald-600" />,
  },
  transit: {
    label: '移動',
    bg: 'bg-purple-50',
    text: 'text-purple-800',
    border: 'border-purple-200',
    icon: <Navigation className="w-3.5 h-3.5 text-purple-600" />,
  },
  remote: {
    label: 'リモート / 自宅',
    bg: 'bg-indigo-50',
    text: 'text-indigo-800',
    border: 'border-indigo-200',
    icon: <Laptop className="w-3.5 h-3.5 text-indigo-600" />,
  },
  other: {
    label: 'その他',
    bg: 'bg-slate-50',
    text: 'text-slate-800',
    border: 'border-slate-200',
    icon: <HelpCircle className="w-3.5 h-3.5 text-slate-500" />,
  },
};

export const LocationManager: React.FC<LocationManagerProps> = ({
  locations,
  logs,
  onAddLocation,
  onUpdateLocation,
  onDeleteLocation,
  onReorderLocations,
  onSetDefaultLocation,
  onResetDefaultLocations,
  onSelectLocationForTracker,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<string>('all');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingLoc, setEditingLoc] = useState<LocationItem | null>(null);

  // Form states for Add / Edit
  const [formName, setFormName] = useState('');
  const [formType, setFormType] = useState<LocationType>('field');
  const [formAddress, setFormAddress] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formIsDefault, setFormIsDefault] = useState(false);
  const [isFetchingGPS, setIsFetchingGPS] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [mapTargetLoc, setMapTargetLoc] = useState<LocationItem | null>(null);
  const { openConfirm, dialogProps } = useConfirmDialog();

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  // Calculate usage count per location from logs
  const usageCountMap = useMemo(() => {
    const map = new Map<string, number>();
    logs.forEach((log) => {
      if (log.location) {
        map.set(log.location, (map.get(log.location) || 0) + 1);
      }
    });
    return map;
  }, [logs]);

  // Filtered & searched locations
  const filteredLocations = useMemo(() => {
    return locations.filter((loc) => {
      const matchType = filterType === 'all' || loc.type === filterType;
      const query = searchQuery.trim().toLowerCase();
      const matchQuery =
        !query ||
        loc.name.toLowerCase().includes(query) ||
        (loc.notes && loc.notes.toLowerCase().includes(query)) ||
        (loc.address && loc.address.toLowerCase().includes(query));
      return matchType && matchQuery;
    });
  }, [locations, filterType, searchQuery]);

  // Open add modal
  const handleOpenAddModal = () => {
    setFormName('');
    setFormType('field');
    setFormAddress('');
    setFormNotes('');
    setFormIsDefault(locations.length === 0);
    setEditingLoc(null);
    setIsAddModalOpen(true);
  };

  // Open edit modal
  const handleOpenEditModal = (loc: LocationItem) => {
    setFormName(loc.name);
    setFormType(loc.type);
    setFormAddress(loc.address || '');
    setFormNotes(loc.notes || '');
    setFormIsDefault(!!loc.isDefault);
    setEditingLoc(loc);
    setIsAddModalOpen(true);
  };

  // Form submit
  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) return;

    if (editingLoc) {
      onUpdateLocation(editingLoc.id, {
        name: formName.trim(),
        type: formType,
        address: formAddress.trim() || undefined,
        notes: formNotes.trim() || undefined,
        isDefault: formIsDefault,
      });
      showToast(`「${formName.trim()}」を更新しました`);
    } else {
      onAddLocation({
        name: formName.trim(),
        type: formType,
        address: formAddress.trim() || undefined,
        notes: formNotes.trim() || undefined,
        isDefault: formIsDefault,
      });
      showToast(`「${formName.trim()}」を新規登録しました`);
    }

    setIsAddModalOpen(false);
    setEditingLoc(null);
  };

  // Move location up/down
  const handleMove = (index: number, direction: 'up' | 'down') => {
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= locations.length) return;

    const copy = [...locations];
    const temp = copy[index];
    copy[index] = copy[targetIdx];
    copy[targetIdx] = temp;
    onReorderLocations(copy);
  };

  // Drag and drop reorder - 絞り込み中・検索中でも動作するようIDベースで並び替え
  const handleDrop = (sourceId: string, targetId: string) => {
    if (!sourceId || !targetId || sourceId === targetId) return;
    const sourceIndex = locations.findIndex((l) => l.id === sourceId);
    const targetIndex = locations.findIndex((l) => l.id === targetId);
    if (sourceIndex < 0 || targetIndex < 0) return;

    const copy = [...locations];
    const [movedItem] = copy.splice(sourceIndex, 1);
    copy.splice(targetIndex, 0, movedItem);
    onReorderLocations(copy);
    showToast(`「${movedItem.name}」の表示順を変更しました`);
    setDraggedId(null);
    setDragOverId(null);
  };

  // Geolocation fetch for address / coordinates via unified gpsTracker
  const handleFetchCurrentGPS = async () => {
    setIsFetchingGPS(true);
    try {
      const res = await acquireCurrentCoords({
        preferHighAccuracy: true,
        allowCachedFallback: true,
        allowIpFallback: true,
      });
      if (!res.coords) {
        showToast(res.errorMessage || '位置情報を取得できませんでした');
        return;
      }
      const addr = await reverseGeocodeLocation(res.coords.latitude, res.coords.longitude);
      setFormAddress(
        addr && addr !== '不明'
          ? addr
          : `${res.coords.latitude.toFixed(5)}, ${res.coords.longitude.toFixed(5)}`
      );
    } finally {
      setIsFetchingGPS(false);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Toast */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white text-xs font-bold px-4 py-2.5 rounded-lg shadow-lg flex items-center gap-2 animate-in slide-in-from-bottom-2">
          <Check className="w-4 h-4 text-emerald-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Page Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center">
                <MapPin className="w-4 h-4" />
              </div>
              <h1 className="text-lg font-bold text-slate-900 tracking-tight">
                場所の一覧・個別編集
              </h1>
              <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-700 font-mono-numbers">
                全{locations.length}件登録
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              打刻時や現場作業、移動の記録で選択する場所リストを一元管理します。追加・編集・並び替え・デフォルト設定が可能です。
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleOpenAddModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-sm transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>新しい場所を追加</span>
            </button>

            <button
              type="button"
              onClick={() =>
                openConfirm(
                  {
                    title: '初期一覧への復元',
                    message: '登録されている場所一覧を初期設定に戻しますか？',
                    confirmLabel: '復元する',
                  },
                  () => {
                    onResetDefaultLocations();
                    showToast('場所一覧を初期設定に戻しました');
                  }
                )
              }
              className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors cursor-pointer"
              title="初期プリセット一覧に復元"
            >
              <RotateCcw className="w-3.5 h-3.5 text-slate-400" />
              <span>初期一覧に復元</span>
            </button>
          </div>
        </div>

        {/* Filter and Search Bar */}
        <div className="pt-4 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          {/* Category Type Filter Buttons */}
          <div className="flex items-center gap-1 overflow-x-auto pb-1 text-xs">
            <button
              type="button"
              onClick={() => setFilterType('all')}
              className={`px-3 py-1.5 rounded-lg font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                filterType === 'all'
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              すべて ({locations.length})
            </button>

            {(Object.keys(TYPE_CONFIG) as LocationType[]).map((typeKey) => {
              const conf = TYPE_CONFIG[typeKey];
              const count = locations.filter((l) => l.type === typeKey).length;
              if (count === 0 && filterType !== typeKey) return null;
              return (
                <button
                  key={typeKey}
                  type="button"
                  onClick={() => setFilterType(typeKey)}
                  className={`px-2.5 py-1.5 rounded-lg font-medium whitespace-nowrap transition-colors flex items-center gap-1.5 cursor-pointer border ${
                    filterType === typeKey
                      ? `${conf.bg} ${conf.text} ${conf.border} font-bold shadow-2xs`
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {conf.icon}
                  <span>{conf.label}</span>
                  <span className="text-[10px] opacity-75 font-mono">({count})</span>
                </button>
              );
            })}
          </div>

          {/* Search box */}
          <div className="relative min-w-[200px] max-w-xs">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="場所名やメモで絞り込み..."
              className="w-full text-xs pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-1 focus:ring-blue-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Locations List */}
      <div className="space-y-3">
        {/* Drag & Drop Hint Banner */}
        {filteredLocations.length > 0 && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs">
            <div className="flex items-center gap-2">
              <GripVertical className="w-4 h-4 text-blue-600 shrink-0" />
              <span className="font-bold text-slate-700">
                ドラッグ＆ドロップで表示順を自由に変更可能
              </span>
              <span className="text-slate-500 hidden md:inline">
                （カードを掴んで目的の位置へ移動するか、矢印ボタンで上下できます）
              </span>
            </div>
          </div>
        )}

        {filteredLocations.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-8 text-center space-y-2">
            <MapPin className="w-8 h-8 mx-auto text-slate-300" />
            <p className="text-sm font-semibold text-slate-700">
              該当する場所が見つかりません
            </p>
            <p className="text-xs text-slate-400">
              検索条件を変更するか、右上の「新しい場所を追加」から新規登録してください。
            </p>
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setFilterType('all');
                }}
                className="mt-2 text-xs font-semibold text-blue-600 hover:text-blue-800 underline cursor-pointer"
              >
                絞り込みを解除する
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {filteredLocations.map((loc) => {
              const fullIndex = locations.findIndex((l) => l.id === loc.id);
              const conf = TYPE_CONFIG[loc.type] || TYPE_CONFIG.other;
              const usageCount = usageCountMap.get(loc.name) || 0;
              const isDragging = draggedId === loc.id;
              const isDragOver = dragOverId === loc.id && draggedId !== loc.id;

              return (
                <div
                  key={loc.id}
                  draggable={true}
                  onDragStart={(e) => {
                    e.dataTransfer.setData('text/plain', loc.id);
                    e.dataTransfer.effectAllowed = 'move';
                    setDraggedId(loc.id);
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dragOverId !== loc.id) {
                      setDragOverId(loc.id);
                    }
                  }}
                  onDragLeave={() => {
                    if (dragOverId === loc.id) {
                      setDragOverId(null);
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const sourceId = e.dataTransfer.getData('text/plain');
                    handleDrop(sourceId, loc.id);
                  }}
                  onDragEnd={() => {
                    setDraggedId(null);
                    setDragOverId(null);
                  }}
                  className={`bg-white rounded-xl border p-2.5 sm:p-3 shadow-2xs transition-all flex flex-col justify-between cursor-grab active:cursor-grabbing ${
                    isDragging
                      ? 'opacity-30 scale-[0.98] border-dashed border-blue-500 ring-2 ring-blue-300'
                      : isDragOver
                      ? 'ring-2 ring-blue-500 border-blue-500 bg-blue-50/60 scale-[1.01] shadow-md'
                      : loc.isDefault
                      ? 'border-blue-400 ring-2 ring-blue-100 hover:shadow-xs'
                      : 'border-slate-200 hover:border-slate-300 hover:shadow-xs'
                  }`}
                >
                  <div className="space-y-1.5">
                    {/* Top Row: Type badge + Default badge + Reorder */}
                    <div className="flex items-center justify-between gap-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold border ${conf.bg} ${conf.text} ${conf.border}`}
                        >
                          {conf.icon}
                          <span>{conf.label}</span>
                        </span>

                        {loc.isDefault && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-500 text-white shadow-2xs">
                            <Star className="w-2.5 h-2.5 fill-white" />
                            <span>既定値</span>
                          </span>
                        )}
                      </div>

                      {/* Drag Handle + Move Up/Down Buttons */}
                      <div className="flex items-center gap-0.5">
                        <div
                          className="cursor-grab active:cursor-grabbing p-0.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors"
                          title="ドラッグして表示順を変更"
                        >
                          <GripVertical className="w-3.5 h-3.5" />
                        </div>
                        <div className="flex items-center gap-0.5 border-l border-slate-200 pl-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleMove(fullIndex, 'up');
                            }}
                            disabled={fullIndex === 0}
                            title="上へ移動"
                            className="p-0.5 text-slate-400 hover:text-slate-700 disabled:opacity-20 hover:bg-slate-100 rounded cursor-pointer"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleMove(fullIndex, 'down');
                            }}
                            disabled={fullIndex === locations.length - 1}
                            title="下へ移動"
                            className="p-0.5 text-slate-400 hover:text-slate-700 disabled:opacity-20 hover:bg-slate-100 rounded cursor-pointer"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Location Name */}
                    <div>
                      <h3 className="text-xs sm:text-sm font-bold text-slate-900 break-words">
                        {loc.name}
                      </h3>
                      {loc.address && (
                        <p className="text-[10px] text-slate-500 font-mono mt-0.5 flex items-center gap-1 truncate">
                          <MapPin className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                          <span className="truncate">{loc.address}</span>
                        </p>
                      )}
                      {loc.notes && (
                        <p className="text-[11px] text-slate-600 mt-0.5 line-clamp-1">
                          {loc.notes}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Bottom Stats & Actions */}
                  <div className="pt-2 mt-2 border-t border-slate-100 space-y-1.5">
                    <div className="flex items-center justify-between text-[10px] text-slate-500">
                      <span className="font-mono-numbers">
                        実績ログ: <strong className="text-slate-800">{usageCount}件</strong>
                      </span>

                      {!loc.isDefault && (
                        <button
                          type="button"
                          onClick={() => {
                            onSetDefaultLocation(loc.id);
                            showToast(`「${loc.name}」を既定の場所に設定しました`);
                          }}
                          className="text-[10px] font-semibold text-blue-600 hover:text-blue-800 hover:underline cursor-pointer"
                        >
                          既定に設定
                        </button>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-1.5 pt-0.5">
                      {/* One-tap select for tracker - ユーザー要件: 表示を大きくし表記を「選択する」に変更 */}
                      {onSelectLocationForTracker && (
                        <button
                          type="button"
                          onClick={() => onSelectLocationForTracker(loc.name)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 active:bg-blue-800 rounded-lg shadow-2xs transition-colors cursor-pointer"
                          title="この場所を選択して打刻を開始"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>選択する</span>
                        </button>
                      )}

                      <div className="flex items-center gap-1 ml-auto">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setMapTargetLoc(loc);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-md transition-colors cursor-pointer"
                          title="マップで確認"
                        >
                          <MapPin className="w-3 h-3" />
                          <span>マップ</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleOpenEditModal(loc)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer"
                        >
                          <Edit2 className="w-3 h-3 text-slate-500" />
                          <span>編集</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            openConfirm(
                              {
                                title: '場所の削除',
                                message: `場所「${loc.name}」を削除しますか？\n（過去のログ履歴からは場所名は消去されません）`,
                                confirmLabel: '削除する',
                              },
                              () => {
                                onDeleteLocation(loc.id);
                                showToast(`「${loc.name}」を削除しました`);
                              }
                            )
                          }
                          disabled={locations.length <= 1}
                          title={locations.length <= 1 ? '最後の1件は削除できません' : '削除'}
                          className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-md transition-colors disabled:opacity-20 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add / Edit Location Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-xl space-y-4 border border-slate-200 animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                  <MapPin className="w-4 h-4" />
                </div>
                <h3 className="text-base font-bold text-slate-900">
                  {editingLoc ? '場所の編集' : '新しい場所の追加'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsAddModalOpen(false);
                  setEditingLoc(null);
                }}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-md"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveForm} className="space-y-4 text-xs">
              {/* Location Name */}
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  場所の名称 <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="例: 中央区第3検針地区、第3工区現場、顧客先（C社様）"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-bold text-slate-900 focus:outline-none focus:bg-white focus:ring-1 focus:ring-blue-500"
                  autoFocus
                />
              </div>

              {/* Location Type */}
              <div>
                <label className="block font-bold text-slate-700 mb-1.5">
                  場所の種類・分類
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {(Object.keys(TYPE_CONFIG) as LocationType[]).map((typeKey) => {
                    const conf = TYPE_CONFIG[typeKey];
                    const isSelected = formType === typeKey;
                    return (
                      <button
                        key={typeKey}
                        type="button"
                        onClick={() => setFormType(typeKey)}
                        className={`p-2 rounded-lg border text-left flex items-center gap-1.5 transition-colors cursor-pointer ${
                          isSelected
                            ? `${conf.bg} ${conf.text} ${conf.border} font-bold ring-1 ring-blue-500`
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {conf.icon}
                        <span className="truncate">{conf.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Address / GPS */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-bold text-slate-700">
                    住所 または GPS座標 (任意)
                  </label>
                  <button
                    type="button"
                    onClick={handleFetchCurrentGPS}
                    disabled={isFetchingGPS}
                    className="text-[11px] text-blue-600 hover:text-blue-800 font-semibold inline-flex items-center gap-1"
                  >
                    <Navigation className={`w-3 h-3 ${isFetchingGPS ? 'animate-spin' : ''}`} />
                    <span>{isFetchingGPS ? '測位中...' : '現在地GPSを入力'}</span>
                  </button>
                </div>
                <input
                  type="text"
                  value={formAddress}
                  onChange={(e) => setFormAddress(e.target.value)}
                  placeholder="例: 東京都中央区日本橋1-1、またはGPS座標"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:bg-white focus:ring-1 focus:ring-blue-500"
                />
              </div>

              {/* Notes / Description */}
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  備考・作業メモ (任意)
                </label>
                <textarea
                  rows={2}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="例: メイン施工対象工区、受電盤点検ルート、担当者名など"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:bg-white focus:ring-1 focus:ring-blue-500 resize-none"
                />
              </div>

              {/* Is Default Checkbox */}
              <label className="flex items-center gap-2 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={formIsDefault}
                  onChange={(e) => setFormIsDefault(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span className="text-xs font-semibold text-slate-800">
                  この場所を「既定の開始場所（デフォルト）」として設定する
                </span>
              </label>

              {/* Actions */}
              <div className="pt-3 flex items-center justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setIsAddModalOpen(false);
                    setEditingLoc(null);
                  }}
                  className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
                >
                  キャンセル
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-sm transition-colors cursor-pointer"
                >
                  {editingLoc ? '変更を保存' : '場所を登録'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <LocationMapModal
        isOpen={Boolean(mapTargetLoc)}
        onClose={() => setMapTargetLoc(null)}
        locationName={mapTargetLoc?.address || mapTargetLoc?.name}
        title={mapTargetLoc ? `場所の確認: ${mapTargetLoc.name}` : '位置・マップ確認'}
        onEditLocation={
          mapTargetLoc
            ? () => {
                const target = mapTargetLoc;
                setMapTargetLoc(null);
                handleOpenEditModal(target);
              }
            : undefined
        }
        onUpdateCoords={
          mapTargetLoc
            ? (resolvedAddr, coords) => {
                const coordLabel =
                  resolvedAddr && resolvedAddr !== '不明'
                    ? resolvedAddr
                    : `GPS (${coords.latitude.toFixed(4)}, ${coords.longitude.toFixed(4)})`;
                onUpdateLocation(mapTargetLoc.id, { address: coordLabel });
                showToast(`「${mapTargetLoc.name}」の位置情報を更新しました`);
              }
            : undefined
        }
      />

      <ConfirmDialog {...dialogProps} />
    </div>
  );
};
