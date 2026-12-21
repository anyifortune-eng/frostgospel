import { Component, type ErrorInfo, type ReactNode } from "react";
import { RotateCcw, ShieldAlert } from "lucide-react";

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: "",
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let display = error?.message || "An unexpected studio error occurred.";
    try {
      const parsed = JSON.parse(display) as { error?: string };
      if (parsed && typeof parsed.error === "string") {
        display = parsed.error;
      }
    } catch {
      // Plain error message
    }
    return { hasError: true, message: display };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Studio render boundary caught:", error, info.componentStack);
  }

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen w-full bg-[#0A0D12] text-[#E6ECF5] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-xl bg-[#10141C] border border-white/[0.1] p-6 space-y-4 shadow-2xl">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-rose-500/15 border border-rose-400/30 flex items-center justify-center text-rose-300 shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base font-display font-semibold text-white">
                Studio recovered from an error
              </h1>
              <p className="text-xs text-slate-400 mt-0.5">
                Your saved tracks and studio drafts are safe.
              </p>
            </div>
          </div>

          {this.state.message && (
            <p className="text-xs text-rose-200/90 bg-[#090C11] border border-white/[0.06] rounded-lg p-3 leading-relaxed break-words">
              {this.state.message}
            </p>
          )}

          <button
            type="button"
            onClick={this.handleReload}
            className="w-full py-2.5 px-4 rounded-lg bg-[#7DD3FC] hover:bg-[#BAE6FD] text-[#0A0D12] text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reload FrostGospel
          </button>
        </div>
      </div>
    );
  }
}
