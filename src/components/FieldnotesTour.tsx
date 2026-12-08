import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  TourProvider,
  useTour,
  type ProviderProps,
  type StepType,
} from '@reactour/tour';
import { HelpCircle } from 'lucide-react';

export const TOUR_STORAGE_KEY = 'fieldnotes_tour_completed_v1';

export interface TourNavigationActions {
  openSidebarOnMobile: () => void;
  closeSidebarOnMobile: () => void;
  ensureActiveFolder: () => void;
  switchToNotesEditor: () => void;
  switchToGraph: () => void;
  switchToAi: () => void;
}

type PreferredPosition = 'top' | 'bottom' | 'left' | 'right' | 'center';

function clampedPosition(preferred: PreferredPosition): StepType['position'] {
  return (props) => {
    const {
      width,
      height,
      windowWidth,
      windowHeight,
      top,
      left,
      right,
      bottom,
    } = props;
    const margin = 16;
    const gap = 12;

    const clampX = (x: number) =>
      Math.max(
        margin,
        Math.min(x, Math.max(margin, windowWidth - width - margin))
      );
    const clampY = (y: number) =>
      Math.max(
        margin,
        Math.min(y, Math.max(margin, windowHeight - height - margin))
      );

    if (
      preferred === 'center' ||
      (windowWidth < 640 && (preferred === 'left' || preferred === 'right'))
    ) {
      return [
        clampX((windowWidth - width) / 2),
        clampY((windowHeight - height) / 2),
      ];
    }

    if (preferred === 'right' && right + gap + width <= windowWidth - margin) {
      return [clampX(right + gap), clampY(top)];
    }

    if (preferred === 'left' && left - gap - width >= margin) {
      return [clampX(left - gap - width), clampY(top)];
    }

    if (preferred === 'top') {
      if (top - gap - height >= margin) {
        return [clampX(left), clampY(top - gap - height)];
      }
      if (bottom + gap + height <= windowHeight - margin) {
        return [clampX(left), clampY(bottom + gap)];
      }
    }

    if (preferred === 'bottom') {
      if (bottom + gap + height <= windowHeight - margin) {
        return [clampX(left), clampY(bottom + gap)];
      }
      if (top - gap - height >= margin) {
        return [clampX(left), clampY(top - gap - height)];
      }
    }

    return [
      clampX((windowWidth - width) / 2),
      clampY((windowHeight - height) / 2),
    ];
  };
}

