import React from 'react';
import { clearAllAppStorage } from '../engine/storage';

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  handleReload = () => {
    window.location.hash = '';
    window.location.reload();
  };

  handleResetStorage = () => {
    clearAllAppStorage();
    window.location.hash = '';
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-slate-950 p-6 text-slate-100">
          <div className="max-w-md space-y-4 rounded-2xl border border-rose-500/40 bg-slate-900 p-6 text-center shadow-2xl">
            <h1 className="font-display text-lg font-bold uppercase text-rose-300">
              Unexpected Application Error
            </h1>
            <p className="text-xs text-slate-400">
              The squad builder encountered an unexpected state error. You can reload the page or
              reset locally saved browser data if storage became corrupted.
            </p>
            <div className="flex justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={this.handleReload}
                className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-500"
              >
                Reload App
              </button>
              <button
                type="button"
                onClick={this.handleResetStorage}
                className="rounded-lg border border-rose-500/40 bg-rose-950/60 px-4 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-900/60"
              >
                Reset Local Storage
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
