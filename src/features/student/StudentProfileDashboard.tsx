import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';
import { useLocale } from '../../i18n/locale';
import { supabase } from '../../lib/supabase/client';
import { devPreviewRole } from '../../lib/devPreview';
import { programmeLabel } from '../../lib/registrationFields';
import {
  translateEnrollmentStatus,
  translateAttendanceStatus,
  translateLessonStatus,
  translateCertificateStatus,
} from '../../i18n/status';
import type { CertificateLiveStatus } from '../../i18n/status';
import {
  IconLiveVideo,
  IconAssignment,
  IconCourse,
  IconCalendarClock,
  IconAcademicBadge,
  IconCheckCircle,
  IconBell,
  IconBan,
  IconHourglass,
  IconMail,
  IconAlertTriangle,
  IconSettings,
  IconCamera,
  IconX,
  IconLogout,
} from './icons';
import { AvatarEditModal, SettingsModal, readLocalAvatar } from './UserProfileModals';
import { AdmissionCompletionCard } from './AdmissionCompletionCard';
import './student-profile.css';

interface EnrolledCourse {
  id: string;
  title: string;
  /** The published course slug: it is what names the programme, in both languages. */
  slug: string | null;
  programTitle: string | null;
  mode: string;
  rawStatus: string;
  startedAt: string | null;
}

interface ScheduledLecture {
  id: string;
  num: number;
  title: string;
  groupCode: string;
  dateStr: string;
  timeStr: string;
  attendanceStatus: 'present' | 'absent' | 'excused' | 'upcoming';
  lessonStatus: 'scheduled' | 'live' | 'ended' | 'cancelled';
  meetingUrl: string | null;
  startsAt: string | null;
}

interface StudentNotification {
  id: string;
  notificationType: string;
  payload: Record<string, unknown>;
  deliveryStatus: string;
  createdAt: string;
}

export interface StudentCertificateLiveState {
  status: CertificateLiveStatus;
  certificateNumber?: string;
  issuedAt?: string;
  courseTitle?: string;
  score?: number;
  passingThreshold: number;
  approvedFinalAssessment: boolean;
  missingRequirements: string[];
}

const NOTIFICATION_TYPE_LABELS: Record<string, { ar: string; en: string }> = {
  lesson_live: { ar: 'انطلاق محاضرة مباشرة', en: 'Live lecture started' },
  lesson_scheduled: { ar: 'جدولة محاضرة جديدة', en: 'New lecture scheduled' },
  assessment_approved: { ar: 'اعتماد تقييم / درجة', en: 'Assessment approved' },
  attendance_approved: { ar: 'اعتماد كشف حضور', en: 'Attendance sheet approved' },
  financial_hold: { ar: 'تعليق مالي على الحساب', en: 'Financial hold placed' },
  certificate_issued: { ar: 'إصدار شهادة أكاديمية', en: 'Certificate issued' },
  admin_alert: { ar: 'تنبيه إداري من الأكاديمية', en: 'Administrative alert' },
};

function translateNotificationType(type: string, locale: string): string {
  const item = NOTIFICATION_TYPE_LABELS[type?.toLowerCase()];
  if (item) return locale === 'en' ? item.en : item.ar;
  return type || (locale === 'en' ? 'System notification' : 'إشعار من المنظومة');
}