export function buildFieldnotesTourSteps(
  actions: TourNavigationActions,
  isMobile = false
): StepType[] {
  return [
    {
      selector: '[data-tour="header-brand"]',
      position: clampedPosition('bottom'),
      action: () => {
        actions.closeSidebarOnMobile();
      },
      content: (
        <div className="space-y-1.5 text-xs leading-relaxed text-[#221F1B]">
          <div className="font-ethno-serif font-semibold text-sm">
            Selamat Datang di Fieldnotes
          </div>
          <p className="text-[#3D3831]">
            Prototipe ruang kerja catatan lapangan etnografi yang menyimpan data{' '}
            <span className="font-semibold">secara lokal di browser</span>{' '}
            (IndexedDB). Setelah halaman termuat, pencatatan tetap berjalan tanpa koneksi (bukan PWA / belum sinkronisasi cloud).
          </p>
        </div>
      ),
    },
    {
      selector: '[data-tour="vault-switcher"]',
      position: clampedPosition(isMobile ? 'bottom' : 'right'),
      action: () => {
        actions.openSidebarOnMobile();
      },
      content: (
        <div className="space-y-1.5 text-xs leading-relaxed text-[#221F1B]">
          <div className="font-ethno-serif font-semibold text-sm">
            Pemisah Vault Pribadi & Tim
          </div>
          <p className="text-[#3D3831]">
            Gunakan switcher ini untuk berpindah antara{' '}
            <span className="font-semibold">Vault Pribadi</span> (catatan
            mandiri/arsip) dan <span className="font-semibold">Vault Tim</span>{' '}
            (kolaborasi lewat kode lobby).
          </p>
        </div>
      ),
    },
    {
      selector: '[data-tour="sidebar-tree"]',
      position: clampedPosition(isMobile ? 'center' : 'right'),
      action: () => {
        actions.openSidebarOnMobile();
      },
      content: (
        <div className="space-y-1.5 text-xs leading-relaxed text-[#221F1B]">
          <div className="font-ethno-serif font-semibold text-sm">
            Koleksi Folder & Catatan
          </div>
          <p className="text-[#3D3831]">
            Buka folder untuk melihat daftar catatan di dalamnya, atau pilih
            langsung catatan untuk mulai menulis.
          </p>
        </div>
      ),
    },
    {
      selector: '[data-tour="sidebar-tags"]',
      position: clampedPosition('top'),
      action: () => {
        actions.openSidebarOnMobile();
      },
      content: (
        <div className="space-y-1.5 text-xs leading-relaxed text-[#221F1B]">
          <div className="font-ethno-serif font-semibold text-sm">
            Filter Tag Vault
          </div>
          <p className="text-[#3D3831]">
            Klik salah satu tag di bawah sidebar untuk menyaring seluruh catatan
            pada vault aktif berdasarkan tema atau topik lapangan.
          </p>
        </div>
      ),
    },
    {
      selector: '[data-tour="folder-tabs"]',
      position: clampedPosition('bottom'),
      action: () => {
        actions.closeSidebarOnMobile();
        actions.ensureActiveFolder();
      },
      content: (
        <div className="space-y-1.5 text-xs leading-relaxed text-[#221F1B]">
          <div className="font-ethno-serif font-semibold text-sm">
            Modul di Dalam Folder
          </div>
          <p className="text-[#3D3831]">
            Setiap folder memiliki tab <span className="font-semibold">Catatan</span>,{' '}
            <span className="font-semibold">Graph View</span>,{' '}
            <span className="font-semibold">AI & Pustaka</span>, serta{' '}
            <span className="font-semibold">Ringkasan Tim</span> (khusus lobby tim).
          </p>
        </div>
      ),
    },
    {
      selector: '[data-tour="cell-toolbar"]',
      position: clampedPosition('bottom'),
      action: () => {
        actions.closeSidebarOnMobile();
        actions.switchToNotesEditor();
      },
      content: (
        <div className="space-y-1.5 text-xs leading-relaxed text-[#221F1B]">
          <div className="font-ethno-serif font-semibold text-sm">
            Editor Modular (+ Teks, + Wwc, + Ruang)
          </div>
          <p className="text-[#3D3831]">
            Susun catatan secara modular: <span className="font-semibold">+ Teks</span>{' '}
            untuk narasi observasi (atau impor .docx/.md/.txt),{' '}
            <span className="font-semibold">+ Wwc</span> untuk rekam/putar voice
            note wawancara di atas kanvas tulis, dan{' '}
            <span className="font-semibold">+ Ruang</span> untuk foto/sketsa lokasi.
          </p>
        </div>
      ),
    },
    {
      selector: '[data-tour="note-footer"]',
      position: clampedPosition('top'),
      action: () => {
        actions.closeSidebarOnMobile();
        actions.switchToNotesEditor();
      },
      content: (
        <div className="space-y-1.5 text-xs leading-relaxed text-[#221F1B]">
          <div className="font-ethno-serif font-semibold text-sm">
            Footer Catatan & Backlinks
          </div>
          <p className="text-[#3D3831]">
            Tambahkan <span className="font-semibold">Catatan Kaki / Sumber Teori</span>,
            kelola <span className="font-semibold">#tag</span>, dan lompat ke catatan
            terkait dari bagian bawah editor.
          </p>
        </div>
      ),
    },
    {
      selector: '[data-tour="graph-canvas"]',
      position: clampedPosition(isMobile ? 'bottom' : 'top'),
      mutationObservables: ['[data-tour="graph-canvas"]'],
      action: () => {
        actions.closeSidebarOnMobile();
        actions.switchToGraph();
      },
      content: (
        <div className="space-y-1.5 text-xs leading-relaxed text-[#221F1B]">
          <div className="font-ethno-serif font-semibold text-sm">
            Graph View
          </div>
          <p className="text-[#3D3831]">
            Visualisasikan relasi antar catatan, informan, dan tag. Anda dapat
            menyeret node, menautkan catatan manual, atau mencari koneksi otomatis.
          </p>
        </div>
      ),
    },
    {
      selector: '[data-tour="ai-panel"]',
      position: clampedPosition(isMobile ? 'bottom' : 'top'),
      mutationObservables: ['[data-tour="ai-panel"]'],
      action: () => {
        actions.closeSidebarOnMobile();
        actions.switchToAi();
      },
      content: (
        <div className="space-y-1.5 text-xs leading-relaxed text-[#221F1B]">
          <div className="font-ethno-serif font-semibold text-sm">
            AI & Pustaka
          </div>
          <p className="text-[#3D3831]">
            Buat <span className="font-semibold">Draf Abstrak Folder</span> dari
            kumpulan catatan (dengan persetujuan eksplisit untuk AI eksternal), lalu cari referensi ilmiah via OpenAlex API
            lengkap dengan ekspor <span className="font-ethno-mono">.bib</span>.
          </p>
        </div>
      ),
    },
    {
      selector: '[data-tour="settings-btn"]',
      position: clampedPosition('bottom'),
      action: () => {
        actions.closeSidebarOnMobile();
      },
      content: (
        <div className="space-y-1.5 text-xs leading-relaxed text-[#221F1B]">
          <div className="font-ethno-serif font-semibold text-sm">
            Pengaturan & Kunci AI (Opsional)
          </div>
          <p className="text-[#3D3831]">
            Klik di sini untuk memasukkan Gemini API Key pribadi (tersimpan lokal di
            browser) atau mengelola akun demo. Anda dapat membuka ulang panduan ini
            kapan saja lewat tombol <span className="font-semibold">Panduan</span>.
          </p>
        </div>
      ),
    },
  ];
}

