import { useCallback, useEffect, useState } from 'react';
import { StatusPanel } from '../../components/shared/StatusPanel';
import { humanMessage } from '../../lib/humanMessage';
import { IconPlus, IconUser } from '../student/icons';
import { readOwnLinkRequests, requestAdditionalLink } from './guardianLinkRequests';
import { linkRequestSubmittedMessage, type LinkRequestsRead } from './guardianLinkRequestForm';

export interface LinkRequestNotice {
  kind: 'success' | 'error';
  message: string;
}

interface PanelProps {
  locale: 'ar' | 'en';
  loading: boolean;
  read: LinkRequestsRead | null;
  notice: LinkRequestNotice | null;
  reference: string;
  submitting: boolean;
  onReference: (value: string) => void;
  onSubmit: () => void;
}

/**
 * The additional-student request panel (decision 10, on since 2026-12-22).
 *
 * Presentational: it draws the state it is given. The guardian asks by the
 * reference they know, the administrator decides, and nothing here creates a
 * link or promises one.
 */
export function GuardianAdditionalLinkPanel({
  locale,
  loading,
  read,
  notice,
  reference,
  submitting,
  onReference,
  onSubmit,
}: PanelProps) {
  const ar = locale === 'ar';

  return (
    <section
      style={{
        background: 'var(--paper)',
        border: '1px solid var(--line)',
        borderRadius: 8,
        padding: '14px 16px',
        marginBottom: 20,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
        <IconUser width={18} height={18} style={{ color: 'var(--blue)' }} />
        <strong style={{ fontSize: 13, color: 'var(--ink)' }}>
          {ar ? 'ربط طالب تاني بنفس الحساب' : 'Link another student to this account'}
        </strong>
      </div>
      <p style={{ margin: '0 0 12px', fontSize: 12, color: 'var(--muted)', lineHeight: 1.6 }}>
        {ar
          ? 'اكتب اسم الطالب أو كود TKA-STU اللي ظاهر في خطاب الأكاديمية. الطلب بيتراجع من إدارة الأكاديمية، والربط مش بيتم تلقائيًا.'
          : 'Write the student’s name or the TKA-STU code from the academy letter. The administrator reviews the request; no link is created automatically.'}
      </p>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (submitting) return;
          onSubmit();
        }}
        style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}
      >
        <input
          type="text"
          value={reference}
          onChange={(e) => onReference(e.target.value)}
          disabled={submitting}
          maxLength={120}
          placeholder={ar ? 'مثال: مونا أحمد — TKA-STU-1A2B3C4D' : 'Example: Mona Ahmed — TKA-STU-1A2B3C4D'}
          aria-label={ar ? 'اسم الطالب أو كوده' : 'Student name or code'}
          style={{
            flex: '1 1 280px',
            padding: '10px 12px',
            borderRadius: 8,
            border: '1px solid var(--line)',
            fontSize: 13,
          }}
        />
        <button
          type="submit"
          className="btn btn-primary"
          disabled={submitting || reference.trim().length === 0}
          style={{ minHeight: 38, fontSize: 13, display: 'inline-flex', alignItems: 'center', gap: 6 }}
        >
          <IconPlus width={14} height={14} /> {submitting ? (ar ? 'جارٍ الإرسال…' : 'Sending…') : ar ? 'إرسال الطلب' : 'Send the request'}
        </button>
      </form>

      {notice && (
        <div style={{ marginTop: 12 }}>
          <StatusPanel kind={notice.kind} message={notice.message} />
        </div>
      )}

      <div style={{ marginTop: 12 }}>
        {loading && <StatusPanel kind="loading" message={ar ? 'جارٍ تحميل طلباتك…' : 'Loading your requests…'} />}
        {!loading && read && read.state === 'unavailable' && <StatusPanel kind="empty" message={read.message ?? ''} />}
        {!loading && read && read.state === 'error' && <StatusPanel kind="error" message={read.message ?? ''} />}
        {!loading && read && read.state === 'empty' && <StatusPanel kind="empty" message={read.message ?? ''} />}
        {!loading && read && read.state === 'ready' && (
          <ul style={{ margin: 0, paddingInlineStart: 18, fontSize: 12, color: 'var(--ink)', lineHeight: 1.8 }}>
            {read.rows.map((row) => (
              <li key={row.id}>
                <strong>{row.reference}</strong> — {row.statusLabel ?? row.status}
                {row.requestedAt
                  ? ` • ${new Date(row.requestedAt).toLocaleDateString(ar ? 'ar-EG' : 'en-US')}`
                  : ''}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

/** The container: one read, one submit, and honest states for both. */
export function GuardianAdditionalLinkRequest({ locale }: { locale: 'ar' | 'en' }) {
  const [read, setRead] = useState<LinkRequestsRead | null>(null);
  const [loading, setLoading] = useState(true);
  const [reference, setReference] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<LinkRequestNotice | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    const result = await readOwnLinkRequests(locale);
    setRead(result);
    setLoading(false);
  }, [locale]);

  useEffect(() => {
    void load();
  }, [load, reloadToken]);

  async function submit() {
    setSubmitting(true);
    setNotice(null);
    const result = await requestAdditionalLink({ reference, locale });
    setSubmitting(false);
    if (result.state === 'submitted') {
      setNotice({ kind: 'success', message: humanMessage(linkRequestSubmittedMessage(locale)) });
      setReference('');
      setReloadToken((token) => token + 1);
      return;
    }
    setNotice({ kind: 'error', message: result.message ?? '' });
  }

  return (
    <GuardianAdditionalLinkPanel
      locale={locale}
      loading={loading}
      read={read}
      notice={notice}
      reference={reference}
      submitting={submitting}
      onReference={setReference}
      onSubmit={() => {
        void submit();
      }}
    />
  );
}
