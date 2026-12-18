import { Component, type ErrorInfo, type ReactNode } from "react";

interface State { error: Error | null }

/** Keeps a render error in one part of the UI from blanking the whole app and losing the user's work. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State { return { error }; }

  componentDidCatch(error: Error, info: ErrorInfo) { console.error("UI error:", error, info.componentStack); }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" style={{ padding: 24, fontFamily: "system-ui, sans-serif" }}>
        <h2>Something went wrong</h2>
        <p>Your project is autosaved. Reload the page to continue.</p>
        <pre style={{ whiteSpace: "pre-wrap", opacity: 0.7 }}>{this.state.error.message}</pre>
        <button onClick={() => location.reload()}>Reload</button>
      </div>
    );
  }
}