export const tourStyles: ProviderProps['styles'] = {
  popover: (base) => ({
    ...base,
    transition: 'none',
    backgroundColor: '#FAF8F3',
    color: '#221F1B',
    border: '1px solid #221F1B',
    borderRadius: '10px',
    padding: '18px 20px',
    boxShadow: '0 18px 40px -12px rgba(34, 31, 27, 0.28)',
    maxWidth: 'min(360px, calc(100vw - 32px))',
  }),
  maskArea: (base) => ({
    ...base,
    rx: 8,
  }),
  maskWrapper: (base) => ({
    ...base,
    color: 'rgba(34, 31, 27, 0.55)',
  }),
  badge: (base) => ({
    ...base,
    backgroundColor: '#C85A32',
    color: '#FAF8F3',
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
    fontSize: '11px',
    fontWeight: 600,
  }),
  dot: (base, state) => ({
    ...base,
    backgroundColor: state?.current ? '#C85A32' : '#DCD5C7',
    border: 'none',
  }),
  close: (base) => ({
    ...base,
    color: '#6E665B',
    top: '12px',
    right: '12px',
  }),
};

const TourStepsSync: React.FC<{ steps: StepType[] }> = ({ steps }) => {
  const { setSteps } = useTour();
  useEffect(() => {
    setSteps?.(steps);
  }, [steps, setSteps]);
  return null;
};

