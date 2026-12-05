import { Component, type ErrorInfo, type ReactNode } from "react";

// Catches a crash anywhere in the screen so the window never goes blank: shows what happened
// and lets the user carry on (Try again re-draws the screen; Reload restarts the app view).
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("AuthorityForge screen error:", error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24 }}>
        <div className="card" style={{ maxWidth: 520, padding: 24 }}>
          <h2 style={{ marginTop: 0 }}>Something went wrong on this screen</h2>
          <p className="muted">Your saved work is safe. Try again, or reload the app if it keeps happening.</p>
          <pre className="code" style={{ whiteSpace: "pre-wrap", fontSize: 12, maxHeight: 120, overflow: "auto" }}>{String(this.state.error?.message || this.state.error)}</pre>
          <div className="row" style={{ gap: 8, marginTop: 12 }}>
            <button className="btn primary" onClick={() => this.setState({ error: null })}>Try again</button>
            <button className="btn" onClick={() => window.location.reload()}>Reload</button>
          </div>
        </div>
      </div>
    );
  }
}
