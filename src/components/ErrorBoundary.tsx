import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    let readable = 'Something went wrong while loading your learning workspace.';
    if (error instanceof Error) {
      if (error.message.includes('permission') || error.message.includes('Missing or insufficient')) {
        readable =
          'Your account session needs a quick refresh to sync safely with the cloud.';
      } else if (error.message.includes('Quota exceeded')) {
        readable =
          'Cloud database daily quota was reached. Your progress will resume syncing tomorrow.';
      }
    }
    return { hasError: true, message: readable };
  }

  componentDidCatch(error: unknown) {
    console.error('NAMI ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white border-2 border-slate-200 rounded-3xl p-6 sm:p-8 text-center space-y-5 shadow-sm">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600">
              <AlertTriangle className="w-7 h-7" />
            </div>
            <div className="space-y-2">
              <h1 className="font-display text-2xl font-extrabold text-slate-900">
                Let’s Reconnect NAMI
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed">
                {this.state.message}
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="tactile-press min-h-[44px] w-full px-5 py-2.5 rounded-2xl bg-indigo-600 hover:bg-indigo-500 border-b-4 border-indigo-800 text-white font-extrabold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reload NAMI</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