export const FieldnotesTourProvider: React.FC<{
  steps: StepType[];
  onFinishTour: () => void;
  children: React.ReactNode;
}> = ({ steps, onFinishTour, children }) => {
  const [currentStep, setCurrentStepState] = useState(0);
  const currentStepRef = useRef(0);
  const pendingRafRef = useRef<number | null>(null);

  useEffect(() => {
    currentStepRef.current = currentStep;
  }, [currentStep]);

  useEffect(() => {
    return () => {
      if (pendingRafRef.current !== null) {
        window.cancelAnimationFrame(pendingRafRef.current);
      }
    };
  }, []);

  // Run the target step's navigation action before committing currentStep so
  // conditionally mounted tab panels or the mobile drawer are in the DOM and
  // have non-zero bounding rects when @reactour/tour queries and measures them.
  const handleSetCurrentStep = useCallback<
    React.Dispatch<React.SetStateAction<number>>
  >(
    (nextOrUpdater) => {
      const rawNext =
        typeof nextOrUpdater === 'function'
          ? nextOrUpdater(currentStepRef.current)
          : nextOrUpdater;
      const clamped = Math.max(0, Math.min(rawNext, steps.length - 1));

      if (pendingRafRef.current !== null) {
        window.cancelAnimationFrame(pendingRafRef.current);
        pendingRafRef.current = null;
      }

      const targetStep = steps[clamped];
      targetStep?.action?.(null);

      const selector =
        typeof targetStep?.selector === 'string' ? targetStep.selector : null;
      let attempts = 0;

      const waitUntilMounted = () => {
        attempts += 1;
        if (!selector || attempts >= 15) {
          pendingRafRef.current = null;
          currentStepRef.current = clamped;
          setCurrentStepState(clamped);
          return;
        }
        const el = document.querySelector(selector);
        const rect = el?.getBoundingClientRect();
        if (el && rect && rect.width > 0 && rect.height > 0) {
          const inViewport =
            rect.top >= 16 && rect.bottom <= window.innerHeight - 16;
          if (!inViewport) {
            el.scrollIntoView({
              block: 'center',
              behavior: 'instant' as ScrollBehavior,
            });
            pendingRafRef.current = window.requestAnimationFrame(() => {
              pendingRafRef.current = null;
              currentStepRef.current = clamped;
              setCurrentStepState(clamped);
            });
            return;
          }
          pendingRafRef.current = null;
          currentStepRef.current = clamped;
          setCurrentStepState(clamped);
        } else {
          pendingRafRef.current = window.requestAnimationFrame(waitUntilMounted);
        }
      };

      pendingRafRef.current = window.requestAnimationFrame(waitUntilMounted);
    },
    [steps]
  );

  return (
    <TourProvider
      steps={steps}
      currentStep={currentStep}
      setCurrentStep={handleSetCurrentStep}
      styles={tourStyles}
      padding={{ mask: 6, popover: [10, 10] }}
      disableInteraction={false}
      beforeClose={() => {
        localStorage.setItem(TOUR_STORAGE_KEY, 'true');
        onFinishTour();
      }}
      prevButton={({ currentStep: stepIdx, setCurrentStep }) => (
        <button
          type="button"
          disabled={stepIdx === 0}
          onClick={() => setCurrentStep((s) => Math.max(0, s - 1))}
          className="px-2.5 py-1 rounded border border-[#DCD5C7] bg-[#F4F1EA] text-[#221F1B] text-[11px] font-medium disabled:opacity-40 hover:bg-[#EAE5D9] cursor-pointer transition"
        >
          ← Sebelumnya
        </button>
      )}
      nextButton={({ currentStep: stepIdx, stepsLength, setCurrentStep, setIsOpen }) => {
        const isLast = stepIdx >= stepsLength - 1;
        return (
          <button
            type="button"
            onClick={() => {
              if (isLast) {
                localStorage.setItem(TOUR_STORAGE_KEY, 'true');
                setIsOpen(false);
                onFinishTour();
              } else {
                setCurrentStep((s) => s + 1);
              }
            }}
            className="px-3 py-1 rounded bg-[#221F1B] text-[#FAF8F3] hover:bg-[#3D3831] text-[11px] font-semibold cursor-pointer transition"
          >
            {isLast ? 'Selesai' : 'Lanjut →'}
          </button>
        );
      }}
    >
      <TourStepsSync steps={steps} />
      {children}
    </TourProvider>
  );
};

export const TourLauncherAndAutoStart: React.FC<{
  enabled: boolean;
}> = ({ enabled }) => {
  const { setIsOpen, setCurrentStep } = useTour();

  useEffect(() => {
    if (!enabled) return;
    const completed = localStorage.getItem(TOUR_STORAGE_KEY) === 'true';
    if (completed) return;

    const timer = window.setTimeout(() => {
      setCurrentStep(0);
      setIsOpen(true);
    }, 500);
    return () => window.clearTimeout(timer);
  }, [enabled, setCurrentStep, setIsOpen]);

  return (
    <button
      type="button"
      onClick={() => {
        setCurrentStep(0);
        setIsOpen(true);
      }}
      className="flex items-center gap-1.5 bg-[#F4F1EA] hover:bg-[#EAE5D9] border border-[#DCD5C7] rounded-md px-2.5 py-1.5 text-xs text-[#221F1B] transition cursor-pointer"
      title="Panduan Penggunaan"
    >
      <HelpCircle className="w-3.5 h-3.5 text-[#C85A32]" />
      <span className="hidden sm:inline font-medium">Panduan</span>
    </button>
  );
};