function readNotificationMessage(payload: Record<string, unknown>, locale: string): string | null {
  const candidates = ['message', 'title', 'text', 'note'];
  for (const key of candidates) {
    const value = payload?.[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return null;
}

/**
 * Relative time until a lecture starts, for the "next lecture" reminder card.
 * Deliberately coarse (days/hours/minutes) so a 30s tick never flickers, and
 * phrased with the numeric style already used in the student workspace
 * ("3 ساعة" / "15 دقيقة") rather than Arabic dual/plural inflection.
 */
function formatStartsIn(targetMs: number, nowMs: number, isAr: boolean): string {
  const diff = targetMs - nowMs;
  if (diff <= 0) return isAr ? 'الآن' : 'now';

  const minutes = Math.ceil(diff / 60000);
  if (minutes < 1) return isAr ? 'أقل من دقيقة' : 'less than a minute';
  if (minutes < 60) return isAr ? `${minutes} دقيقة` : `${minutes} min`;

  const hours = Math.floor(minutes / 60);
  const restMinutes = minutes % 60;
  if (hours < 24) {
    if (restMinutes === 0) return isAr ? `${hours} ساعة` : `${hours} h`;
    return isAr ? `${hours} ساعة و${restMinutes} دقيقة` : `${hours} h ${restMinutes} min`;
  }

  const days = Math.floor(hours / 24);
  const restHours = hours % 24;
  if (restHours === 0) return isAr ? `${days} يوم` : `${days} d`;
  return isAr ? `${days} يوم و${restHours} ساعة` : `${days} d ${restHours} h`;
}

export function StudentProfileDashboard() {
  const { user } = useAuth();
  const { locale, dir, href, t } = useLocale();
  const isAr = locale === 'ar';

  useEffect(() => {
    let cancelled = false;
    if (!supabase || !user?.id) {
      setPhotoView('empty');
      return;
    }
    setPhotoView('loading');
    supabase.functions
      .invoke('student-photo', { body: { action: 'view', studentId: user.id } })
      .then(({ data, error }) => {
        if (cancelled) return;
        const url = (data as { url?: string } | null)?.url;
        if (!error && url) {
          setServerPhoto(url);
          setPhotoView('ready');
          return;
        }
        const status = (error as { context?: { status?: number } } | null)?.context?.status ?? 0;
        setPhotoView(status === 404 ? 'empty' : 'error');
      })
      .catch(() => {
        if (!cancelled) setPhotoView('error');
      });
    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  const [activeTab, setActiveTab] = useState<'lectures' | 'courses' | 'assignments' | 'achievements' | 'certificates'>('lectures');

  // Enrollment masthead data (real columns only)
  const [profileName, setProfileName] = useState<string>('');
  const [groupCode, setGroupCode] = useState<string>('');
  const [levelName, setLevelName] = useState<string>('');
  const [trackTitle, setTrackTitle] = useState<string>('');
  const [startedAt, setStartedAt] = useState<string | null>(null);
  const [financialHold, setFinancialHold] = useState<{ active: boolean; reasonCode?: string }>({ active: false });

  // Real academic ledger records
  const [courses, setCourses] = useState<EnrolledCourse[]>([]);
  // The programme the student is actually enrolled in, named the way the site
  // publishes it: the English page its English name, the Arabic page its Arabic
  // one. It used to be the word "Tech Makers" for every student in every
  // programme. With no enrolment there is nothing true to print, so the line
  // shows a dash like the other empty cells.
  const enrolmentProgramme = courses[0]
    ? programmeLabel(
        { slug: courses[0].slug ?? '', title: courses[0].title },
        locale,
      )
    : '';
  const [lectures, setLectures] = useState<ScheduledLecture[]>([]);
  const [notifications, setNotifications] = useState<StudentNotification[]>([]);
  const [dataLoading, setDataLoading] = useState<boolean>(true);

  // Ticking clock for the "next lecture" reminder. One interval for the whole
  // dashboard; a 30s tick is enough for a date/time countdown and costs nothing.
  const [clockNow, setClockNow] = useState<number>(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setClockNow(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  // Real counts (position strip)
  const [stats, setStats] = useState({
    coursesCount: 0 as number,
    assessmentsCount: 0 as number,
    attendancePresent: 0 as number,
    labHours: 0 as number | null,
  });

  // Certificate state machine (issued / ready / in progress — real DB states)
  const [certificateState, setCertificateState] = useState<StudentCertificateLiveState>({
    status: 'in_progress',
    passingThreshold: 75,
    approvedFinalAssessment: false,
    missingRequirements: [],
  });

  // UI surfaces
  const [notifOpen, setNotifOpen] = useState<boolean>(false);
  const [avatarOpen, setAvatarOpen] = useState<boolean>(false);
  // Presentation-only toggle for the collapsed student hero card data
  // (tablet & phone). Default closed — the card data is not always open.
  const [heroDetailsOpen, setHeroDetailsOpen] = useState<boolean>(false);
  const [avatarSrc, setAvatarSrc] = useState<string | null>(() => readLocalAvatar(user?.id));
  // The photo the academy holds, not just the one this browser remembers.
  // The function answers a short-lived signed link to the student for their own
  // record, and to nobody else. The answer carries no bucket or object key as a
  // field and this page never prints one, but the signed link's own path does
  // contain them, and the link stops working within a minute.
  const [serverPhoto, setServerPhoto] = useState<string | null>(null);
  const [photoView, setPhotoView] = useState<'loading' | 'ready' | 'empty' | 'error'>('loading');
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const notifPanelRef = useRef<HTMLDivElement | null>(null);
  const notifButtonRef = useRef<HTMLButtonElement | null>(null);
  const notifMobilePanelRef = useRef<HTMLDivElement | null>(null);
  const notifMobileButtonRef = useRef<HTMLButtonElement | null>(null);
  const [headerActionsEl, setHeaderActionsEl] = useState<HTMLElement | null>(null);

  useEffect(() => {
    setHeaderActionsEl(document.getElementById('header-mobile-actions'));
  }, []);

  // Live-join confirmation toast (opening the group Teams room is an outward action)
  const [liveJoinedMessage, setLiveJoinedMessage] = useState<string | null>(null);

  /**
   * Development preview dataset (synthetic, labelled on screen). It only runs
   * in a DEV build behind ?preview=student (src/lib/devPreview.ts) and fills
   * the same state hooks the live loader uses, so the page can be styled and
   * reviewed without a backend. None of these values reach any store.
   */
  function applyDevPreviewStudentData() {
    setProfileName(isAr ? 'طالب معاينة (تجريبي)' : 'Preview Student (Synthetic)');
    setGroupCode('GRP-DEV-01');
    setLevelName(isAr ? 'المستوى الأول' : 'Level One');
    setTrackTitle(isAr ? 'تكنو ماث (تجريبي)' : 'Techno Math (Synthetic)');
    setStartedAt(new Date().toISOString());
    setFinancialHold({ active: false });
    setCourses([
      {
        id: 'dev-course-1',
        title: isAr ? 'مقرر تجريبي: أساسيات البرمجة' : 'Synthetic course: programming basics',
        slug: 'techno-math',
        programTitle: isAr ? 'تكنو ماث (تجريبي)' : 'Techno Math (Synthetic)',
        mode: 'onsite',
        rawStatus: 'active',
        startedAt: new Date().toISOString(),
      },
      {
        id: 'dev-course-2',
        title: isAr ? 'مقرر تجريبي: الروبوت التربوي' : 'Synthetic course: educational robotics',
        slug: 'techno-math',
        programTitle: isAr ? 'تكنو ماث (تجريبي)' : 'Techno Math (Synthetic)',
        mode: 'onsite',
        rawStatus: 'active',
        startedAt: new Date().toISOString(),
      },
    ]);
    const previewNow = Date.now();
    const previewLiveStart = new Date(previewNow - 10 * 60 * 1000);
    const previewNextStart = new Date(previewNow + 3 * 60 * 60 * 1000);
    const previewPast = (days: number) => new Date(previewNow - days * 86400000);
    const previewDate = (d: Date) => d.toISOString().slice(0, 10);
    const previewTime = (d: Date) =>
      d.toLocaleTimeString(isAr ? 'ar-EG' : 'en-US', { hour: '2-digit', minute: '2-digit' });

    setLectures([
      {
        id: 'dev-lecture-0',
        num: 5,
        title: isAr ? 'محاضرة تجريبية: الدرس الخامس' : 'Synthetic lecture: lesson five',
        groupCode: 'GRP-DEV-01',
        dateStr: previewDate(previewNextStart),
        timeStr: previewTime(previewNextStart),
        attendanceStatus: 'upcoming',
        lessonStatus: 'scheduled',
        meetingUrl: null,
        startsAt: previewNextStart.toISOString(),
      },
      {
        id: 'dev-lecture-1',
        num: 4,
        title: isAr ? 'محاضرة تجريبية: الدرس الرابع' : 'Synthetic lecture: lesson four',
        groupCode: 'GRP-DEV-01',
        dateStr: previewDate(previewLiveStart),
        timeStr: previewTime(previewLiveStart),
        attendanceStatus: 'upcoming',
        lessonStatus: 'live',
        meetingUrl: null,
        startsAt: previewLiveStart.toISOString(),
      },
      {
        id: 'dev-lecture-2',
        num: 3,
        title: isAr ? 'محاضرة تجريبية: الدرس الثالث' : 'Synthetic lecture: lesson three',
        groupCode: 'GRP-DEV-01',
        dateStr: previewDate(previewPast(7)),
        timeStr: previewTime(previewPast(7)),
        attendanceStatus: 'present',
        lessonStatus: 'ended',
        meetingUrl: null,
        startsAt: previewPast(7).toISOString(),
      },
      {
        id: 'dev-lecture-3',
        num: 2,
        title: isAr ? 'محاضرة تجريبية: الدرس الثاني' : 'Synthetic lecture: lesson two',
        groupCode: 'GRP-DEV-01',
        dateStr: previewDate(previewPast(14)),
        timeStr: previewTime(previewPast(14)),
        attendanceStatus: 'absent',
        lessonStatus: 'ended',
        meetingUrl: null,
        startsAt: previewPast(14).toISOString(),
      },
    ]);
    setNotifications([
      {
        id: 'dev-notif-1',
        notificationType: 'lesson_scheduled',
        payload: { message: isAr ? 'إشعار تجريبي: جدولة محاضرة جديدة' : 'Synthetic notification: new lecture scheduled' },
        deliveryStatus: 'delivered',
        createdAt: new Date().toISOString(),
      },
    ]);
    setStats({
      coursesCount: 2,
      assessmentsCount: 5,
      attendancePresent: 3,
      labHours: 6,
    });
    setCertificateState({
      status: 'in_progress',
      passingThreshold: 75,
      approvedFinalAssessment: false,
      missingRequirements: isAr
        ? ['اعتماد التقييم النهائي', 'نسبة الحضور المطلوبة']
        : ['Final assessment approval', 'Required attendance rate'],
    });
    setDataLoading(false);
  }

  useEffect(() => {
    let cancelled = false;

    async function loadStudentData() {
      if (!supabase || !user) return;

      // Development preview: fill the clearly-labelled synthetic dataset and
      // skip the live queries entirely (nothing is sent to any backend).
      if (devPreviewRole()) {
        applyDevPreviewStudentData();
        return;
      }

      try {
        // 1. Profile masthead (display_name only — the only editable-safe column)
        const { data: profData } = await supabase
          .from('profiles')
          .select('display_name')
          .eq('id', user.id)
          .maybeSingle();

        if (!cancelled && profData?.display_name) {
          setProfileName(profData.display_name);
        }

        // 2. Enrollments with real program/course joins
        const { data: enrollData } = await supabase
          .from('enrollments')
          .select(
            'id, status, started_at, course:courses(id, title, slug, mode, program:programs(title))',
          )
          .eq('student_id', user.id);

        let enrollIds: string[] = [];
        if (!cancelled && enrollData && enrollData.length > 0) {
          enrollIds = enrollData.map((e: any) => e.id).filter(Boolean);
          setCourses(
            enrollData.map((e: any) => {
              const course = Array.isArray(e.course) ? e.course[0] : e.course;
              const program = Array.isArray(course?.program) ? course.program[0] : course?.program;
              return {
                id: e.id,
                title: course?.title ?? (isAr ? 'مقرر غير مسمى' : 'Unnamed Course'),
                slug: course?.slug ?? null,
                programTitle: program?.title ?? null,
                mode: course?.mode ?? '—',
                rawStatus: e.status ?? '—',
                startedAt: e.started_at ?? null,
              };
            }),
          );
          setStats((prev) => ({ ...prev, coursesCount: enrollData.length }));
          if (!startedAt && !cancelled) {
            const first = [...enrollData].find((e: any) => e.started_at);
            if (first?.started_at) setStartedAt(first.started_at);
          }
        }

        // 3. Financial holds (real records only)
        if (enrollIds.length > 0) {
          const { data: holdsData } = await supabase
            .from('financial_holds')
            .select('id, enrollment_id, reason_code, lifted_at')
            .in('enrollment_id', enrollIds)
            .is('lifted_at', null);

          if (!cancelled) {
            setFinancialHold(
              holdsData && holdsData.length > 0
                ? { active: true, reasonCode: holdsData[0]?.reason_code || undefined }
                : { active: false },
            );
          }
        }

        // 4. Group memberships → groups (real level/minutes data)
        const { data: memberRows } = await supabase
          .from('group_memberships')
          .select('id, group_id')
          .eq('student_id', user.id);

        const groupIds: string[] = memberRows?.map((m: any) => m.group_id).filter(Boolean) ?? [];
        let groupMinutesMap: Record<string, number> = {};
        if (!cancelled && groupIds.length > 0) {
          const { data: groupList } = await supabase
            .from('groups')
            .select('id, code, level_name, lesson_minutes, status')
            .in('id', groupIds);

          if (groupList && groupList.length > 0) {
            groupMinutesMap = Object.fromEntries(
              groupList.map((g: any) => [g.id, Number(g.lesson_minutes) || 0]),
            );
            if (!groupCode && groupList[0]?.code) setGroupCode(String(groupList[0].code));
            if (!levelName && groupList[0]?.level_name) setLevelName(String(groupList[0].level_name));
          }
        }

        // 5. Lessons for the student's groups (real schedule; title derived from
        //    group code + ordinal — lessons table exposes no subject column yet)
        if (groupIds.length > 0) {
          const meetingEntries = await Promise.all(
            groupIds.map(async (groupId) => {
              const { data } = await supabase!.rpc('get_group_meeting_link', { p_group_id: groupId });
              const row = Array.isArray(data) ? data[0] : data;
              return [groupId, row?.meeting_url ?? null] as const;
            }),
          );
          const groupMeetingUrlMap = Object.fromEntries(meetingEntries);

          const { data: lessonRows } = await supabase
            .from('lessons')
            .select('id, group_id, starts_at, status')
            .in('group_id', groupIds)
            .order('starts_at', { ascending: true });

          // 5b. Real attendance ledger
          const { data: attendanceRows } = await supabase
            .from('attendance_records')
            .select('id, lesson_id, group_id, status')
            .eq('student_id', user.id);

          const attendanceByLesson = new Map<string, string>();
          let presentCount = 0;
          let minutesSum = 0;
          (attendanceRows ?? []).forEach((a: any) => {
            if (a.lesson_id) attendanceByLesson.set(String(a.lesson_id), String(a.status ?? ''));
            if (a.group_id && String(a.status) === 'present') {
              presentCount += 1;
              minutesSum += groupMinutesMap[String(a.group_id)] || 0;
            }
          });

          if (!cancelled) {
            setStats((prev) => ({
              ...prev,
              attendancePresent: presentCount,
              labHours: presentCount > 0 ? Math.round((minutesSum / 60) * 10) / 10 : 0,
            }));
          }

          if (!cancelled && lessonRows && lessonRows.length > 0) {
            const groupCodeMap = new Map<string, string>();
            (memberRows ?? []).forEach((m: any) => groupCodeMap.set(String(m.group_id), '?'));
            const { data: codeList } = await supabase
              .from('groups')
              .select('id, code')
              .in('id', groupIds);
            (codeList ?? []).forEach((g: any) => groupCodeMap.set(String(g.id), String(g.code)));

            setLectures(
              lessonRows.map((l: any, idx: number) => {
                const d = l.starts_at ? new Date(l.starts_at) : null;
                const attStatus = attendanceByLesson.get(String(l.id));
                const mappedStatus: ScheduledLecture['attendanceStatus'] =
                  attStatus === 'present'
                    ? 'present'
                    : attStatus === 'absent'
                      ? 'absent'
                      : attStatus === 'excused'
                        ? 'excused'
                        : 'upcoming';
                const resolvedCode = groupCodeMap.get(String(l.group_id)) || groupCode;
                return {
                  id: l.id,
                  num: idx + 1,
                  title: isAr ? `محاضرة رقم ${idx + 1} — ${resolvedCode}` : `Lecture ${idx + 1} — ${resolvedCode}`,
                  groupCode: resolvedCode,
                  dateStr: d ? d.toISOString().split('T')[0] : '—',
                  timeStr: d ? d.toLocaleTimeString(isAr ? 'ar-EG' : 'en-US', { hour: '2-digit', minute: '2-digit' }) : '—',
                  attendanceStatus: mappedStatus,
                  lessonStatus: (l.status || 'scheduled') as ScheduledLecture['lessonStatus'],
                  // Group-level Teams link (get_group_meeting_link). The join
                  // control stays gated on the trainer setting the lesson to
                  // 'live'; the link alone never unlocks the room.
                  meetingUrl: groupMeetingUrlMap[String(l.group_id)] ?? null,
                  startsAt: l.starts_at ?? null,
                };
              }),
            );
          }
        }

        // 6. Assessment ledger (real rows; RLS-scoped to the student)
        const { data: assessData } = await supabase
          .from('assessments')
          .select('id, score, is_final, approved_at, enrollment:enrollments!assessments_enrollment_id_fkey(id, course:courses(id, title))')
          .eq('student_id', user.id);

        // 7. Certificates ledger (RLS: rows visible only for issued documents)
        const { data: certData } = await supabase
          .from('certificates')
          .select('id, certificate_number, issued_at, qualifying_assessment_score, course:courses(title)')
          .eq('student_id', user.id);

        if (!cancelled) {
          const approvedAssessments = (assessData ?? []).filter((a: any) => a.approved_at !== null);
          setStats((prev) => ({ ...prev, assessmentsCount: approvedAssessments.length }));

          if (certData && certData.length > 0) {
            // State 1: Issued certificate
            const c = certData[0] as any;
            const certCourse = Array.isArray(c.course) ? c.course[0] : c.course;
            setCertificateState({
              status: 'issued',
              certificateNumber: c.certificate_number,
              issuedAt: c.issued_at,
              courseTitle: certCourse?.title || undefined,
              score: c.qualifying_assessment_score ? Number(c.qualifying_assessment_score) : undefined,
              passingThreshold: 75,
              approvedFinalAssessment: true,
              missingRequirements: [],
            });
          } else {
            // State 2/3: ready vs in progress, derived from real assessment records
            const qualifying = (assessData ?? []).find(
              (a: any) => a.is_final === true && a.approved_at !== null && Number(a.score) >= 75,
            ) as any;

            if (qualifying) {
              const qEnroll = Array.isArray(qualifying.enrollment) ? qualifying.enrollment[0] : qualifying.enrollment;
              const qCourse = Array.isArray(qEnroll?.course) ? qEnroll.course[0] : qEnroll?.course;
              setCertificateState({
                status: 'ready',
                courseTitle: qCourse?.title || undefined,
                score: Number(qualifying.score),
                passingThreshold: 75,
                approvedFinalAssessment: true,
                missingRequirements: [],
              });
            } else {
              const highest = ((assessData ?? []) as any[]).sort((a, b) => Number(b.score) - Number(a.score))[0];
              const missing: string[] = [];

              if (!assessData || assessData.length === 0) {
                missing.push(isAr ? 'رصد تقييم مرحلي أو نهائي من المدرب' : 'Have a midterm or final assessment recorded by the trainer');
              } else {
                const hasFinal = assessData.some((a: any) => a.is_final === true);
                const hasApproved = assessData.some((a: any) => a.approved_at !== null);
                const highestScore = Math.max(...assessData.map((a: any) => Number(a.score) || 0));
                if (!hasFinal) missing.push(isAr ? 'التقدم للتقييم النهائي للمقرر' : 'Complete the final course assessment');
                if (!hasApproved) missing.push(isAr ? 'اعتماد الدرجات رسمياً من المدرب' : 'Official trainer approval of scores');
                if (highestScore < 75) missing.push(isAr ? `تحقيق عتبة 75% — أعلى درجة مسجلة ${highestScore}%` : `Reach the 75% threshold — top recorded score is ${highestScore}%`);
              }

              const hEnroll = Array.isArray(highest?.enrollment) ? highest.enrollment[0] : highest?.enrollment;
              const hCourse = Array.isArray(hEnroll?.course) ? hEnroll.course[0] : hEnroll?.course;

              setCertificateState({
                status: 'in_progress',
                courseTitle: hCourse?.title || undefined,
                score: highest ? Number(highest.score) : undefined,
                passingThreshold: 75,
                approvedFinalAssessment: false,
                missingRequirements: missing,
              });
            }
          }
        }

        // 8. Notifications ledger (real rows for the signed-in student)
        const { data: notifRows } = await supabase
          .from('notifications')
          .select('id, notification_type, payload, delivery_status, created_at')
          .eq('recipient_id', user.id)
          .order('created_at', { ascending: false })
          .limit(20);

        if (!cancelled) {
          setNotifications(
            (notifRows ?? []).map((n: any) => ({
              id: n.id,
              notificationType: n.notification_type ?? '',
              payload: (n.payload ?? {}) as Record<string, unknown>,
              deliveryStatus: String(n.delivery_status ?? 'queued'),
              createdAt: n.created_at,
            })),
          );
        }
      } catch (err) {
        console.warn('Student profile live data fetch handled gracefully:', err);
      } finally {
        if (!cancelled) setDataLoading(false);
      }
    }

    loadStudentData();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabase, user, isAr]);

  // Close the notifications drawer on outside click / Escape
  useEffect(() => {
    if (!notifOpen) return;

    function onDocClick(e: MouseEvent) {
      const target = e.target as Node;
      const insideDesktop =
        (notifPanelRef.current && notifPanelRef.current.contains(target)) ||
        (notifButtonRef.current && notifButtonRef.current.contains(target));
      const insideMobile =
        (notifMobilePanelRef.current && notifMobilePanelRef.current.contains(target)) ||
        (notifMobileButtonRef.current && notifMobileButtonRef.current.contains(target));

      if (!insideDesktop && !insideMobile) {
        setNotifOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setNotifOpen(false);
    }

    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [notifOpen]);

  const activeLiveLecture = lectures.find((l) => l.lessonStatus === 'live' && Boolean(l.meetingUrl));

  // Next scheduled lecture for the reminder card. Derived from the same lesson
  // rows already loaded (no extra query, no scheduler): the earliest scheduled
  // lecture whose start time is still ahead. A live lecture is not repeated
  // here because the live dock above already carries the join action.
  const nextLecture =
    lectures
      .filter(
        (l) =>
          l.startsAt &&
          l.lessonStatus === 'scheduled' &&
          new Date(l.startsAt).getTime() > clockNow,
      )
      .sort((a, b) => new Date(a.startsAt as string).getTime() - new Date(b.startsAt as string).getTime())[0] ??
    null;

  const handleJoinLive = (lecture?: ScheduledLecture) => {
    if (financialHold.active) return;
    const targetUrl = lecture?.meetingUrl || activeLiveLecture?.meetingUrl;
    if (!targetUrl) return;
    setLiveJoinedMessage(
      isAr
        ? `جاري فتح القاعة الافتراضية المعتمدة للمحاضرة: ${lecture?.title ?? activeLiveLecture?.title} (Microsoft Teams).`
        : `Opening the approved virtual classroom for: ${lecture?.title ?? activeLiveLecture?.title} (Microsoft Teams).`,
    );
    window.open(targetUrl, '_blank', 'noopener,noreferrer');
  };

  // Deterministic enrollment code derived from the profile UUID (display only;
  // documented in 20-agent-execution-ledger.md — no dedicated column exists yet)
  const academicCode = user
    ? `TKA-${new Date().getFullYear()}-STU-${user.id.replace(/-/g, '').slice(0, 8).toUpperCase()}`
    : '—';

  const avatarInitials = profileName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0])
    .join('');

  const fmtDate = (iso: string | null) =>
    iso ? new Date(iso).toLocaleDateString(isAr ? 'ar-EG' : 'en-US') : '—';

  return (
    <div className="student-profile-dashboard role-workspace" dir={dir} lang={locale}>
      {devPreviewRole() && (
        <p className="dev-preview-banner" role="status">
          {isAr
            ? 'وضع المعاينة للتطوير — البيانات أدناه اصطناعية للعمل على الواجهة فقط، وليست بيانات حقيقية.'
            : 'Development preview — the data below is synthetic for interface work only, not real.'}
        </p>
      )}
      {/* ------------------------------------------------------------------
          1. HERO BANNER: Pure blue .page-banner with student identity
          organized cleanly on the blue background — no eyebrow, no redundant
          title placeholder, no border/frame, clean language alignment.
          ------------------------------------------------------------------ */}
      <section className="page-banner role-banner student-hero-banner">
        <div className="wrap">
          <div className="sp-hero-user-row">
            {/* Avatar + Identity info */}
            <div className="sp-hero-identity">
              <div className="sp-hero-avatar">
                {serverPhoto || avatarSrc ? (
                  <img
                    className="sp-hero-avatar-img"
                    src={serverPhoto ?? avatarSrc ?? ''}
                    alt={profileName || (isAr ? 'الصورة الشخصية' : 'Profile photo')}
                  />
                ) : (
                  <span className="sp-hero-avatar-fill" aria-hidden="true" />
                )}
                <span className="sp-hero-avatar-initials" style={serverPhoto || avatarSrc ? { display: 'none' } : undefined}>
                  {avatarInitials || (isAr ? 'ط' : 'S')}
                </span>
                <span className="sp-hero-avatar-state" title={isAr ? 'حساب منتظم مفعّل' : 'Regular active account'} />
                <button
                  type="button"
                  className="sp-hero-avatar-edit"
                  onClick={() => setAvatarOpen(true)}
                  aria-haspopup="dialog"
                  aria-label={isAr ? 'تغيير الصورة الشخصية' : 'Edit Profile Photo'}
                  title={isAr ? 'تغيير الصورة الشخصية' : 'Edit Profile Photo'}
                >
                  <IconCamera width="15" height="15" />
                </button>
              </div>

              <div className="sp-hero-identity-info">
                {/* The photo the academy holds, and what the card says when there is
                    none or it cannot be read. The link it uses is short-lived and
                    only ever handed to the student for their own record. */}
                {photoView !== 'ready' && (
                  <p className="sp-hero-desc" role="status">
                    {photoView === 'loading'
                      ? isAr ? 'جارٍ تحميل الصورة…' : 'Loading the photo…'
                      : photoView === 'empty'
                        ? isAr ? 'مفيش صورة محفوظة لسه.' : 'No photo is saved yet.'
                        : isAr ? 'مش قادرين نحمّل الصورة دلوقتي.' : 'The photo could not be loaded right now.'}
                  </p>
                )}
                <div className="sp-hero-name-row">
                  <h1 id="role-page-title" className="sp-hero-student-name">
                    {profileName || (isAr ? 'طالب: TKA مصر' : 'TKA Student')}
                  </h1>
                  <span className="sp-hero-role-pill">
                    {isAr ? 'طالب مقيد' : 'Enrolled Student'}
                  </span>
                  {/* Collapsed-layout toggle (<=900px only; hidden on desktop by CSS):
                      a chevron arrow BESIDE the student name (owner refinement)
                      that opens/closes the card data. Presentation-only state. */}
                  <button
                    type="button"
                    className={`sp-hero-details-toggle${heroDetailsOpen ? ' open' : ''}`}
                    aria-expanded={heroDetailsOpen}
                    aria-controls="sp-hero-card-data"
                    aria-label={isAr ? 'بيانات البطاقة' : 'Card details'}
                    title={isAr ? 'بيانات البطاقة' : 'Card details'}
                    onClick={() => setHeroDetailsOpen((open) => !open)}
                  >
                    <span className="sp-hero-arrow" aria-hidden="true" />
                  </button>
                </div>

                <div
                  className={`sp-hero-meta-bar sp-hero-details${heroDetailsOpen ? ' open' : ''}`}
                  id="sp-hero-card-data"
                >
                  <div className="sp-hero-meta-item">
                    <span className="sp-hero-meta-label">{isAr ? 'الرقم الأكاديمي:' : 'Academic ID:'}</span>
                    <span className="sp-hero-meta-val sp-hero-doc-tag" dir="ltr">{academicCode}</span>
                  </div>

                  <span className="sp-hero-meta-dot" aria-hidden="true">•</span>

                  <div className="sp-hero-meta-item">
                    <span className="sp-hero-meta-label">{isAr ? 'حالة القيد:' : 'Status:'}</span>
                    <span className="sp-hero-meta-val sp-hero-status-val">
                      <span className="sp-hero-status-dot" aria-hidden="true" />
                      {courses[0]?.rawStatus
                        ? translateEnrollmentStatus(courses[0].rawStatus, locale)
                        : (isAr ? 'منتظم / نشط' : 'Active')}
                    </span>
                  </div>

                  <span className="sp-hero-meta-dot" aria-hidden="true">•</span>

                  <div className="sp-hero-meta-item">
                    <span className="sp-hero-meta-label">{isAr ? 'المجموعة:' : 'Group:'}</span>
                    <span className="sp-hero-meta-val">
                      <span>{enrolmentProgramme || '—'}</span>
                      {groupCode && (
                        <span dir="ltr">{` (${groupCode})`}</span>
                      )}
                      {levelName && (
                        <span className="sp-hero-level-chip">
                          {isAr ? `المستوى ${levelName}` : `Level ${levelName}`}
                        </span>
                      )}
                    </span>
                  </div>

                  {user?.email && (
                    <>
                      <span className="sp-hero-meta-dot" aria-hidden="true">•</span>
                      <div className="sp-hero-meta-item">
                        <span className="sp-hero-meta-label">{isAr ? 'البريد:' : 'Email:'}</span>
                        <span className="sp-hero-meta-val sp-hero-inline-mail" dir="ltr">
                          <IconMail width="13" height="13" />
                          <span>{user.email}</span>
                        </span>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Utility actions */}
            <div className="sp-hero-utility">
              <div className="sp-hero-util-bar">
                <button
                  type="button"
                  className="sp-hero-util-btn"
                  onClick={() => setNotifOpen((open) => !open)}
                  aria-expanded={notifOpen}
                  aria-haspopup="dialog"
                  aria-label={isAr ? 'سجل الإشعارات' : 'Notifications Log'}
                  ref={notifButtonRef}
                >
                  <IconBell width="16" height="16" />
                  <span>{isAr ? 'الإشعارات' : 'Alerts'}</span>
                  {notifications.length > 0 && (
                    <span className="sp-hero-util-count">{notifications.length}</span>
                  )}
                </button>

                <button
                  type="button"
                  className="sp-hero-util-btn"
                  onClick={() => { setSettingsOpen(true); setNotifOpen(false); }}
                  aria-haspopup="dialog"
                  aria-label={isAr ? 'إعدادات الحساب النشط' : 'Account Settings'}
                >
                  <IconSettings width="16" height="16" />
                  <span>{isAr ? 'الإعدادات' : 'Settings'}</span>
                </button>
              </div>

              {notifOpen && (
                <div
                  className="sp-notifications-panel"
                  role="dialog"
                  aria-label={isAr ? 'سجل الإشعارات' : 'Notifications Log'}
                  ref={notifPanelRef}
                >
                  <div className="sp-notifications-head">
                    <h4>{isAr ? 'سجل الإشعارات الرسمي' : 'Official Notifications Log'}</h4>
                    <button
                      type="button"
                      className="sp-modal-close"
                      onClick={() => setNotifOpen(false)}
                      aria-label={isAr ? 'إغلاق سجل الإشعارات' : 'Close notifications'}
                    >
                      <IconX width="16" height="16" />
                    </button>
                  </div>
                  <div className="sp-notifications-list">
                    {notifications.length === 0 ? (
                      <p className="sp-records-empty">
                        {isAr
                          ? 'لا توجد إشعارات مسجلة لحسابك حتى الآن.'
                          : 'No notifications logged yet.'}
                      </p>
                    ) : (
                      notifications.map((n) => {
                        const message = readNotificationMessage(n.payload, locale);
                        return (
                          <article className="sp-notification-item" key={n.id}>
                            <span className="sp-notification-type">
                              {translateNotificationType(n.notificationType, locale)}
                            </span>
                            {message && <span className="sp-notification-msg">{message}</span>}
                            <span className="sp-notification-date">
                              {fmtDate(n.createdAt)}
                              {' • '}
                              {n.deliveryStatus === 'sent'
                                ? (isAr ? 'تم التسليم' : 'Delivered')
                                : n.deliveryStatus === 'failed'
                                  ? (isAr ? 'فشل التسليم' : 'Delivery failed')
                                  : (isAr ? 'بانتظار التسليم' : 'Queued')}
                            </span>
                          </article>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------
          2. WORKSPACE CONTENT: Notice, holds, live lectures dock, stats & tabs
          ------------------------------------------------------------------ */}
      <div className="wrap role-content student-workspace-content">
        <div className="role-demo-notice" role="note" style={{ marginBottom: 20 }}>
          <strong>{isAr ? 'بيانات حية موصولة' : 'Live Connected Data'}</strong>
          <span>
            {isAr
              ? 'هذه المساحة موصولة بقاعدة بيانات المنصة. جميع المقررات، الحضور، التقييمات، والشهادات مسجلة ومعتمدة رسمياً.'
              : 'This workspace is connected to the live platform database. All courses, attendance, assessments, and certificates are officially recorded.'}
          </span>
        </div>

        {/* POST-APPROVAL STEP: the national ID and the photo, in one card.
            Renders nothing unless an approved application exists for this
            student, so it disappears once the two are in. */}
        <AdmissionCompletionCard />

        {/* FINANCIAL HOLD BANNER (real financial_holds records) */}
        {financialHold.active && (
          <section className="sp-financial-hold-banner" role="alert" style={{ marginBottom: 24 }}>
            <span className="sp-fhb-icon">
              <IconAlertTriangle width="22" height="22" />
            </span>
            <div className="sp-fhb-content">
              <h4>{isAr ? 'تنبيه إداري ومالي: يوجد تعليق مالي نشط على الحساب' : 'Administrative & Financial Hold Notice'}</h4>
              <p>
                {isAr
                  ? `تم تقييد الوصول لقاعات البث التفاعلي في هذا الإصدار لوجود مستحقات معلقة. راجع إدارة الشؤون المالية لتسوية الحساب واستئناف الوصول — لا توجد قناة دفع رقمية منشورة حالياً في التطبيق.`
                  : `Live classroom access is restricted due to suspended dues. Contact the finance department to settle the account; no digital payment channel is provisioned in-app.`}
              </p>
            </div>
          </section>
        )}

      {/* Keeps the outline valid before the lecture heading below. */}
      <h2 className="sp-sr-only">{isAr ? 'ملخص الطالب والمحاضرات' : 'Student summary and lectures'}</h2>

      {/* ------------------------------------------------------------------
          1b. NEXT LECTURE REMINDER — in-app only. Derived from the lesson
          rows already loaded; no reminder is sent by email/WhatsApp/push
          because no scheduler is connected yet.
          ------------------------------------------------------------------ */}
      {nextLecture && (
        <section
          className="sp-next-lecture"
          aria-label={isAr ? 'المحاضرة القادمة' : 'Next lecture'}
        >
          <span className="sp-next-lecture-icon" aria-hidden="true">
            <IconCalendarClock width="22" height="22" />
          </span>
          <div className="sp-next-lecture-body">
            <p className="sp-next-lecture-eyebrow">{isAr ? 'المحاضرة القادمة' : 'Next lecture'}</p>
            <h3 className="sp-next-lecture-title">{nextLecture.title}</h3>
            <p className="sp-next-lecture-meta">
              {nextLecture.dateStr} — {nextLecture.timeStr}
              {' • '}
              <span className="sp-doc-tag">{nextLecture.groupCode}</span>
            </p>
            <p className="sp-next-lecture-hint">
              {nextLecture.meetingUrl
                ? isAr
                  ? 'يفتح زر الدخول عند تفعيل المدرب للقاعة، لا قبل ذلك.'
                  : 'The join button unlocks when the trainer activates the room.'
                : isAr
                  ? 'لم يُضف رابط القاعة لهذه المجموعة بعد؛ يضيفه المدرب بنفسه.'
                  : 'No room link has been added for this group yet; the trainer adds it.'}
            </p>
          </div>
          <div className="sp-next-lecture-countdown">
            <span className="sp-next-lecture-countdown-label">{isAr ? 'تبدأ بعد' : 'Starts in'}</span>
            <strong className="sp-next-lecture-countdown-value">
              {formatStartsIn(new Date(nextLecture.startsAt as string).getTime(), clockNow, isAr)}
            </strong>
          </div>
        </section>
      )}

      {/* ------------------------------------------------------------------
          2. LIVE CLASSROOM DOCK — rendered only when a lesson is truly live
          ------------------------------------------------------------------ */}
      {activeLiveLecture && (
        <section
          className="sp-live-dock"
          role="status"
          aria-label={isAr ? 'محاضرة جارية الآن' : 'Live lecture in progress'}
          style={{ marginTop: 20 }}
        >
          <div className="sp-live-dock-main">
            <span className="sp-live-dot" aria-hidden="true" />
            <div>
              <h3 className="sp-live-dock-title">
                {isAr ? 'المحاضرة الحالية جارية الآن: ' : 'Current lecture is live: '}
                {activeLiveLecture.title}
              </h3>
              <p className="sp-live-dock-sub">
                {isAr ? 'القاعة الافتراضية مُفعّلة من المدرب المشرف — الدخول متاح فورياً لطلاب المجموعة.' : 'The virtual room is active by the supervising trainer — group students may join immediately.'}
              </p>
            </div>
          </div>
          {financialHold.active ? (
            <button type="button" className="sp-btn-join sp-btn-hold" disabled>
              <IconBan width="14" height="14" />
              <span>{isAr ? 'الدخول مقيد (تعليق مالي)' : 'Access Restricted'}</span>
            </button>
          ) : (
            <button
              type="button"
              className="sp-btn-join is-success"
              onClick={() => handleJoinLive(activeLiveLecture)}
            >
              <IconLiveVideo width="14" height="14" />
              <span>{isAr ? 'دخول القاعة الافتراضية' : 'Enter Virtual Classroom'}</span>
            </button>
          )}
        </section>
      )}

      {/* ------------------------------------------------------------------
          3. ACADEMIC POSITION STRIP (divider-structured, real DB counts)
          ------------------------------------------------------------------ */}
      <section
        className="sp-position-strip"
        aria-label={isAr ? 'ملخص الموقف الأكاديمي' : 'Academic Summary'}
        style={{ marginTop: 20 }}
      >
        <div className="sp-position-item">
          <p className="sp-position-label">{isAr ? 'المقررات المسجلة' : 'Enrolled Courses'}</p>
          <span className="sp-position-value is-accent">{stats.coursesCount}</span>
          <p className="sp-position-note">{isAr ? 'تسجيلات معتمدة' : 'Approved enrollments'}</p>
        </div>
        <div className="sp-position-item">
          <p className="sp-position-label">{isAr ? 'التقييمات المعتمدة' : 'Approved Assessments'}</p>
          <span className="sp-position-value is-accent">{stats.assessmentsCount}</span>
          <p className="sp-position-note">{isAr ? 'نتائج اعتمدها المدرب' : 'Trainer-approved results'}</p>
        </div>
        <div className="sp-position-item">
          <p className="sp-position-label">{isAr ? 'الحضور الموثق' : 'Documented Attendance'}</p>
          <span className="sp-position-value is-accent">{stats.attendancePresent}</span>
          <p className="sp-position-note">
            {stats.labHours ? (isAr ? `${stats.labHours} ساعة تدريب معملي` : `${stats.labHours} lab hours`) : (isAr ? 'سجل سجلات الحضور المكتملة' : 'From official attendance records')}
          </p>
        </div>
        <div className="sp-position-item">
          <p className="sp-position-label">{isAr ? 'حالة الشهادة الأكاديمية' : 'Certificate Status'}</p>
          <span className={`sp-position-value ${certificateState.status === 'issued' ? 'is-accent' : ''}`}>
            {translateCertificateStatus(certificateState.status, locale)}
          </span>
          <p className="sp-position-note">{isAr ? 'عتبة الاستحقاق: 75%' : 'Eligibility threshold: 75%'}</p>
        </div>
      </section>

      {/* ------------------------------------------------------------------
          4. ACADEMIC RECORDS: Tabs on desktop, dropdown on mobile/tablet
          ------------------------------------------------------------------ */}
      <section className="sp-records" style={{ marginTop: 20 }} aria-label={isAr ? 'مركز السجلات الأكاديمية' : 'Academic Records Center'}>
        <h2 className="sp-sr-only">{isAr ? 'السجلات الأكاديمية للطالب' : 'Student academic records'}</h2>

        {/* Desktop tabs */}
        <div className="sp-tabs-nav sp-tabs-desktop-only" role="tablist" aria-label={isAr ? 'سجلات الطالب' : 'Student Records'}>
          <button
            type="button"
            role="tab"
            id="tab-lectures"
            aria-selected={activeTab === 'lectures'}
            aria-controls="panel-lectures"
            className={`sp-tab-button ${activeTab === 'lectures' ? 'active' : ''}`}
            onClick={() => setActiveTab('lectures')}
          >
            <IconCalendarClock width="16" height="16" />
            <span>{isAr ? 'جدول المحاضرات' : 'Lectures'}</span>
          </button>
          <button
            type="button"
            role="tab"
            id="tab-courses"
            aria-selected={activeTab === 'courses'}
            aria-controls="panel-courses"
            className={`sp-tab-button ${activeTab === 'courses' ? 'active' : ''}`}
            onClick={() => setActiveTab('courses')}
          >
            <IconCourse width="16" height="16" />
            <span>{isAr ? 'المقررات' : 'Courses'}</span>
          </button>
          <button
            type="button"
            role="tab"
            id="tab-assignments"
            aria-selected={activeTab === 'assignments'}
            aria-controls="panel-assignments"
            className={`sp-tab-button ${activeTab === 'assignments' ? 'active' : ''}`}
            onClick={() => setActiveTab('assignments')}
          >
            <IconAssignment width="16" height="16" />
            <span>{isAr ? 'سجل المهام' : 'Assignments'}</span>
          </button>
          <button
            type="button"
            role="tab"
            id="tab-achievements"
            aria-selected={activeTab === 'achievements'}
            aria-controls="panel-achievements"
            className={`sp-tab-button ${activeTab === 'achievements' ? 'active' : ''}`}
            onClick={() => setActiveTab('achievements')}
          >
            <IconCourse width="16" height="16" />
            <span>{isAr ? 'سجل الإنجازات' : 'Achievements'}</span>
          </button>
          <button
            type="button"
            role="tab"
            id="tab-certificates"
            aria-selected={activeTab === 'certificates'}
            aria-controls="panel-certificates"
            className={`sp-tab-button ${activeTab === 'certificates' ? 'active' : ''}`}
            onClick={() => setActiveTab('certificates')}
          >
            <IconAcademicBadge width="16" height="16" />
            <span>{isAr ? 'سجل الشهادات' : 'Certificates'}</span>
          </button>
        </div>

        {/* Mobile/tablet dropdown navigation */}
        <div className="sp-tabs-dropdown sp-tabs-mobile-only" style={{ marginBottom: 16 }}>
          <label className="sp-dropdown-label" htmlFor="sp-record-nav">
            {isAr ? 'اختر السجل الأكاديمي:' : 'Select academic record:'}
          </label>
          <select
            id="sp-record-nav"
            className="sp-dropdown-select"
            value={activeTab}
            onChange={(e) => setActiveTab(e.target.value as typeof activeTab)}
            aria-label={isAr ? 'اختيار السجل الأكاديمي' : 'Select academic record'}
          >
            <option value="lectures">{isAr ? 'جدول المحاضرات' : 'Lectures'}</option>
            <option value="courses">{isAr ? 'المقررات' : 'Courses'}</option>
            <option value="assignments">{isAr ? 'سجل المهام' : 'Assignments'}</option>
            <option value="achievements">{isAr ? 'سجل الإنجازات' : 'Achievements'}</option>
            <option value="certificates">{isAr ? 'سجل الشهادات' : 'Certificates'}</option>
          </select>
        </div>

        {/* Tab 1: Lectures ledger */}
        {activeTab === 'lectures' && (
          <section id="panel-lectures" role="tabpanel" aria-labelledby="tab-lectures" className="sp-tab-content-card">
            <div className="sp-tab-header">
              <h3 className="sp-tab-title">{isAr ? 'جدول المحاضرات وسجل الحضور' : 'Lecture Schedule & Attendance Ledger'}</h3>
              <p className="sp-tab-desc">
                {isAr
                  ? 'مواعيد الجلسات الموصلة من قاعدة البيانات وحالة الحضور الرسمية المعتمدة من المدرب.'
                  : 'Session times and official attendance statuses recorded by the trainer.'}
              </p>
            </div>

            <div className="sp-table-scroll">
              <table className="sp-data-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>{isAr ? 'المحاضرة' : 'Lecture'}</th>
                    <th>{isAr ? 'المجموعة' : 'Group'}</th>
                    <th>{isAr ? 'الموعد' : 'Date & Time'}</th>
                    <th>{isAr ? 'حالة الجلسة' : 'Session Status'}</th>
                    <th>{isAr ? 'الحضور' : 'Attendance'}</th>
                    <th>{isAr ? 'القاعة الافتراضية' : 'Virtual Room'}</th>
                  </tr>
                </thead>
                <tbody>
                  {lectures.length === 0 && (
                    <tr>
                      <td colSpan={7}>
                        {isAr ? 'لا توجد محاضرات مجدولة لمجموعاتك المسجلة في قاعدة البيانات حتى الآن.' : 'No lectures are scheduled for your groups in the database yet.'}
                      </td>
                    </tr>
                  )}
                  {lectures.map((lec) => (
                    <tr key={lec.id}>
                      <td><strong>{lec.num}</strong></td>
                      <td>{lec.title}</td>
                      <td><span className="sp-doc-tag">{lec.groupCode}</span></td>
                      <td>{lec.dateStr} — {lec.timeStr}</td>
                      <td>
                        <span className={`sp-status-chip ${lec.lessonStatus === 'live' ? 'sp-status-upcoming' : 'sp-status-neutral'}`}>
                          {translateLessonStatus(lec.lessonStatus, locale)}
                        </span>
                      </td>
                      <td>
                        {lec.attendanceStatus === 'present' ? (
                          <span className="sp-status-chip sp-status-present">
                            <IconCheckCircle width="13" height="13" />
                            {translateAttendanceStatus('present', locale)}
                          </span>
                        ) : lec.attendanceStatus === 'absent' ? (
                          <span className="sp-status-chip sp-status-absent">
                            {translateAttendanceStatus('absent', locale)}
                          </span>
                        ) : lec.attendanceStatus === 'excused' ? (
                          <span className="sp-status-chip sp-status-neutral">
                            {translateAttendanceStatus('excused', locale)}
                          </span>
                        ) : (
                          <span className="sp-status-chip sp-status-upcoming">
                            {isAr ? 'قادمة' : 'Upcoming'}
                          </span>
                        )}
                      </td>
                      <td>
                        {financialHold.active ? (
                          <button type="button" className="sp-btn-join sp-btn-hold" disabled>
                            <IconBan width="13" height="13" />
                            <span>{isAr ? 'مقيد مالياً' : 'Restricted'}</span>
                          </button>
                        ) : lec.lessonStatus === 'live' && lec.meetingUrl ? (
                          <button type="button" className="sp-btn-join is-success" onClick={() => handleJoinLive(lec)}>
                            <IconLiveVideo width="13" height="13" />
                            <span>{isAr ? 'دخول الغرفة' : 'Join Room'}</span>
                          </button>
                        ) : lec.lessonStatus === 'scheduled' && lec.meetingUrl ? (
                          <button
                            type="button"
                            className="sp-btn-join"
                            disabled
                            title={isAr ? 'لا يمكن للطالب الدخول قبل تفعيل القاعة من المدرب المشرف.' : 'Student entry unlocks once the supervising trainer activates the room.'}
                          >
                            <IconHourglass width="13" height="13" />
                            <span>{isAr ? 'بانتظار التفعيل' : 'Awaiting Activation'}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="sp-btn-join"
                            disabled
                            title={isAr ? 'لا توجد قاعة مؤهلة لهذا التسجيل الزمني.' : 'No virtual room is provisioned for this record.'}
                          >
                            <span>{isAr ? 'غير متاح' : 'N/A'}</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile responsive cards (<= 700px) */}
            <div className="sp-lecture-mobile-cards">
              {lectures.length === 0 && (
                <div className="sp-empty-ledger">
                  {isAr
                    ? 'لا توجد محاضرات مجدولة لمجموعاتك المسجلة في قاعدة البيانات حتى الآن.'
                    : 'No lectures are scheduled for your groups in the database yet.'}
                </div>
              )}
              {lectures.map((lec) => (
                <article className="sp-lecture-mobile-row" key={`m-${lec.id}`}>
                  <div className="sp-data-table" style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: 13 }}>
                    <div>
                      <strong className="sp-doc-tag">#{lec.num}</strong> — {lec.title}
                    </div>
                    <div style={{ color: 'var(--muted)', fontSize: 12 }}>
                      {isAr ? 'المجموعة' : 'Group'}: <span className="sp-doc-tag">{lec.groupCode}</span>
                    </div>
                    <div style={{ fontSize: 12 }}>{lec.dateStr} — {lec.timeStr}</div>
                    <div style={{ fontSize: 12 }}>{translateLessonStatus(lec.lessonStatus, locale)}</div>
                    <div>
                      {lec.attendanceStatus === 'present' ? (
                        <span className="sp-status-chip sp-status-present">{translateAttendanceStatus('present', locale)}</span>
                      ) : lec.attendanceStatus === 'absent' ? (
                        <span className="sp-status-chip sp-status-absent">{translateAttendanceStatus('absent', locale)}</span>
                      ) : lec.attendanceStatus === 'excused' ? (
                        <span className="sp-status-chip sp-status-neutral">{translateAttendanceStatus('excused', locale)}</span>
                      ) : (
                        <span className="sp-status-chip sp-status-upcoming">{isAr ? 'قادمة' : 'Upcoming'}</span>
                      )}
                    </div>
                    {financialHold.active ? (
                      <button type="button" className="sp-btn-join sp-btn-hold" disabled style={{ width: '100%', justifyContent: 'center' }}>
                        <IconBan width="14" height="14" />
                        <span>{isAr ? 'الدخول مقيد (تعليق مالي)' : 'Access Restricted'}</span>
                      </button>
                    ) : lec.lessonStatus === 'live' && lec.meetingUrl ? (
                      <button type="button" className="sp-btn-join is-success" style={{ width: '100%', justifyContent: 'center' }} onClick={() => handleJoinLive(lec)}>
                        <IconLiveVideo width="14" height="14" />
                        <span>{isAr ? 'دخول الغرفة الافتراضية' : 'Join Virtual Room'}</span>
                      </button>
                    ) : lec.lessonStatus === 'scheduled' && lec.meetingUrl ? (
                      <button
                        type="button"
                        className="sp-btn-join"
                        disabled
                        style={{ width: '100%', justifyContent: 'center' }}
                        title={isAr ? 'لا يمكن للطالب الدخول قبل تفعيل القاعة من المدرب المشرف.' : 'Student entry unlocks once the supervising trainer activates the room.'}
                      >
                        <IconHourglass width="14" height="14" />
                        <span>{isAr ? 'بانتظار التفعيل' : 'Awaiting Activation'}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="sp-btn-join"
                        disabled
                        style={{ width: '100%', justifyContent: 'center' }}
                        title={isAr ? 'لا توجد قاعة مؤهلة لهذا التسجيل الزمني.' : 'No virtual room is provisioned for this record.'}
                      >
                        <span>{isAr ? 'غير متاح' : 'N/A'}</span>
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        {/* Tab 2: Courses ledger */}
        {activeTab === 'courses' && (
          <section id="panel-courses" role="tabpanel" aria-labelledby="tab-courses" className="sp-tab-content-card">
            <div className="sp-tab-header">
              <h3 className="sp-tab-title">{isAr ? 'سجل المقررات والمسار الأكاديمي' : 'Courses & Academic Path Ledger'}</h3>
              <p className="sp-tab-desc">
                {isAr
                  ? 'تسجيلاتك المعتمدة مباشرة من سجلاتك الأكاديمية وبرامجها الأصلية دون مؤشرات تقديرية.'
                  : 'Your official enrollments and their source programs — no fabricated metrics.'}
              </p>
            </div>

            <div className="sp-table-scroll">
              <table className="sp-data-table">
                <thead>
                  <tr>
                    <th>{isAr ? 'المقرر' : 'Course'}</th>
                    <th>{isAr ? 'البرنامج' : 'Program'}</th>
                    <th>{isAr ? 'نمط التسجيل' : 'Mode'}</th>
                    <th>{isAr ? 'الحالة' : 'Status'}</th>
                    <th>{isAr ? 'تاريخ البدء' : 'Started'}</th>
                  </tr>
                </thead>
                <tbody>
                  {courses.length === 0 && (
                    <tr>
                      <td colSpan={5}>
                        {isAr ? 'لا توجد تسجيلات مسجلة لحسابك في قاعدة البيانات حتى الآن.' : 'No enrollment records exist for your account yet.'}
                      </td>
                    </tr>
                  )}
                  {courses.map((course) => (
                    <tr key={course.id}>
                      <td><strong>{course.title}</strong></td>
                      <td>{course.programTitle || '—'}</td>
                      <td>{course.mode}</td>
                      <td>
                        <span className={`sp-status-chip ${course.rawStatus === 'active' ? 'sp-status-present' : course.rawStatus === 'completed' ? 'sp-status-upcoming' : 'sp-status-neutral'}`}>
                          {translateEnrollmentStatus(course.rawStatus, locale)}
                        </span>
                      </td>
                      <td>{fmtDate(course.startedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Official grading weights (policy constants, not student metrics) */}
            <div className="sp-rules-row">
              <div className="sp-rules-cell">
                <span>{isAr ? 'الحضور والمشاركة' : 'Attendance & Engagement'}</span>
                <strong>{isAr ? '20% من الإجمالي' : '20% of Total'}</strong>
              </div>
              <div className="sp-rules-cell">
                <span>{isAr ? 'التطبيقات العملية والمهام' : 'Practical Tasks & Labs'}</span>
                <strong>{isAr ? '40% من الإجمالي' : '40% of Total'}</strong>
              </div>
              <div className="sp-rules-cell">
                <span>{isAr ? 'المشروع النهائي والعرض' : 'Final Project & Demo'}</span>
                <strong>{isAr ? '40% من الإجمالي' : '40% of Total'}</strong>
              </div>
            </div>
          </section>
        )}

        {/* Tab 3: Assignments registry (honest: no server table provisioned yet) */}
        {activeTab === 'assignments' && (
          <section id="panel-assignments" role="tabpanel" aria-labelledby="tab-assignments" className="sp-tab-content-card">
            <div className="sp-tab-header">
              <h3 className="sp-tab-title">{isAr ? 'سجل الواجبات والمهام' : 'Assignments Registry'}</h3>
              <p className="sp-tab-desc">
                {isAr
                  ? 'سجل رسمي بمهام المدرب ومواعيد التسليم ودرجات المعالجة وملاحظات التوجيه الأكاديمي.'
                  : 'Official registry of trainer tasks, delivery deadlines, grades and academic guidance.'}
              </p>
            </div>

            <div className="sp-policy-note" style={{ marginBottom: 16 }}>
              <span className="sp-policy-icon"><IconBell width="15" height="15" /></span>
              <span>
                {isAr
                  ? 'وفق قرارات التشغيل الحالية (D-36 / D-45)، تُدار المهام والتسليم عبر قناة المجموعة الرسمية على WhatsApp مع المدرب، ولا يتوفر بعد جدول مهام مُنشر في قاعدة البيانات ليُعرض هنا. سيعمل هذا السجل تلقائياً فور تجهيز جدول المهام في المنظومة.'
                  : 'Per current operating decisions (D-36 / D-45), assignments run through the group WhatsApp channel with the trainer; no assignment table is published in the database yet. This registry will activate automatically once provisioned.'}
              </span>
            </div>

            <div className="sp-table-scroll">
              <table className="sp-data-table">
                <thead>
                  <tr>
                    <th>{isAr ? 'اسم المهمة' : 'Task'}</th>
                    <th>{isAr ? 'المقرر' : 'Course'}</th>
                    <th>{isAr ? 'الموعد النهائي' : 'Deadline'}</th>
                    <th>{isAr ? 'تاريخ التسليم' : 'Delivered On'}</th>
                    <th>{isAr ? 'تقييم المدرب' : 'Trainer Grade'}</th>
                    <th>{isAr ? 'ملاحظات التوجيه' : 'Guidance Notes'}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td colSpan={6}>
                      {isAr
                        ? 'لا توجد سجلات مهام منشورة في قاعدة البيانات حتى الآن (الجدول غير متاح في هذا الإصدار).'
                        : 'No assignment records are published in the database yet (table not provisioned in this release).'}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Tab 4: Achievements & Portfolio ledger */}
        {activeTab === 'achievements' && (
          <section id="panel-achievements" role="tabpanel" aria-labelledby="tab-achievements" className="sp-tab-content-card">
            <div className="sp-tab-header">
              <h3 className="sp-tab-title">{isAr ? 'سجل الإنجازات والمشاريع' : 'Achievements & Portfolio Ledger'}</h3>
              <p className="sp-tab-desc">
                {isAr
                  ? 'توثيق مؤسسي للمشاريع المسلمة والمهارات المعتمدة وساعات التطبيق المعملي الموثقة.'
                  : 'Institutional record of delivered projects, verified competencies and documented lab hours.'}
              </p>
            </div>

            <div className="sp-rules-row" style={{ marginBottom: 16 }}>
              <div className="sp-rules-cell">
                <span>{isAr ? 'جلسات الحضور الموثقة' : 'Documented Sessions'}</span>
                <strong>{stats.attendancePresent} {isAr ? 'جلسة' : 'session(s)'}</strong>
              </div>
              <div className="sp-rules-cell">
                <span>{isAr ? 'ساعات التطبيق المعملي' : 'Documented Lab Hours'}</span>
                <strong>{stats.labHours ? `${stats.labHours} ${isAr ? 'ساعة' : 'hrs'}` : '0 ' + (isAr ? 'ساعة' : 'hrs')}</strong>
              </div>
              <div className="sp-rules-cell">
                <span>{isAr ? 'مصدر التوثيق' : 'Data Source'}</span>
                <strong>{isAr ? 'attendance_records + دقائق الجلسة الرسمية' : 'attendance_records + official minutes'}</strong>
              </div>
            </div>

            <h4 style={{ margin: '0 0 10px', fontSize: 14, color: 'var(--ink)' }}>
              {isAr ? 'معرض المشاريع العملية (Capstone Projects)' : 'Capstone Projects'}
            </h4>
            <div className="sp-empty-ledger" style={{ marginBottom: 16 }}>
              <span className="sp-empty-icon"><IconAssignment width="18" height="18" /></span>
              <span>
                {isAr
                  ? 'لا يوجد في قاعدة البيانات الحالية جدول لمشاريع الطالب المُسلّمة (اسم المشروع، لغة البرمجة، التقييم، رابط الشيفرة). لن يُعرض هنا أي مشروع تجريبي مصطنع، وسيحل هذا السجل محل الرسالة فور اعتماد الجدول في المنظومة.'
                  : 'The current database has no student-project table (name, language, grade, code link). No synthetic projects are displayed; this ledger activates once the table is provisioned.'}
              </span>
            </div>

            <h4 style={{ margin: '0 0 10px', fontSize: 14, color: 'var(--ink)' }}>
              {isAr ? 'المهارات المعتمدة من المدرب' : 'Trainer-Verified Competencies'}
            </h4>
            <div className="sp-empty-ledger">
              <span className="sp-empty-icon"><IconAcademicBadge width="18" height="18" /></span>
              <span>
                {isAr
                  ? 'لا توجد مهارات مصدّقة بعد: دفتر المهارات يعتمد على درجات المكوّنات المعتمدة في جدول assessments ولم تُنشر قيمها رسمياً في الوقت الحالي.'
                  : 'No verified competencies yet: this ledger relies on approved component scores in the assessments table, which are not officially published yet.'}
              </span>
            </div>
          </section>
        )}

        {/* Tab 5: Certificates & results ledger */}
        {activeTab === 'certificates' && (
          <section id="panel-certificates" role="tabpanel" aria-labelledby="tab-certificates" className="sp-tab-content-card">
            <div className="sp-tab-header">
              <h3 className="sp-tab-title">{isAr ? 'سجل الشهادات والنتائج المعتمدة' : 'Certificates & Approved Results Ledger'}</h3>
              <p className="sp-tab-desc">
                {isAr
                  ? 'وثيقة رسمية موحدة للشهادات الصادرة ورقم التحقق وتاريخ المنح والنسبة المعتمدة.'
                  : 'Unified registry of issued certificates, verification numbers, grant dates and approved scores.'}
              </p>
            </div>

            <div className="sp-table-scroll">
              <table className="sp-data-table">
                <thead>
                  <tr>
                    <th>{isAr ? 'البرنامج / المقرر' : 'Program'}</th>
                    <th>{isAr ? 'رقم الوثيقة' : 'Document No.'}</th>
                    <th>{isAr ? 'تاريخ المنح' : 'Issued On'}</th>
                    <th>{isAr ? 'النسبة المعتمدة' : 'Approved Score'}</th>
                    <th>{isAr ? 'الإجراءات' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody>
                  {certificateState.status !== 'issued' && (
                    <tr>
                      <td colSpan={5}>
                        {isAr
                          ? 'لا توجد شهادات صادرة لحسابك حتى الآن. إصدار الشهادات خاضع لبوابة حوكمة المالك (قرار OWNER-2026-11-01-04) ويتم عبر إدارة الأكاديمية بعد ذلك.'
                          : 'No certificates issued for your account yet. Issuance is gated by the owner governance decision (OWNER-2026-11-01-04) and handled by the academy administration.'}
                      </td>
                    </tr>
                  )}
                  {certificateState.status === 'issued' && (
                    <tr>
                      <td><strong>{certificateState.courseTitle || (isAr ? 'برنامج معتمد' : 'Accredited Program')}</strong></td>
                      <td><span className="sp-doc-tag">{certificateState.certificateNumber}</span></td>
                      <td>{fmtDate(certificateState.issuedAt ?? null)}</td>
                      <td>
                        {certificateState.score !== undefined
                          ? `${certificateState.score} / 100`
                          : '—'}
                      </td>
                      <td>
                        <Link to={href(`/certificate?cert=${encodeURIComponent(certificateState.certificateNumber || '')}`)} className="sp-link-inline">
                          <IconAcademicBadge width="14" height="14" />
                          <span>{isAr ? 'عرض الشهادة الرقمية / التحقق' : 'View / Verify Certificate'}</span>
                        </Link>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Assessment readiness state (real derivation from assessments) */}
            <div style={{ marginTop: 18 }}>
              {certificateState.status === 'ready' ? (
                <div className="sp-policy-note" style={{ borderInlineStartColor: 'var(--success, var(--success))' }}>
                  <span className="sp-policy-icon" style={{ color: 'var(--success, var(--success))' }}><IconCheckCircle width="15" height="15" /></span>
                  <span>
                    <strong>{isAr ? 'مؤهل لإصدار الشهادة: ' : 'Qualified for issuance: '}</strong>
                    {isAr
                      ? `حصلت على ${certificateState.score ?? 75}% في التقييم النهائي المعتمد وتجاوزت عتبة الـ 75%، وبانتظار الإجراء الإداري للإصدار.`
                      : `You scored ${certificateState.score ?? 75}% on the approved final assessment and passed the 75% threshold; administrative issuance is pending.`}
                  </span>
                </div>
              ) : certificateState.status === 'in_progress' ? (
                <div className="sp-policy-note">
                  <span className="sp-policy-icon"><IconHourglass width="15" height="15" /></span>
                  <span>
                    <strong>{isAr ? 'متطلبات استحقاق الشهادة المتبقية: ' : 'Remaining eligibility requirements: '}</strong>
                    {certificateState.missingRequirements.length > 0
                      ? certificateState.missingRequirements.join(isAr ? ' • ' : ' • ')
                      : (isAr ? 'بانتظار رصد نتائج التقييمات المعتمدة.' : 'Awaiting approved assessment entries.')}
                    {certificateState.score !== undefined && (
                      <> ({isAr ? 'أعلى درجة مسجلة' : 'Top recorded score'}: {certificateState.score} / 100)</>
                    )}
                  </span>
                </div>
              ) : null}
            </div>

            <div className="sp-rules-row" style={{ marginTop: 16 }}>
              <div className="sp-rules-cell">
                <span>{isAr ? 'الحضور والمشاركة' : 'Attendance & Engagement'}</span>
                <strong>{isAr ? '20% من الإجمالي' : '20% of Total'}</strong>
              </div>
              <div className="sp-rules-cell">
                <span>{isAr ? 'التطبيقات العملية والمهام' : 'Practical Tasks & Labs'}</span>
                <strong>{isAr ? '40% من الإجمالي' : '40% of Total'}</strong>
              </div>
              <div className="sp-rules-cell">
                <span>{isAr ? 'المشروع النهائي والعرض' : 'Final Project & Demo'}</span>
                <strong>{isAr ? '40% من الإجمالي' : '40% of Total'}</strong>
              </div>
            </div>

            <p style={{ margin: '14px 0 0', fontSize: 12, color: 'var(--muted)' }}>
              * {isAr
                ? 'تخضع النتائج للاعتماد الرسمي من المشرف الأكاديمي. التحقق العام من أي وثيقة يتم عبر صفحة الاستعلام المخصصة للشهادات.'
                : 'Results are subject to official supervisory approval. Public document verification runs through the dedicated certificate lookup page.'}
            </p>
          </section>
        )}
      </section>

      {liveJoinedMessage && (
        <div className="sp-toast" role="status" aria-live="polite">
          <span>{liveJoinedMessage}</span>
          <button
            type="button"
            className="sp-modal-close"
            onClick={() => setLiveJoinedMessage(null)}
            aria-label={isAr ? 'إغلاق الإشعار' : 'Close notification'}
          >
            <IconX width="14" height="14" />
          </button>
        </div>
      )}

      {/* ------------------------------------------------------------------
          5/6. SHARED MODALS: avatar edit + account settings (functional)
          ------------------------------------------------------------------ */}
      <AvatarEditModal
        userId={user?.id}
        displayName={profileName}
        open={avatarOpen}
        onClose={() => setAvatarOpen(false)}
        onSaved={(dataUrl) => setAvatarSrc(dataUrl)}
      />
      <SettingsModal
        userId={user?.id}
        displayName={profileName}
        email={user?.email}
        academicCode={academicCode}
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
      />

      {headerActionsEl &&
        createPortal(
          <>
            <div className="header-mobile-notif-wrap">
              <button
                ref={notifMobileButtonRef}
                type="button"
                className="header-mobile-btn"
                onClick={() => setNotifOpen((open) => !open)}
                aria-expanded={notifOpen}
                aria-haspopup="dialog"
                aria-label={isAr ? 'سجل الإشعارات' : 'Notifications Log'}
                title={isAr ? 'الإشعارات' : 'Notifications'}
              >
                <IconBell width="18" height="18" />
                {notifications.length > 0 && (
                  <span className="header-mobile-badge">{notifications.length}</span>
                )}
              </button>

              {notifOpen && (
                <div
                  className="header-notifications-dropdown"
                  role="dialog"
                  aria-label={isAr ? 'سجل الإشعارات' : 'Notifications Log'}
                  ref={notifMobilePanelRef}
                >
                  <div className="sp-notifications-head">
                    <h4>{isAr ? 'سجل الإشعارات الرسمي' : 'Official Notifications Log'}</h4>
                    <button
                      type="button"
                      className="sp-modal-close"
                      onClick={() => setNotifOpen(false)}
                      aria-label={isAr ? 'إغلاق سجل الإشعارات' : 'Close notifications'}
                    >
                      <IconX width="16" height="16" />
                    </button>
                  </div>
                  <div className="sp-notifications-list">
                    {notifications.length === 0 ? (
                      <p className="sp-records-empty">
                        {isAr
                          ? 'لا توجد إشعارات مسجلة لحسابك حتى الآن.'
                          : 'No notifications logged yet.'}
                      </p>
                    ) : (
                      notifications.map((n) => {
                        const message = readNotificationMessage(n.payload, locale);
                        return (
                          <article className="sp-notification-item" key={n.id}>
                            <span className="sp-notification-type">
                              {translateNotificationType(n.notificationType, locale)}
                            </span>
                            {message && <span className="sp-notification-msg">{message}</span>}
                            <span className="sp-notification-date">
                              {fmtDate(n.createdAt)}
                              {' • '}
                              {n.deliveryStatus === 'sent'
                                ? (isAr ? 'تم التسليم' : 'Delivered')
                                : n.deliveryStatus === 'failed'
                                  ? (isAr ? 'فشل التسليم' : 'Delivery failed')
                                  : (isAr ? 'بانتظار التسليم' : 'Queued')}
                            </span>
                          </article>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              className="header-mobile-btn"
              onClick={() => {
                setSettingsOpen(true);
                setNotifOpen(false);
              }}
              aria-haspopup="dialog"
              aria-label={isAr ? 'إعدادات الحساب النشط' : 'Account Settings'}
              title={isAr ? 'الإعدادات' : 'Settings'}
            >
              <IconSettings width="18" height="18" />
            </button>
          </>,
          headerActionsEl,
        )}

      {dataLoading && (
        <p style={{ margin: '18px 0 0', fontSize: 12, color: 'var(--muted)' }}>
          {isAr ? 'جاري مزامنة سجلاتك الأكاديمية من قاعدة البيانات…' : 'Syncing your academic records from the database…'}
        </p>
      )}
      </div>
    </div>
  );
}
