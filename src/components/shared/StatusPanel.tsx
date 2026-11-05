import { useContext } from 'react';
import { LocaleContext } from '../../i18n/locale';
import { humanizeErrorMessage } from '../../lib/errors';

export type StatusKind = 'loading' | 'empty' | 'error' | 'success';

interface StatusPanelProps {
  kind: StatusKind;
  message: string;
}

export function StatusPanel({ kind, message }: StatusPanelProps) {
  const localeCtx = useContext(LocaleContext);
  const locale = localeCtx?.locale || 'ar';
  const isError = kind === 'error';
  const displayMessage = isError ? humanizeErrorMessage(message, locale) : message;

  const stateClass = isError ? ' is-error' : kind === 'success' ? ' is-success' : '';

  return (
    <p
      className={`form-message${stateClass}`}
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
    >
      {displayMessage}
    </p>
  );
}
