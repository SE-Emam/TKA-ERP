import { useCallback, useEffect, useState } from 'react';
import { humanMessage } from '../../lib/humanMessage';
import { decisionDoneMessage, type QueueRead, type SupervisorExcuseRow } from './absenceExcuseReview';
import { SupervisorExcuseList, type ExcuseNotice } from './SupervisorExcuseList';
import { decideExcuse, readExcuseQueue } from './supervisorExcuses';

interface SupervisorExcuseQueueProps {
  locale: 'ar' | 'en';
}

/**
 * The absence-excuse review container (owner decisions 1-3, 2026-12-22).
 *
 * The database decides what is in scope: this screen only shows what
 * `supervisor_absence_excuses` returns, and every decision goes through
 * `review_absence_excuse`, which re-checks the grant and the cap. A decision is
 * reported only when the call came back without an error.
 */
export function SupervisorExcuseQueue({ locale }: SupervisorExcuseQueueProps) {
  const [filter, setFilter] = useState<'submitted' | 'all'>('submitted');
  const [read, setRead] = useState<QueueRead | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloadToken, setReloadToken] = useState(0);
  const [openRowId, setOpenRowId] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [deciding, setDeciding] = useState<string | null>(null);
  const [notice, setNotice] = useState<ExcuseNotice | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const result = await readExcuseQueue(filter, locale);
    setRead(result);
    setLoading(false);
  }, [filter, locale]);

  useEffect(() => {
    void load();
  }, [load, reloadToken]);

  async function decide(row: SupervisorExcuseRow, decision: 'approved' | 'rejected') {
    setDeciding(`${row.excuseId}:${decision}`);
    setNotice(null);
    const result = await decideExcuse({ excuseId: row.excuseId, decision, note, locale });
    setDeciding(null);
    if (result.state === 'done') {
      setNotice({ kind: 'success', message: humanMessage(decisionDoneMessage(decision, locale)) });
      setOpenRowId(null);
      setNote('');
      setReloadToken((token) => token + 1);
      return;
    }
    setNotice({ kind: 'error', message: result.message ?? '' });
  }

  return (
    <SupervisorExcuseList
      locale={locale}
      loading={loading}
      read={read}
      notice={notice}
      openRowId={openRowId}
      note={note}
      deciding={deciding}
      filter={filter}
      onFilter={(value) => {
        setFilter(value);
        setOpenRowId(null);
        setNotice(null);
      }}
      onToggle={(excuseId) => {
        setOpenRowId(openRowId === excuseId ? null : excuseId);
        setNote('');
        setNotice(null);
      }}
      onNote={setNote}
      onDecide={(row, decision) => {
        void decide(row, decision);
      }}
    />
  );
}
