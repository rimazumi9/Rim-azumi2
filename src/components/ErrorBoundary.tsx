import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RefreshCw, ShieldAlert } from 'lucide-react';

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[RIM AZUMI] Unhandled UI error:', error, info.componentStack);
  }

  private handleReload = () => {
    this.setState({ hasError: false });
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-gradient-to-br from-[#efe9ff] via-[#f8eefc] to-[#e9f2ff] p-6 text-center dark:from-[#140e24] dark:to-[#1d1433]">
        <div className="liquid-glass-strong max-w-sm rounded-[30px] p-7 space-y-4">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#f04fa6]/20 to-[#9c7dff]/25 text-[#c026d3] dark:text-pink-300">
            <ShieldAlert className="h-7 w-7" />
          </div>
          <h1 className="text-lg font-extrabold text-[#1e1633] dark:text-white">
            حدث خطأ غير متوقع / Unexpected Error
          </h1>
          <p className="text-xs leading-relaxed text-[#6c618a] dark:text-violet-200/80">
            تعذّر عرض هذه الشاشة مؤقتاً. اضغط لإعادة تحميل التطبيق دون فقدان بيانات حسابك.
          </p>
          <button
            type="button"
            onClick={this.handleReload}
            className="liquid-btn-primary inline-flex min-h-[42px] items-center gap-2 rounded-full px-6 text-xs font-bold"
          >
            <RefreshCw className="h-4 w-4" />
            إعادة التحميل / Reload
          </button>
        </div>
      </div>
    );
  }
}
