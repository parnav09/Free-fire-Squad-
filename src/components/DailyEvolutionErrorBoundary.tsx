import { Component, type ErrorInfo, type ReactNode } from "react";

type Props = { children: ReactNode };
type State = { failed: boolean };

export default class DailyEvolutionErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("SQUAD OS Daily Evolution render failure", error, info.componentStack);
  }

  private retry = () => this.setState({ failed: false });

  render() {
    if (this.state.failed) {
      return (
        <section className="dew-shell" role="alert">
          <div className="dew-error">
            <strong>Daily Evolution could not display this view.</strong>
            <p>The rest of SQUAD OS is still available. Your saved evaluations and team records have not been changed.</p>
            <button type="button" className="dew-retry" onClick={this.retry}>Retry Daily Evolution</button>
          </div>
        </section>
      );
    }
    return this.props.children;
  }
}
