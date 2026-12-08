import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage:
        error?.message || 'Terjadi kesalahan tak terduga pada antarmuka aplikasi.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[Fieldnotes ErrorBoundary]', error, info.componentStack);
  }

  handleReload = (): void => {
    window.location.reload();
  };

  handleResetError = (): void => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="min-h-screen bg-[#F4F1EA] text-[#221F1B] flex items-center justify-center p-6"
        >
          <div className="max-w-md w-full bg-[#FAF8F3] border border-[#221F1B] rounded-lg p-6 shadow-md space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-[#F9E3E3] text-[#B83A3A] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-base font-ethno-serif font-semibold text-[#221F1B]">
                  Terjadi Kesalahan Tampilan
                </h1>
                <p className="text-xs text-[#6E665B] mt-1 leading-relaxed">
                  Catatan yang sudah tersimpan di penyimpanan lokal browser (IndexedDB) tetap aman.
                  Muat ulang halaman untuk memulihkan ruang kerja.
                </p>
              </div>
            </div>

            <div className="p-2.5 rounded bg-[#F4F1EA] border border-[#DCD5C7] text-[11px] font-ethno-mono text-[#3D3831] break-words">
              {this.state.errorMessage}
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={this.handleResetError}
                className="px-3 py-2 rounded border border-[#DCD5C7] text-xs font-medium text-[#3D3831] hover:bg-[#EAE5D9] cursor-pointer"
              >
                Coba Lanjutkan
              </button>
              <button
                type="button"
                onClick={this.handleReload}
                className="px-4 py-2 rounded bg-[#221F1B] text-[#FAF8F3] hover:bg-[#3D3831] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Muat Ulang Halaman
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
