import React from 'react';
import { RefreshCw, AlertTriangle } from 'lucide-react';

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
      errorMessage: error?.message || 'حدث خطأ غير متوقع أثناء تحميل التطبيق.',
    };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    console.error('Uncaught UI Error:', error, errorInfo);
  }

  private handleReload = () => {
    try {
      window.location.reload();
    } catch {
      this.setState({ hasError: false, errorMessage: '' });
    }
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          className="min-h-dvh bg-[#F4F6FB] flex items-center justify-center p-5 font-sans"
          dir="rtl"
        >
          <div className="surface-modal max-w-md w-full rounded-3xl p-7 text-center">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-[#FCEEEF] text-[#C43D4B] flex items-center justify-center mb-4">
              <AlertTriangle className="w-7 h-7" />
            </div>
            <h1 className="text-lg font-bold text-[#162033]">
              تعذر عرض الصفحة مؤقتاً
            </h1>
            <p className="text-xs sm:text-sm text-[#5B6B84] mt-2 leading-relaxed">
              حدث خلل بسيط أثناء فتح التطبيق على هذا الجهاز. يرجى إعادة تحميل الصفحة أو التحقق من الاتصال بالإنترنت.
            </p>
            {this.state.errorMessage && (
              <p
                className="mt-3 text-[11px] text-[#89212C] bg-[#FCEEEF] px-3 py-2 rounded-xl break-words"
                dir="ltr"
              >
                {this.state.errorMessage.slice(0, 180)}
              </p>
            )}
            <button
              type="button"
              onClick={this.handleReload}
              className="mt-6 w-full h-11 rounded-2xl bg-[#2596C4] hover:bg-[#1E7FA7] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer select-none"
            >
              <RefreshCw className="w-4 h-4" />
              <span>إعادة تحميل التطبيق</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
