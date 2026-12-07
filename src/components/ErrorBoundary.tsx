import { Component, Fragment, type ErrorInfo, type ReactNode } from "react";

// Catches a crash so the window never goes blank. Users see a plain message and a Refresh button, never
// the technical error (it goes to the console, and "Copy details" puts it on the clipboard for support).
// Refresh re-draws the area fresh; if it fails again straight away, it reloads the app view.
// `area` makes a small in-place card for one panel (e.g. "content editor") instead of the full screen.
export class ErrorBoundary extends Component<{ children: ReactNode; area?: string }, { error: Error | null; n: number; copied: boolean }> {
  state = { error: null as Error | null, n: 0, copied: false };
  private lastRefresh = 0;

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`AuthorityForge error${this.props.area ? ` (${this.props.area})` : ""}:`, error, info.componentStack);
  }

  private refresh = () => {
    if (Date.now() - this.lastRefresh < 4000) {
      window.location.reload(); // it failed again right away: start the view over
      return;
    }
    this.lastRefresh = Date.now();
    this.setState({ error: null, n: this.state.n + 1, copied: false });
  };

  private copy = () => {
    const e = this.state.error;
    const text = `AuthorityForge${this.props.area ? ` · ${this.props.area}` : ""}\n${e?.message ?? e}\n${e?.stack ?? ""}`;
    navigator.clipboard?.writeText(text).then(() => this.setState({ copied: true }), () => undefined);
  };

  render() {
    if (!this.state.error) return <Fragment key={this.state.n}>{this.props.children}</Fragment>;
    const area = this.props.area;
    const body = (
      <>
        <h3 style={{ margin: "0 0 6px" }}>{area ? `The ${area} needs a refresh` : "This screen needs a refresh"}</h3>
        <p className="muted" style={{ margin: "0 0 14px" }}>Your saved work is safe. Refresh to pick up where you left off.</p>
        <div className="row" style={{ gap: 10, alignItems: "center" }}>
          <button className="btn primary" onClick={this.refresh}>Refresh</button>
          <button className="btn ghost sm" onClick={this.copy} title="Copies technical details you can send to support">{this.state.copied ? "Copied" : "Copy details for support"}</button>
        </div>
      </>
    );
    if (area) return <div className="card" style={{ padding: 20, margin: "8px 0" }}>{body}</div>;
    return (
      <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24 }}>
        <div className="card" style={{ maxWidth: 480, padding: 24 }}>{body}</div>
      </div>
    );
  }
}
