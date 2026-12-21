import { Component, type ReactNode } from 'react';
import { StatusPage } from './StatusPage';

/** Contains render/import failures; recovery never deletes persisted data. */
export class AppErrorBoundary extends Component<{ children: ReactNode; fullPage?: boolean }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed ? <StatusPage kind="error" fullPage={this.props.fullPage} /> : this.props.children;
  }
}
