import React, { useEffect } from 'react';
import { X, Globe, Sun, Moon, Check } from 'lucide-react';
import { UI_DICT, type UiLocale } from '../i18n/uiDictionary';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  locale: UiLocale;
  onChangeLocale: (next: UiLocale) => void;
  isDark: boolean;
  onChangeDark: (dark: boolean) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  onClose,
  locale,
  onChangeLocale,
  isDark,
  onChangeDark,
}) => {
  const t = UI_DICT[locale].settings;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D1B2A]/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md overflow-hidden rounded-2xl border border-[#D4A373]/40 bg-gradient-to-b from-[#162336] to-[#0D1B2A] text-[#F4F1EA] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#D4A373]/20 px-6 py-5">
          <div>
            <p className="text-[11px] font-medium tracking-wide text-[#D4A373]">{t.eyebrow}</p>
            <h2
              id="settings-modal-title"
              className="font-display mt-0.5 text-2xl font-semibold text-[#F4F1EA]"
            >
              {t.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.closeAria}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[#F4F1EA]/70 transition hover:bg-white/10 hover:text-[#F4F1EA]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-6 px-6 py-5">
          {/* Display Language */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#E8D5BD]">
              <Globe className="h-3.5 w-3.5 text-[#D4A373]" />
              <span>{t.languageLabel}</span>
            </div>
            <p className="text-xs leading-relaxed text-[#F4F1EA]/60">{t.languageHint}</p>

            <div className="grid grid-cols-2 gap-3 pt-1" role="radiogroup" aria-label={t.languageLabel}>
              {(
                [
                  { id: 'zh' as const, label: t.zhLabel, sub: t.zhSub },
                  { id: 'en' as const, label: t.enLabel, sub: t.enSub },
                ] as const
              ).map((opt) => {
                const active = locale === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => onChangeLocale(opt.id)}
                    className={`flex min-h-[60px] items-center justify-between rounded-xl border px-4 py-3 text-left transition active:scale-[0.98] ${
                      active
                        ? 'border-[#D4A373] bg-[#D4A373] text-[#0D1B2A] shadow-md'
                        : 'border-[#F4F1EA]/15 bg-[#F4F1EA]/[0.04] text-[#F4F1EA] hover:border-[#D4A373]/60 hover:bg-[#F4F1EA]/[0.08]'
                    }`}
                  >
                    <div>
                      <p className="text-sm font-semibold leading-tight">{opt.label}</p>
                      <p
                        className={`mt-0.5 text-[11px] ${
                          active ? 'text-[#0D1B2A]/75' : 'text-[#F4F1EA]/55'
                        }`}
                      >
                        {opt.sub}
                      </p>
                    </div>
                    {active && <Check className="h-4 w-4 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Appearance Theme */}
          <div className="space-y-2.5 border-t border-[#F4F1EA]/10 pt-5">
            <span className="block text-xs font-semibold text-[#E8D5BD]">{t.themeLabel}</span>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => onChangeDark(false)}
                className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-3 text-xs font-medium transition ${
                  !isDark
                    ? 'border-[#D4A373] bg-[#F4F1EA]/15 text-[#F4F1EA]'
                    : 'border-[#F4F1EA]/12 bg-transparent text-[#F4F1EA]/65 hover:border-[#D4A373]/50 hover:text-[#F4F1EA]'
                }`}
              >
                <Sun className="h-3.5 w-3.5 text-[#D4A373]" />
                {t.light}
              </button>
              <button
                type="button"
                onClick={() => onChangeDark(true)}
                className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-3 text-xs font-medium transition ${
                  isDark
                    ? 'border-[#D4A373] bg-[#F4F1EA]/15 text-[#F4F1EA]'
                    : 'border-[#F4F1EA]/12 bg-transparent text-[#F4F1EA]/65 hover:border-[#D4A373]/50 hover:text-[#F4F1EA]'
                }`}
              >
                <Moon className="h-3.5 w-3.5 text-[#D4A373]" />
                {t.dark}
              </button>
            </div>
          </div>

          {/* Original user content note */}
          <p className="rounded-xl border border-[#D4A373]/20 bg-[#F4F1EA]/[0.04] px-3.5 py-2.5 text-[11px] leading-relaxed text-[#E8D5BD]/80">
            {t.originalVoiceNote}
          </p>
        </div>

        {/* Footer */}
        <div className="border-t border-[#F4F1EA]/10 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] w-full rounded-xl bg-[#D4A373] text-xs font-semibold text-[#0D1B2A] transition hover:bg-[#dfb285] active:scale-[0.99]"
          >
            {t.done}
          </button>
        </div>
      </div>
    </div>
  );
};
