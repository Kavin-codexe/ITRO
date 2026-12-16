import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props { children: ReactNode }
interface State { hasError: boolean }

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[ui] React render failure", { error: error.message, stack: error.stack, componentStack: info.componentStack });
  }

  render() {
    if (this.state.hasError) {
      return (
        <main role="alert" className="mx-auto flex min-h-screen max-w-xl items-center px-6 py-16">
          <section className="card w-full p-8 text-center">
            <h1 className="text-2xl font-bold text-ink">Something went wrong</h1>
            <p className="mt-3 text-sm text-ink-muted">
              The page could not be rendered. Please refresh or return to the homepage.
            </p>
            <button className="btn-primary mt-6" onClick={() => window.location.assign("/")}>
              Return home
            </button>
          </section>
        </main>
      );
    }
    return this.props.children;
  }
}
