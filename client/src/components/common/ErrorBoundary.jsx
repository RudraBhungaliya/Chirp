import { Component } from "react";

// Without this, one rendering error would leave a blank page
export default class ErrorBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error, info) {
    console.error("Chirp crashed:", error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main role="alert" className="h-full grid place-content-center justify-items-center gap-4 p-8 text-center bg-app text-ink">
        <h1 className="text-2xl">Something went wrong</h1>
        <p className="text-sm text-dim">Your messages are safe. Reloading usually fixes this.</p>
        <button type="button" onClick={() => window.location.reload()} className="h-10 px-6 rounded-full bg-brand text-on-brand font-medium">Reload</button>
      </main>
    );
  }
}
