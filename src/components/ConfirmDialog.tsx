import React, { useState, useCallback } from 'react';
import { AlertTriangle, Info, X } from 'lucide-react';

export interface ConfirmDialogOptions {
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary';
  hideCancel?: boolean;
}

interface ConfirmDialogProps extends ConfirmDialogOptions {
  isOpen: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  isOpen,
  title = '確認',
  message,
  confirmLabel = '実行する',
  cancelLabel = 'キャンセル',
  tone = 'danger',
  hideCancel = false,
  onConfirm,
  onCancel,
}) => {
  if (!isOpen) return null;

  const isDanger = tone === 'danger';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={onCancel}
    >
      <div
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm overflow-hidden animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2">
            <div
              className={`w-7 h-7 rounded-lg flex items-center justify-center ${
                isDanger ? 'bg-rose-100 text-rose-600' : 'bg-blue-100 text-blue-600'
              }`}
            >
              {isDanger ? <AlertTriangle className="w-4 h-4" /> : <Info className="w-4 h-4" />}
            </div>
            <h3 className="text-sm font-bold text-slate-900">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
            aria-label="閉じる"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-4 text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
          {message}
        </div>

        <div className="px-5 py-3 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2">
          {!hideCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="px-3.5 py-2 text-xs font-bold text-slate-600 hover:bg-slate-200/70 rounded-xl transition-colors cursor-pointer"
            >
              {cancelLabel}
            </button>
          )}
          <button
            type="button"
            onClick={onConfirm}
            className={`px-4 py-2 text-xs font-bold text-white rounded-xl shadow-xs transition-all cursor-pointer active:scale-95 ${
              isDanger ? 'bg-rose-600 hover:bg-rose-700' : 'bg-blue-600 hover:bg-blue-700'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

interface ActiveDialogState extends ConfirmDialogOptions {
  onAccept: () => void;
}

export function useConfirmDialog() {
  const [dialogState, setDialogState] = useState<ActiveDialogState | null>(null);

  const openConfirm = useCallback((options: ConfirmDialogOptions, onAccept: () => void) => {
    setDialogState({ ...options, onAccept });
  }, []);

  const openAlert = useCallback((message: string, title = 'お知らせ') => {
    setDialogState({
      title,
      message,
      confirmLabel: 'OK',
      tone: 'primary',
      hideCancel: true,
      onAccept: () => {},
    });
  }, []);

  const closeDialog = useCallback(() => {
    setDialogState(null);
  }, []);

  const dialogProps: ConfirmDialogProps = {
    isOpen: dialogState !== null,
    title: dialogState?.title,
    message: dialogState?.message || '',
    confirmLabel: dialogState?.confirmLabel,
    cancelLabel: dialogState?.cancelLabel,
    tone: dialogState?.tone,
    hideCancel: dialogState?.hideCancel,
    onConfirm: () => {
      const fn = dialogState?.onAccept;
      setDialogState(null);
      fn?.();
    },
    onCancel: closeDialog,
  };

  return { openConfirm, openAlert, dialogProps };
}
