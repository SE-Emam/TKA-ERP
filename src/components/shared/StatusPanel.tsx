export type StatusKind = 'loading' | 'empty' | 'error' | 'success';

interface StatusPanelProps {
  kind: StatusKind;
  message: string;
}

export function StatusPanel({ kind, message }: StatusPanelProps) {
  const isError = kind === 'error';

  return (
    <p className="form-message" role={isError ? 'alert' : 'status'} aria-live={isError ? 'assertive' : 'polite'}>
      {message}
    </p>
  );
}
