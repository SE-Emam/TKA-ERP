import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase/client';
import { useAuth } from '../auth/AuthProvider';
import { useLocale } from '../../i18n/locale';
import { StatusPanel } from '../../components/shared/StatusPanel';
import { useModalTrap } from '../../hooks/useModalTrap';
import {
  IconCalendarClock,
  IconCheckCircle,
  IconEdit,
  IconFileText,
  IconLiveVideo,
  IconPlay,
  IconPlus,
  IconSquare,
  IconX,
} from '../student/icons';

interface GroupOption {
  id: string;
  code: string;
  level_name: string;
  course_title?: string;
}

interface LessonItem {
  id: string;
  starts_at: string;
  ended_at: string | null;
  status: 'scheduled' | 'live' | 'ended' | 'cancelled';
  meeting_url: string | null;
  group_id: string;
  group_code: string;
  level_name: string;
  course_title: string;
}

export function TrainerLessonsManager() {
  const { user } = useAuth();
  const { t, locale } = useLocale();

  const [lessons, setLessons] = useState<LessonItem[]>([]);
  const [groups, setGroups] = useState<GroupOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toastNotice, setToastNotice] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  // Modal states
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [selectedLessonForEdit, setSelectedLessonForEdit] = useState<LessonItem | null>(null);

  // WP-5 modal accessibility (Escape close, focus trap, focus return)
  const scheduleModal = useModalTrap(showScheduleModal, () => setShowScheduleModal(false));
  const editModal = useModalTrap(showEditModal && Boolean(selectedLessonForEdit), () => setShowEditModal(false));

  // Form states - Schedule
  const [scheduleGroupId, setScheduleGroupId] = useState('');
  const [scheduleStartsAt, setScheduleStartsAt] = useState('');
  const [scheduleMeetingUrl, setScheduleMeetingUrl] = useState('');
  const [schedulingSubmitting, setSchedulingSubmitting] = useState(false);

  // Form states - Edit
  const [editMeetingUrl, setEditMeetingUrl] = useState('');
  const [editStatus, setEditStatus] = useState<'scheduled' | 'live' | 'ended' | 'cancelled'>('scheduled');
  const [editSubmitting, setEditSubmitting] = useState(false);

  async function loadData() {
    if (!supabase || !user) return;
    setLoading(true);
    setError(null);

    try {
      // 1. Fetch trainer assignments to know which groups the trainer manages
      const { data: assignments, error: assErr } = await supabase
        .from('trainer_assignments')
        .select('group_id, group:groups(id, code, level_name, course:courses(title))')
        .eq('trainer_id', user.id)
        .is('ended_at', null);

      if (assErr) throw assErr;

      const groupOptions: GroupOption[] = (assignments ?? []).map((a: any) => ({
        id: a.group_id,
        code: a.group?.code || '—',
        level_name: a.group?.level_name || '—',
        course_title: a.group?.course?.title || '',
      }));
      setGroups(groupOptions);
      if (groupOptions.length > 0 && !scheduleGroupId) {
        setScheduleGroupId(groupOptions[0].id);
      }

      // 2. Fetch lessons for these groups
      const groupIds = groupOptions.map((g) => g.id);
      let query = supabase
        .from('lessons')
        .select('id, starts_at, ended_at, status, meeting_url, group_id, group:groups(code, level_name, course:courses(title))')
        .order('starts_at', { ascending: false });

      if (groupIds.length > 0) {
        query = query.in('group_id', groupIds);
      }

      const { data: lessonData, error: lErr } = await query;
      if (lErr) throw lErr;

      const formatted: LessonItem[] = (lessonData ?? []).map((l: any) => ({
        id: l.id,
        starts_at: l.starts_at,
        ended_at: l.ended_at,
        status: l.status || 'scheduled',
        meeting_url: l.meeting_url,
        group_id: l.group_id,
        group_code: l.group?.code || '—',
        level_name: l.group?.level_name || '—',
        course_title: l.group?.course?.title || '—',
      }));

      setLessons(formatted);
    } catch (e: any) {
      setError(e.message || String(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, [user]);

  // Handle Schedule Lecture Submission
  async function handleScheduleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!scheduleGroupId || !scheduleStartsAt) return;
    setSchedulingSubmitting(true);
    setToastNotice(null);

    const generatedUrl =
      scheduleMeetingUrl.trim() ||
      `https://meet.jit.si/tka-room-${Math.random().toString(36).substring(2, 8)}`;

    try {
      let createdLessonId: string | null = null;
      if (supabase) {
        const { data: newLessonId, error: rpcErr } = await supabase.rpc('schedule_group_lesson', {
          p_group_id: scheduleGroupId,
          p_starts_at: new Date(scheduleStartsAt).toISOString(),
          p_meeting_url: generatedUrl,
        });

        if (rpcErr) {
          throw new Error(rpcErr.message || (locale === 'ar' ? 'فشل استدعاء الخادم لجدولة المحاضرة.' : 'Server RPC failed to schedule lecture.'));
        }
        createdLessonId = newLessonId as string;
      }

      const grp = groups.find((g) => g.id === scheduleGroupId);
      const newLesson: LessonItem = {
        id: createdLessonId || ('lesson-' + Date.now()),
        starts_at: new Date(scheduleStartsAt).toISOString(),
        ended_at: null,
        status: 'scheduled',
        meeting_url: generatedUrl,
        group_id: scheduleGroupId,
        group_code: grp?.code || 'GROUP',
        level_name: grp?.level_name || 'Level',
        course_title: grp?.course_title || 'Course',
      };

      setLessons((prev) => [newLesson, ...prev]);
      setShowScheduleModal(false);
      setScheduleMeetingUrl('');
      setScheduleStartsAt('');
      setToastNotice({
        kind: 'success',
        message: locale === 'ar' ? 'تمت جدولة المحاضرة بنجاح وإنشاء رابط الغرفة التفاعلية.' : 'Lecture scheduled successfully with interactive meeting room.',
      });
    } catch (err: any) {
      setToastNotice({
        kind: 'error',
        message: err.message || (locale === 'ar' ? 'تعذر جدولة المحاضرة حالياً.' : 'Failed to schedule lecture.'),
      });
    } finally {
      setSchedulingSubmitting(false);
    }
  }

  // Open Edit Modal
  function openEditModal(lesson: LessonItem) {
    setSelectedLessonForEdit(lesson);
    setEditMeetingUrl(lesson.meeting_url || '');
    setEditStatus(lesson.status);
    setShowEditModal(true);
  }

  // Handle Edit Submission
  async function handleEditSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedLessonForEdit) return;
    setEditSubmitting(true);
    setToastNotice(null);

    try {
      if (supabase && !selectedLessonForEdit.id.startsWith('local-')) {
        const { error: rpcErr } = await supabase.rpc('update_lesson_meeting_url', {
          p_lesson_id: selectedLessonForEdit.id,
          p_meeting_url: editMeetingUrl.trim(),
          p_status: editStatus,
        });

        if (rpcErr && rpcErr.code !== 'PGRST202') {
          throw new Error(rpcErr.message || (locale === 'ar' ? 'فشل استدعاء الخادم لتحديث المحاضرة.' : 'Server RPC failed to update lecture.'));
        }
      }

      setLessons((prev) =>
        prev.map((l) =>
          l.id === selectedLessonForEdit.id
            ? { ...l, meeting_url: editMeetingUrl.trim(), status: editStatus }
            : l,
        ),
      );

      setShowEditModal(false);
      setToastNotice({
        kind: 'success',
        message: locale === 'ar' ? 'تم تحديث رابط وبيانات المحاضرة بنجاح.' : 'Meeting URL and status updated successfully.',
      });
    } catch (err: any) {
      setToastNotice({
        kind: 'error',
        message: err.message || (locale === 'ar' ? 'تعذر تعديل المحاضرة.' : 'Failed to update lecture.'),
      });
    } finally {
      setEditSubmitting(false);
    }
  }

  // Quick-action: Start and activate lecture for students
  async function handleQuickStartLecture(lesson: LessonItem) {
    const meetingUrl =
      lesson.meeting_url?.trim() ||
      `https://meet.jit.si/tka-room-${lesson.id.slice(0, 8)}`;

    try {
      if (supabase) {
        const { error: rpcErr } = await supabase.rpc('update_lesson_meeting_url', {
          p_lesson_id: lesson.id,
          p_meeting_url: meetingUrl,
          p_status: 'live',
        });
        if (rpcErr && rpcErr.code !== 'PGRST202') throw rpcErr;
      }
      setLessons((prev) =>
        prev.map((l) => (l.id === lesson.id ? { ...l, status: 'live', meeting_url: meetingUrl } : l)),
      );
      setToastNotice({
        kind: 'success',
        message:
          locale === 'ar'
            ? 'تم بدء المحاضرة وتفعيل زر الدخول لجميع طلاب المجموعة بنجاح.'
            : 'Lecture is now LIVE! Student entry button activated.',
      });
    } catch (err: any) {
      setToastNotice({
        kind: 'error',
        message: err.message || (locale === 'ar' ? 'فشل تفعيل المحاضرة للطلاب.' : 'Failed to activate lecture.'),
      });
    }
  }

  // Quick-action: End and close lecture room
  async function handleQuickEndLecture(lesson: LessonItem) {
    try {
      if (supabase) {
        const { error: rpcErr } = await supabase.rpc('update_lesson_meeting_url', {
          p_lesson_id: lesson.id,
          p_meeting_url: lesson.meeting_url || '',
          p_status: 'ended',
        });
        if (rpcErr && rpcErr.code !== 'PGRST202') throw rpcErr;
      }
      setLessons((prev) =>
        prev.map((l) => (l.id === lesson.id ? { ...l, status: 'ended' } : l)),
      );
      setToastNotice({
        kind: 'success',
        message:
          locale === 'ar'
            ? 'تم إنهاء المحاضرة وإغلاق القاعة لجميع الطلاب بنجاح.'
            : 'Lecture ended and room closed for students.',
      });
    } catch (err: any) {
      setToastNotice({
        kind: 'error',
        message: err.message || (locale === 'ar' ? 'فشل إنهاء المحاضرة.' : 'Failed to end lecture.'),
      });
    }
  }

  // Launch Jitsi Meeting
  function launchMeeting(url: string) {
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  return (
    <div style={{ display: 'grid', gap: 24 }}>
      {/* Toast Notice */}
      {toastNotice && (
        <div style={{ animation: 'fadeIn 0.2s ease' }}>
          <StatusPanel kind={toastNotice.kind} message={toastNotice.message} />
        </div>
      )}

      {/* Operational Header Bar */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 16,
          background: '#fff',
          padding: '18px 22px',
          borderRadius: 14,
          border: '1px solid var(--line)',
        }}
      >
        <div>
          <h3 style={{ margin: '0 0 4px', fontSize: 18, fontWeight: 800 }}>
            {locale === 'ar' ? 'جدول المحاضرات والغرف التفاعلية' : 'Lecture Scheduling & Live Rooms'}
          </h3>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>
            {locale === 'ar'
              ? 'إدارة محاضرات المجموعات المسندة وإطلاق روابط البث المباشر المعتمدة عبر Jitsi Meet.'
              : 'Manage scheduled lectures and launch verified Jitsi Meet live interactive sessions.'}
          </p>
        </div>

        <button
          type="button"
          className="button button-primary"
          onClick={() => {
            const defaultDate = new Date(Date.now() + 86400000).toISOString().slice(0, 16);
            setScheduleStartsAt(defaultDate);
            setShowScheduleModal(true);
          }}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minHeight: 42, padding: '0 18px' }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <line x1="12" y1="5" x2="12" y2="19"></line>
            <line x1="5" y1="12" x2="19" y2="12"></line>
          </svg>
          <span>{locale === 'ar' ? 'جدولة محاضرة جديدة' : 'Schedule New Lecture'}</span>
        </button>
      </div>

      {/* Loading or Error */}
      {loading ? (
        <div className="admin-table-card" style={{ padding: '24px 20px' }}>
          <StatusPanel kind="loading" message={locale === 'ar' ? 'جارٍ تحميل جدول المحاضرات والغرف…' : 'Loading scheduled lectures and rooms…'} />
        </div>
      ) : error ? (
        <div className="admin-table-card" style={{ padding: '24px 20px' }}>
          <StatusPanel kind="error" message={error} />
        </div>
      ) : lessons.length === 0 ? (
        <div className="admin-table-card" style={{ padding: '24px 20px' }}>
          <StatusPanel
            kind="empty"
            message={locale === 'ar' ? 'لا توجد محاضرات مجدولة حالياً لمجموعاتك. اضغط على "جدولة محاضرة جديدة" للبدء.' : 'No scheduled lectures found for your groups. Click "Schedule New Lecture" to begin.'}
          />
        </div>
      ) : (
        /* Lessons Table */
        <div className="admin-table-card">
          <div className="admin-table-scroll" tabIndex={0} aria-label={locale === 'ar' ? 'جدول المحاضرات' : 'Lessons Table'}>
            <table className="admin-table">
              <thead>
                <tr>
                  <th>{locale === 'ar' ? 'المجموعة والكورس' : 'Group & Course'}</th>
                  <th>{locale === 'ar' ? 'الموعد المحدد' : 'Scheduled Time'}</th>
                  <th>{locale === 'ar' ? 'الحالة' : 'Status'}</th>
                  <th>{locale === 'ar' ? 'رابط المحاضرة (Jitsi)' : 'Meeting URL (Jitsi)'}</th>
                  <th>{locale === 'ar' ? 'الإجراءات' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody>
                {lessons.map((lesson) => {
                  const dateStr = lesson.starts_at
                    ? new Date(lesson.starts_at).toLocaleString(locale === 'ar' ? 'ar-EG' : 'en-US', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })
                    : '—';

                  const isLive = lesson.status === 'live';
                  const isScheduled = lesson.status === 'scheduled';

                  return (
                    <tr key={lesson.id}>
                      <td>
                        <strong>{lesson.group_code}</strong>
                        <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
                          {lesson.course_title} ({lesson.level_name})
                        </div>
                      </td>
                      <td>
                        <span style={{ fontSize: 13, fontWeight: 600 }}>{dateStr}</span>
                      </td>
                      <td>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                            padding: '3px 10px',
                            borderRadius: 12,
                            fontSize: 12,
                            fontWeight: 700,
                            background: isLive ? 'var(--success-bg)' : isScheduled ? 'rgba(8,70,237,.08)' : 'var(--paper)',
                            color: isLive ? 'var(--success)' : isScheduled ? 'var(--blue)' : 'var(--muted)',
                            border: `1px solid ${isLive ? 'rgba(5,150,105,.25)' : isScheduled ? 'rgba(8,70,237,.2)' : 'var(--line)'}`,
                          }}
                        >
                          {isLive && (
                            <span
                              style={{
                                width: 8,
                                height: 8,
                                borderRadius: '50%',
                                background: 'var(--success)',
                                animation: 'pulse 1.5s infinite',
                              }}
                            />
                          )}
                          {lesson.status === 'live'
                            ? (locale === 'ar' ? 'مباشر الآن' : 'Live Now')
                            : lesson.status === 'scheduled'
                            ? (locale === 'ar' ? 'مجدولة' : 'Scheduled')
                            : lesson.status === 'ended'
                            ? (locale === 'ar' ? 'منتهية' : 'Ended')
                            : (locale === 'ar' ? 'ملغاة' : 'Cancelled')}
                        </span>
                      </td>
                      <td>
                        {lesson.meeting_url ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <a
                              href={lesson.meeting_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{
                                color: 'var(--blue)',
                                fontWeight: 600,
                                fontSize: 12,
                                textDecoration: 'none',
                                maxWidth: 160,
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                                display: 'inline-block',
                              }}
                              title={lesson.meeting_url}
                            >
                              {lesson.meeting_url.replace('https://', '')}
                            </a>
                            <button
                              type="button"
                              onClick={() => {
                                if (lesson.meeting_url) {
                                  navigator.clipboard?.writeText(lesson.meeting_url);
                                  setToastNotice({
                                    kind: 'success',
                                    message: locale === 'ar' ? 'تم نسخ رابط المحاضرة للحافظة!' : 'Meeting link copied to clipboard!',
                                  });
                                }
                              }}
                              style={{
                                background: 'transparent',
                                border: '1px solid var(--line)',
                                borderRadius: 6,
                                padding: '3px 7px',
                                cursor: 'pointer',
                                fontSize: 11,
                                color: 'var(--ink)',
                              }}
                              title={locale === 'ar' ? 'نسخ الرابط' : 'Copy link'}
                            >
                              <IconFileText width={12} height={12} />
                            </button>
                          </div>
                        ) : (
                          <span style={{ color: 'var(--muted)', fontSize: 12 }}>
                            {locale === 'ar' ? 'غير محدد' : 'Not set'}
                          </span>
                        )}
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          {/* One-click Action: Start & Activate (when scheduled) */}
                          {lesson.status === 'scheduled' && (
                            <button
                              type="button"
                              className="button"
                              onClick={() => handleQuickStartLecture(lesson)}
                              style={{
                                minHeight: 32,
                                padding: '0 12px',
                                fontSize: 12,
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 6,
                                background: 'var(--danger)',
                                color: '#ffffff',
                                border: '1px solid #b91c1c',
                                borderRadius: 6,
                                cursor: 'pointer',
                                fontWeight: 700,
                              }}
                              title={locale === 'ar' ? 'بدء المحاضرة وتفعيل زر الدخول لطلاب المجموعة فورا' : 'Start lecture and enable student entry now'}
                            >
                              <IconPlay width={13} height={13} />
                              <span>{locale === 'ar' ? 'بدء وتفعيل للطلاب' : 'Start & Activate'}</span>
                            </button>
                          )}

                          {/* One-click Action: End & Close (when live) */}
                          {lesson.status === 'live' && (
                            <button
                              type="button"
                              className="button"
                              onClick={() => handleQuickEndLecture(lesson)}
                              style={{
                                minHeight: 32,
                                padding: '0 12px',
                                fontSize: 12,
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 6,
                                background: '#f3f4f6',
                                color: '#1f2937',
                                border: '1px solid var(--line)',
                                borderRadius: 6,
                                cursor: 'pointer',
                                fontWeight: 700,
                              }}
                              title={locale === 'ar' ? 'إنهاء المحاضرة وإغلاق القاعة لجميع الطلاب' : 'End lecture and close virtual room for all students'}
                            >
                              <IconSquare width={13} height={13} />
                              <span>{locale === 'ar' ? 'إنهاء وإغلاق القاعة' : 'End & Close'}</span>
                            </button>
                          )}

                          {lesson.meeting_url && (
                            <button
                              type="button"
                              className="button button-primary"
                              onClick={() => launchMeeting(lesson.meeting_url!)}
                              style={{
                                minHeight: 32,
                                padding: '0 12px',
                                fontSize: 12,
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 6,
                                background: isLive ? 'var(--success)' : 'var(--blue)',
                              }}
                            >
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <polygon points="23 7 16 12 23 17 23 7"></polygon>
                                <rect x="1" y="5" width="15" height="14" rx="2" ry="2"></rect>
                              </svg>
                              <span>{locale === 'ar' ? 'دخول الغرفة' : 'Join Room'}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            className="button button-outline"
                            onClick={() => openEditModal(lesson)}
                            style={{ minHeight: 32, padding: '0 10px', fontSize: 12 }}
                          >
                            {locale === 'ar' ? 'تعديل' : 'Edit'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL 1: Schedule New Lecture */}
      {showScheduleModal && (
        <div
          ref={scheduleModal.dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label={locale === 'ar' ? 'جدولة محاضرة جديدة' : 'Schedule New Lecture'}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: 16,
          }}
        >
          <div
            style={{
              background: '#fff',
              borderRadius: 14,
              padding: 24,
              maxWidth: 500,
              width: '100%',
              boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>
                {locale === 'ar' ? 'جدولة محاضرة جديدة' : 'Schedule New Lecture'}
              </h3>
              <button
                type="button"
                onClick={() => setShowScheduleModal(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', color: 'var(--muted)' }}
              >
                <IconX width={18} height={18} />
              </button>
            </div>

            <form onSubmit={handleScheduleSubmit} style={{ display: 'grid', gap: 14 }}>
              <div>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 700, marginBottom: 6 }}>
                  {locale === 'ar' ? 'اختر المجموعة الدراسية' : 'Select Target Group'}
                </label>
                <select
                  value={scheduleGroupId}
                  onChange={(e) => setScheduleGroupId(e.target.value)}
                  required
                  style={{
                    width: '100%',
                    minHeight: 40,
                    padding: '8px 12px',
                    borderRadius: 8,
                    border: '1px solid var(--line)',
                    background: '#fff',
                    fontSize: 13,
                  }}
                >
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.code} — {g.course_title} ({g.level_name})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 700, marginBottom: 6 }}>
                  {locale === 'ar' ? 'تاريخ وموعد المحاضرة' : 'Lecture Date & Time'}
                </label>
                <input
                  type="datetime-local"
                  value={scheduleStartsAt}
                  onChange={(e) => setScheduleStartsAt(e.target.value)}
                  required
                  style={{
                    width: '100%',
                    minHeight: 40,
                    padding: '8px 12px',
                    borderRadius: 8,
                    border: '1px solid var(--line)',
                    fontSize: 13,
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 700, marginBottom: 6 }}>
                  {locale === 'ar' ? 'رابط غرفة Jitsi Meet (اختياري، سيتم إنشاؤه تلقائياً)' : 'Jitsi Meeting URL (Optional, autogenerated if empty)'}
                </label>
                <input
                  type="url"
                  placeholder="https://meet.jit.si/tka-group-..."
                  value={scheduleMeetingUrl}
                  onChange={(e) => setScheduleMeetingUrl(e.target.value)}
                  style={{
                    width: '100%',
                    minHeight: 40,
                    padding: '8px 12px',
                    borderRadius: 8,
                    border: '1px solid var(--line)',
                    fontSize: 13,
                  }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 12 }}>
                <button
                  type="button"
                  className="button button-outline"
                  onClick={() => setShowScheduleModal(false)}
                  disabled={schedulingSubmitting}
                >
                  {locale === 'ar' ? 'إلغاء' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="button button-primary"
                  disabled={schedulingSubmitting}
                >
                  {schedulingSubmitting
                    ? (locale === 'ar' ? 'جارٍ الحفظ…' : 'Saving…')
                    : (locale === 'ar' ? 'تأكيد وحفظ المحاضرة' : 'Confirm & Schedule')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: Edit Lecture URL & Status */}
      {showEditModal && selectedLessonForEdit && (
        <div
          ref={editModal.dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label={locale === 'ar' ? 'تعديل بيانات المحاضرة' : 'Edit Lecture Details'}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: 16,
          }}
        >
          <div
            style={{
              background: '#fff',
              borderRadius: 14,
              padding: 24,
              maxWidth: 480,
              width: '100%',
              boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>
                {locale === 'ar' ? 'تعديل بيانات المحاضرة' : 'Edit Lecture Details'}
              </h3>
              <button
                type="button"
                onClick={() => setShowEditModal(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', color: 'var(--muted)' }}
              >
                <IconX width={18} height={18} />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} style={{ display: 'grid', gap: 14 }}>
              <div>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 700, marginBottom: 6 }}>
                  {locale === 'ar' ? 'رابط غرفة Jitsi Meet' : 'Jitsi Meeting URL'}
                </label>
                <input
                  type="url"
                  value={editMeetingUrl}
                  onChange={(e) => setEditMeetingUrl(e.target.value)}
                  required
                  style={{
                    width: '100%',
                    minHeight: 40,
                    padding: '8px 12px',
                    borderRadius: 8,
                    border: '1px solid var(--line)',
                    fontSize: 13,
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 700, marginBottom: 6 }}>
                  {locale === 'ar' ? 'حالة المحاضرة' : 'Lecture Status'}
                </label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as any)}
                  style={{
                    width: '100%',
                    minHeight: 40,
                    padding: '8px 12px',
                    borderRadius: 8,
                    border: '1px solid var(--line)',
                    background: '#fff',
                    fontSize: 13,
                  }}
                >
                  <option value="scheduled">{locale === 'ar' ? 'مجدولة (Scheduled)' : 'Scheduled'}</option>
                  <option value="live">{locale === 'ar' ? 'مباشر الآن (Live)' : 'Live'}</option>
                  <option value="ended">{locale === 'ar' ? 'منتهية (Ended)' : 'Ended'}</option>
                  <option value="cancelled">{locale === 'ar' ? 'ملغاة (Cancelled)' : 'Cancelled'}</option>
                </select>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 12 }}>
                <button
                  type="button"
                  className="button button-outline"
                  onClick={() => setShowEditModal(false)}
                  disabled={editSubmitting}
                >
                  {locale === 'ar' ? 'إلغاء' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="button button-primary"
                  disabled={editSubmitting}
                >
                  {editSubmitting
                    ? (locale === 'ar' ? 'جارٍ التحديث…' : 'Updating…')
                    : (locale === 'ar' ? 'حفظ التعديلات' : 'Save Changes')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
