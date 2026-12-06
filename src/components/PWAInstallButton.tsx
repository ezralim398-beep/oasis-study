import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWA';

import { UI_DICT, type UiLocale } from '../i18n/uiDictionary';

interface PWAInstallButtonProps {
  locale: UiLocale;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ locale }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const t = UI_DICT[locale].pwa;

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg bg-[#D4A373] px-3 py-1.5 text-xs font-semibold text-[#0D1B2A] transition hover:bg-[#dfb285] whitespace-nowrap"
      >
        <Download className="h-3.5 w-3.5" />
        {t.install}
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          className="flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg border border-[#1B263B]/15 px-3 py-1.5 text-xs font-medium text-[#1B263B] transition hover:border-[#D4A373] dark:border-[#F4F1EA]/20 dark:text-[#F4F1EA] whitespace-nowrap"
        >
          <Download className="h-3.5 w-3.5" />
          {t.addToHome}
        </button>

        {showGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D1B2A]/65 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
          >
            <div className="w-full max-w-sm rounded-2xl border border-[#1B263B]/15 bg-[#F4F1EA] p-6 text-[#1B263B] shadow-2xl dark:border-[#F4F1EA]/15 dark:bg-[#1B263B] dark:text-[#F4F1EA]">
              <h3 className="font-display text-2xl font-semibold">{t.iosTitle}</h3>
              <ol className="mt-3 space-y-2 text-sm leading-relaxed text-[#1B263B]/80 dark:text-[#F4F1EA]/80">
                <li>{t.iosStep1}</li>
                <li>{t.iosStep2}</li>
                <li>{t.iosStep3}</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="mt-5 min-h-[42px] w-full rounded-xl bg-[#1B263B] text-xs font-semibold text-[#F4F1EA] dark:bg-[#D4A373] dark:text-[#0D1B2A]"
              >
                {t.gotIt}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
