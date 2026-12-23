import { Component, type ErrorInfo, type ReactNode } from 'react';
import styles from './ErrorBoundary.module.css';

interface State {
  failed: boolean;
}

/**
 * Last line of defence: an unexpected render error shows a friendly card
 * with a reload button instead of a blank page. Notes are safe in storage.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error('[app]', error, info.componentStack);
  }

  render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <div className={styles.wrap} role="alert">
        <div className={styles.card}>
          <span className={styles.emoji} aria-hidden="true">
            🐾
          </span>
          <h1>Ups, algo se ha enredado</h1>
          <p>Tus notas están a salvo. Recarga para seguir.</p>
          <button type="button" onClick={() => window.location.reload()}>
            Recargar
          </button>
        </div>
      </div>
    );
  }
}

/**
 * Keeps one note that can't be drawn from taking the whole app down with it:
 * its card (or its editor) shows a short notice instead, and every other note
 * keeps working. `onClose` adds a button to leave (the editor).
 */
export class NoteBoundary extends Component<{ children: ReactNode; noteId: string; onClose?: () => void }, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error('[note]', this.props.noteId, error, info.componentStack);
  }

  componentDidUpdate(prev: { noteId: string }): void {
    // Another note in the same place gets its own chance to draw.
    if (prev.noteId !== this.props.noteId && this.state.failed) this.setState({ failed: false });
  }

  render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <div className={styles.note} role="alert">
        <p>Esta nota no se puede mostrar.</p>
        {this.props.onClose && (
          <button type="button" onClick={this.props.onClose}>
            Cerrar
          </button>
        )}
      </div>
    );
  }
}
