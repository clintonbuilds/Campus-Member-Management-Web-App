import { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, Home, RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
  fallbackTitle?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected application error occurred.',
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    if (import.meta.env.DEV) {
      console.error('APOCASA UI ErrorBoundary caught:', error, info);
    }
  }

  private handleReload = () => {
    try {
      window.sessionStorage.removeItem('apocasa_chunk_reload_once');
    } catch {
      // Ignore storage errors
    }
    window.location.reload();
  };

  private handleGoHome = () => {
    this.setState({ hasError: false, errorMessage: '' });
    window.location.assign('/home');
  };

  public render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const isChunkError =
      /dynamically imported module|loading chunk|failed to fetch/i.test(
        this.state.errorMessage
      );

    return (
      <div className="flex min-h-[70dvh] items-center justify-center bg-[#f4f7fb] p-4 dark:bg-[#070d1b]">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-lg dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-lg font-extrabold text-slate-900">
            {isChunkError
              ? 'New App Update Ready'
              : this.props.fallbackTitle || 'Something Went Wrong'}
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
            {isChunkError
              ? 'A newer version of APOCASA Portal was just published. Tap Reload below to switch cleanly to the latest build.'
              : 'The screen ran into an unexpected hiccup. Reloading or returning Home keeps your data safe.'}
          </p>

          {!isChunkError && this.state.errorMessage && (
            <div className="mt-3 rounded-xl bg-slate-100 px-3 py-2 text-left font-mono text-[11px] break-words text-slate-600">
              {this.state.errorMessage}
            </div>
          )}

          <div className="mt-5 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#1545b5] px-4 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-blue-700"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Reload App
            </button>
            <button
              type="button"
              onClick={this.handleGoHome}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
            >
              <Home className="h-3.5 w-3.5" />
              Go Home
            </button>
          </div>
        </div>
      </div>
    );
  }
}

