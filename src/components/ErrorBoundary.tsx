import React from 'react';
import { RefreshCw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    let message = 'Something went wrong while loading My Social.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string };
      if (parsed?.error?.toLowerCase().includes('quota exceeded')) {
        message = 'Daily database quota exceeded. Quota resets at midnight Pacific.';
      } else if (parsed?.error?.toLowerCase().includes('permission')) {
        message = 'Permission denied for that action. Try refreshing or signing back in.';
      }
    } catch {
      if (error.message && error.message.length < 160) {
        message = error.message;
      }
    }
    return { hasError: true, message };
  }

  componentDidCatch(error: Error): void {
    console.error('My Social ErrorBoundary:', error);
  }

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-dvh flex items-center justify-center bg-[#F5F5F7] dark:bg-[#000000] px-6 text-[#111113] dark:text-[#F5F5F7]">
        <div className="w-full max-w-md rounded-[30px] ios-glass p-8 text-center">
          <h2 className="text-xl font-semibold tracking-tight">We hit a snag</h2>
          <p className="mt-3 text-sm text-[#6E6E73] dark:text-[#98989F] leading-relaxed">
            {this.state.message}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-6 inline-flex items-center justify-center gap-2 rounded-full accent-surface px-6 py-3 text-sm font-semibold text-white transition-transform active:scale-95 cursor-pointer"
          >
            <RefreshCw className="h-4 w-4" />
            Reload app
          </button>
        </div>
      </div>
    );
  }
}
