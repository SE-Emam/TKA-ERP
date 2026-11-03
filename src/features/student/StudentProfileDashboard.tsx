import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';
import { useLocale } from '../../i18n/locale';
import { supabase } from '../../lib/supabase/client';
import { translateEnrollmentStatus, translateAttendanceStatus } from '../../i18n/status';
import {
  IconLiveVideo,
  IconWhatsApp,
  IconAssignment,
  IconCourse,
  IconCalendarClock,
  IconAcademicBadge,
  IconCheckCircle,
  IconUploadCloud,
  IconBell,
  IconChevron,
  IconUser,
} from './icons';
import './student-profile.css';

interface EnrolledCourse {
  id: string;
  title: string;
  mode: string;
  status: string;
  rawStatus: string;
  progress: number;
}

export type CertificateLiveStatus = 'issued' | 'ready' | 'in_progress';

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

interface ScheduledLecture {
  id: string;
  num: number;
  title: string;
  dateStr: string;
  timeStr: string;
  status: 'present' | 'absent' | 'upcoming';
  lectureStatus?: 'scheduled' | 'live' | 'ended' | 'cancelled';
  meetingUrl: string | null;
}

interface AssignmentItem {
  id: string;
  title: string;
  courseTitle: string;
  dueDate: string;
  status: 'pending' | 'graded';
  grade?: string;
}

export function StudentProfileDashboard() {
  const { user, signOut } = useAuth();
  const { locale, href } = useLocale();
  const isAr = locale === 'ar';

  const [activeTab, setActiveTab] = useState<'lectures' | 'courses' | 'assignments' | 'assessments'>('lectures');
  const [profileName, setProfileName] = useState<string>('أحمد محمد محمود');
  const [groupCode, setGroupCode] = useState<string>('Tech Makers - TM-G01');
  const [levelName, setLevelName] = useState<string>('المستوى 01: الأساسيات والتفكير البرمجي');
  const [financialHold, setFinancialHold] = useState<{ active: boolean; reasonCode?: string }>({ active: false });

  const [stats, setStats] = useState({
    coursesCount: 1,
    assessmentsCount: 1,
    passingThreshold: '75%',
  });

  const [certificateState, setCertificateState] = useState<StudentCertificateLiveState>({
    status: 'in_progress',
    passingThreshold: 75,
    approvedFinalAssessment: false,
    missingRequirements: [],
  });

  const [courses, setCourses] = useState<EnrolledCourse[]>([
    {
      id: 'c1',
      title: 'برمجة الروبوتات والذكاء الاصطناعي للأطفال (RoboAI)',
      mode: 'حضوري / هجين',
      status: 'منتظم / نشط',
      rawStatus: 'active',
      progress: 65,
    },
    {
      id: 'c2',
      title: 'مبادئ التفكير المنطقي والخوارزميات (Logic & Scratch)',
      mode: 'أونلاين تفاعلي',
      status: 'مكتمل',
      rawStatus: 'completed',
      progress: 100,
    },
  ]);

  const [lectures, setLectures] = useState<ScheduledLecture[]>([
    {
      id: 'lec-1',
      num: 1,
      title: 'مقدمة في المتحكمات ومستشعرات الروبوت',
      dateStr: '2026-10-20',
      timeStr: '06:00 م',
      status: 'present',
      lectureStatus: 'ended',
      meetingUrl: null,
    },
    {
      id: 'lec-2',
      num: 2,
      title: 'برمجة محركات الحركة وتفادي العوائق',
      dateStr: '2026-10-27',
      timeStr: '06:00 م',
      status: 'present',
      lectureStatus: 'ended',
      meetingUrl: null,
    },
    {
      id: 'lec-3',
      num: 3,
      title: 'خوارزمية تتبع المسار الأسود (Line Follower)',
      dateStr: '2026-11-07',
      timeStr: '06:00 م',
      status: 'upcoming',
      lectureStatus: 'scheduled',
      meetingUrl: null,
    },
    {
      id: 'lec-4',
      num: 4,
      title: 'تطبيقات الذكاء الاصطناعي والتعرف على الأشكال',
      dateStr: '2026-11-14',
      timeStr: '06:00 م',
      status: 'upcoming',
      lectureStatus: 'scheduled',
      meetingUrl: null,
    },
  ]);

  const [assignments, setAssignments] = useState<AssignmentItem[]>([
    {
      id: 'asg-1',
      title: 'تطبيق عملي: برمجة كود تتبع المسار باستخدام مستشعر الأشعة تحت الحمراء',
      courseTitle: 'برمجة الروبوتات والذكاء الاصطناعي',
      dueDate: '2026-11-10',
      status: 'pending',
    },
    {
      id: 'asg-2',
      title: 'تحدي بايثون: كتابة دالة فرز وتصنيف قراءات الحساسات',
      courseTitle: 'مبادئ التفكير المنطقي',
      dueDate: '2026-10-25',
      status: 'graded',
      grade: '95 / 100',
    },
  ]);

  // Submission Form State
  const [submissionAssignmentId, setSubmissionAssignmentId] = useState<string>('asg-1');
  const [submissionUrl, setSubmissionUrl] = useState<string>('');
  const [submissionNotes, setSubmissionNotes] = useState<string>('');
  const [submissionSuccessMsg, setSubmissionSuccessMsg] = useState<string | null>(null);

  // Live lecture quick modal / banner state
  const [liveJoinedMessage, setLiveJoinedMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadStudentData() {
      if (!supabase || !user) return;

      try {
        // 1. Profile query
        const { data: profData } = await supabase
          .from('profiles')
          .select('display_name')
          .eq('id', user.id)
          .maybeSingle();

        if (!cancelled && profData?.display_name) {
          setProfileName(profData.display_name);
        }

        // 2. Enrollments query
        const { data: enrollData } = await supabase
          .from('enrollments')
          .select('id, status, started_at, course:courses(id, title, mode)')
          .eq('student_id', user.id);

        if (!cancelled && enrollData && enrollData.length > 0) {
          const mappedCourses: EnrolledCourse[] = enrollData.map((e: any, index: number) => ({
            id: e.id || `c-${index}`,
            title: e.course?.title || (isAr ? 'كورس معتمد في التكنولوجيا' : 'Accredited Tech Course'),
            mode: e.course?.mode === 'free' ? (isAr ? 'مفتوح' : 'Free') : (isAr ? 'حضور معتمد' : 'Accredited'),
            status: translateEnrollmentStatus(e.status, locale),
            rawStatus: e.status,
            progress: e.status === 'completed' ? 100 : (index === 0 ? 65 : 40),
          }));
          setCourses(mappedCourses);
          setStats((prev) => ({ ...prev, coursesCount: enrollData.length }));

          // 2b. Financial holds query
          const enrollIds = enrollData.map((e: any) => e.id);
          const { data: holdsData } = await supabase
            .from('financial_holds')
            .select('id, enrollment_id, reason_code, set_at, lifted_at')
            .in('enrollment_id', enrollIds)
            .is('lifted_at', null);

          if (!cancelled) {
            if (holdsData && holdsData.length > 0) {
              setFinancialHold({
                active: true,
                reasonCode: holdsData[0].reason_code || 'D-30',
              });
            } else {
              setFinancialHold({ active: false });
            }
          }
        }

        // 3. Groups & Memberships query (avoid ambiguous embed by 2-step lookup)
        const { data: memberRows } = await supabase
          .from('group_memberships')
          .select('id, group_id')
          .eq('student_id', user.id);

        let groupIds: string[] = [];
        if (!cancelled && memberRows && memberRows.length > 0) {
          groupIds = memberRows.map((m: any) => m.group_id).filter(Boolean);
          if (groupIds.length > 0) {
            const { data: groupList } = await supabase
              .from('groups')
              .select('id, code, level_name, planned_lessons, status')
              .in('id', groupIds);

            if (!cancelled && groupList && groupList.length > 0) {
              const g = groupList[0];
              if (g.code) setGroupCode(`Tech Makers - ${g.code}`);
              if (g.level_name) setLevelName(isAr ? `المستوى: ${g.level_name}` : `Level: ${g.level_name}`);
            }
          }
        }

        // 4. Lessons query for student's groups
        if (groupIds.length > 0) {
          const { data: lessonRows } = await supabase
            .from('lessons')
            .select('id, group_id, starts_at, ended_at, meeting_url, status')
            .in('group_id', groupIds)
            .order('starts_at', { ascending: true });

          if (!cancelled && lessonRows && lessonRows.length > 0) {
            const mappedLessons: ScheduledLecture[] = lessonRows.map((l: any, idx: number) => {
              const d = l.starts_at ? new Date(l.starts_at) : null;
              return {
                id: l.id,
                num: idx + 1,
                title: isAr ? `محاضرة رقم ${idx + 1}: تطبيقات الذكاء الاصطناعي` : `Lecture ${idx + 1}: AI & Tech Practice`,
                dateStr: d ? d.toISOString().split('T')[0] : '2026-11-10',
                timeStr: d ? d.toLocaleTimeString(isAr ? 'ar-EG' : 'en-US', { hour: '2-digit', minute: '2-digit' }) : '06:00 PM',
                status: (l.status === 'ended' ? 'present' : 'upcoming') as 'present' | 'absent' | 'upcoming',
                lectureStatus: (l.status || 'scheduled') as 'scheduled' | 'live' | 'ended' | 'cancelled',
                meetingUrl: l.meeting_url?.trim() || null,
              };
            });
            setLectures(mappedLessons);
          }
        }

        // 5. Assessments query with course details
        const { data: assessData } = await supabase
          .from('assessments')
          .select('id, score, is_final, approved_at, component_scores, enrollment:enrollments!assessments_enrollment_id_fkey(id, course:courses(id, title))')
          .eq('student_id', user.id);

        // 6. Certificates query
        const { data: certData } = await supabase
          .from('certificates')
          .select('id, certificate_number, issued_at, course_id, qualifying_assessment_score, course:courses(title)')
          .eq('student_id', user.id);

        if (!cancelled) {
          const approvedAssessments = (assessData || []).filter((a: any) => a.approved_at !== null);
          setStats((prev) => ({
            ...prev,
            assessmentsCount: approvedAssessments.length,
          }));

          if (certData && certData.length > 0) {
            // State 1: Issued certificate
            const c = certData[0] as any;
            const certCourse = Array.isArray(c.course) ? c.course[0] : c.course;
            setCertificateState({
              status: 'issued',
              certificateNumber: c.certificate_number,
              issuedAt: c.issued_at,
              courseTitle: certCourse?.title || (isAr ? 'كورس معتمد في التكنولوجيا' : 'Accredited Tech Course'),
              score: c.qualifying_assessment_score ? Number(c.qualifying_assessment_score) : undefined,
              passingThreshold: 75,
              approvedFinalAssessment: true,
              missingRequirements: [],
            });
          } else {
            // Check if student has a qualifying final assessment (ready)
            const qualifying = (assessData || []).find(
              (a: any) => a.is_final === true && a.approved_at !== null && Number(a.score) >= 75
            ) as any;

            if (qualifying) {
              // State 2: Ready for issuance
              const qEnroll = Array.isArray(qualifying.enrollment) ? qualifying.enrollment[0] : qualifying.enrollment;
              const qCourse = Array.isArray(qEnroll?.course) ? qEnroll.course[0] : qEnroll?.course;
              setCertificateState({
                status: 'ready',
                courseTitle: qCourse?.title || (isAr ? 'كورس معتمد في التكنولوجيا' : 'Accredited Tech Course'),
                score: Number(qualifying.score),
                passingThreshold: 75,
                approvedFinalAssessment: true,
                missingRequirements: [],
              });
            } else {
              // State 3: In progress
              const highestAssess = ((assessData || []) as any[]).sort((a: any, b: any) => Number(b.score) - Number(a.score))[0];
              const missing: string[] = [];

              if (!assessData || assessData.length === 0) {
                missing.push(isAr ? 'حضور محاضرات المقرر والتفاعل مع المحتوى الأكاديمي' : 'Attend scheduled lectures and coursework');
                missing.push(isAr ? 'أداء التقييم العملي والنهائي للمقرر' : 'Complete final course practical assessment');
                missing.push(isAr ? 'تحقيق عتبة الاجتياز (75% فأعلى) واعتماد النتيجة' : 'Achieve passing grade (75%+) and instructor approval');
              } else {
                const hasFinal = assessData.some((a: any) => a.is_final === true);
                const hasApproved = assessData.some((a: any) => a.approved_at !== null);
                const highestScore = Math.max(...assessData.map((a: any) => Number(a.score) || 0));

                if (!hasFinal) {
                  missing.push(isAr ? 'التقدم للتقييم النهائي للمقرر (التقييمات الحالية مرحلية)' : 'Complete final course assessment (current are midterm)');
                }
                if (!hasApproved) {
                  missing.push(isAr ? 'اعتماد الدرجات رسمياً من المدرب المشرف' : 'Official instructor approval on assessment scores');
                }
                if (highestScore < 75) {
                  missing.push(
                    isAr
                      ? `تحقيق نسبة الاجتياز المعتمدة (75% فأعلى) — أعلى درجة مسجلة حالياً ${highestScore}%`
                      : `Achieve passing threshold (75%+) — current top score is ${highestScore}%`
                  );
                }
              }

              const hEnroll = Array.isArray(highestAssess?.enrollment) ? highestAssess.enrollment[0] : highestAssess?.enrollment;
              const hCourse = Array.isArray(hEnroll?.course) ? hEnroll.course[0] : hEnroll?.course;

              setCertificateState({
                status: 'in_progress',
                courseTitle: hCourse?.title || (isAr ? 'كورس معتمد في التكنولوجيا' : 'Accredited Tech Course'),
                score: highestAssess ? Number(highestAssess.score) : undefined,
                passingThreshold: 75,
                approvedFinalAssessment: false,
                missingRequirements: missing,
              });
            }
          }
        }
      } catch (err) {
        console.warn('Live student data fetch handled gracefully:', err);
      }
    }

    loadStudentData();
    return () => {
      cancelled = true;
    };
  }, [supabase, user, isAr, locale]);

  const handleAssignmentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!submissionUrl.trim()) return;

    // WP-1 GUARD (order 28): there is no server target for task submissions
    // (no submissions table/RPC; migrations are forbidden in this order), so no
    // fake "submitted" state is written locally. The panel below states the
    // honest local-preview scope and routes official delivery to WhatsApp (D-45).
    setSubmissionSuccessMsg(
      isAr
        ? 'تم حفظ الرابط في المعاينة المحلية. للتسليم الرسمي المعتمد، يرجى إرسال الرابط إلى مجموعة WhatsApp الخاصة بالمجموعة وفق سياسة الأكاديمية (D-45).'
        : 'Link saved locally in preview mode. For official submission, please send the link to your group WhatsApp channel per Academy policy (D-45).',
    );
    setSubmissionUrl('');
    setSubmissionNotes('');
  };

  const activeLiveLecture = lectures.find((l) => l.lectureStatus === 'live' && Boolean(l.meetingUrl));
  const hasLiveLecture = Boolean(activeLiveLecture);

  const handleJoinLive = (lectureTitle?: string, meetingUrl?: string | null) => {
    if (financialHold.active) return;
    const targetUrl = meetingUrl || activeLiveLecture?.meetingUrl;
    if (!targetUrl) return;

    const title = lectureTitle || activeLiveLecture?.title || (isAr ? 'محاضرة البرمجة والذكاء الاصطناعي' : 'Robotics & AI Live Class');
    setLiveJoinedMessage(
      isAr
        ? `جاري فتح قاعة البث المباشر: "${title}" عبر منصة Jitsi Meet المعتمدة...`
        : `Opening live virtual classroom for "${title}" via Jitsi Meet...`,
    );
    window.open(targetUrl, '_blank', 'noopener,noreferrer');
  };

  // Avatar Initials
  const avatarInitials = profileName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0])
    .join('');

  return (
    <div className="student-profile-dashboard">
      {/* ------------------------------------------------------------------
          0. FINANCIAL HOLD BANNER (If Active)
          ------------------------------------------------------------------ */}
      {financialHold.active && (
        <section className="sp-financial-hold-banner" role="alert">
          <div className="sp-fhb-icon">⛔</div>
          <div className="sp-fhb-content">
            <h4>{isAr ? 'تنبيه إداري ومالي: يوجد تعليق مالي نشط على الحساب' : 'Administrative & Financial Hold Notice'}</h4>
            <p>
              {isAr
                ? `تم تقييد الوصول لقاعات البث التفاعلي والمحاضرات لوجود مستحقات مالية معلقة (كود اللائحة: ${financialHold.reasonCode || 'D-30'}). يرجى مراجعة إدارة الشؤون المالية لتسوية الحساب واستئناف الدخول.`
                : `Access to live interactive lectures is temporarily restricted due to an active financial hold (Regulation Code: ${financialHold.reasonCode || 'D-30'}). Please contact the finance department to settle dues.`}
            </p>
          </div>
          <div className="sp-fhb-action">
            <a
              href="https://wa.me/201000000000"
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-secondary btn-sm"
            >
              {isAr ? 'التواصل مع الشؤون المالية' : 'Contact Finance'}
            </a>
          </div>
        </section>
      )}

      {/* ------------------------------------------------------------------
          1. PROFILE COVER & IDENTITY HEADER
          ------------------------------------------------------------------ */}
      <section className="sp-profile-card" aria-label={isAr ? 'بروفايل الطالب الأكاديمي' : 'Student Academic Profile'}>
        <div className="sp-cover-banner">
          <div className="sp-cover-watermark">
            <span>TKA EGYPT ACADEMY</span>
          </div>
        </div>

        <div className="sp-identity-bar">
          <div className="sp-identity-main">
            {/* 110px Protruding Avatar */}
            <div className="sp-avatar-wrapper" aria-hidden="true">
              <span className="sp-avatar-initials">{avatarInitials || 'ط'}</span>
              <span
                className="sp-online-indicator"
                title={isAr ? 'طالب متصل ونشط حالياً' : 'Active Student Online'}
              />
            </div>

            {/* Student Info Details */}
            <div className="sp-info-block">
              <h2 className="sp-student-name">{profileName}</h2>
              <div className="sp-student-meta">
                <span>
                  <strong>{isAr ? 'المجموعة:' : 'Group:'}</strong> {groupCode}
                </span>
                <span>•</span>
                <span>
                  <strong>{isAr ? 'المستوى الأكاديمي:' : 'Level:'}</strong> {levelName}
                </span>
                {user?.email && (
                  <>
                    <span>•</span>
                    <span className="sp-student-email" title={user.email}>
                      ✉️ {user.email}
                    </span>
                  </>
                )}
              </div>
              <div className="sp-badges-row">
                <span className="sp-badge sp-badge-active">
                  <IconCheckCircle width="14" height="14" />
                  {isAr ? 'طالب نشط ومنتظم' : 'Active Regular Student'}
                </span>
                <span className="sp-badge sp-badge-program">
                  <IconAcademicBadge width="14" height="14" />
                  {isAr ? 'مسار هندسة الروبوت والبرمجة' : 'Robotics & Coding Track'}
                </span>
                <span className="sp-badge sp-badge-level">
                  <IconCourse width="14" height="14" />
                  {isAr ? 'برنامج الدفعة المعتمدة 2026' : 'Certified 2026 Cohort'}
                </span>
              </div>
            </div>

            {/* Action Bar */}
            <div className="sp-action-bar">
              {financialHold.active ? (
                <button
                  type="button"
                  className="sp-btn-live sp-btn-hold"
                  disabled
                  title={isAr ? 'تم تقييد الوصول لقاعات المحاضرات لوجود تعليق مالي نشط.' : 'Lecture room entry restricted due to active financial hold.'}
                >
                  <span>⛔</span>
                  <span>{isAr ? 'الدخول مقيد (تعليق مالي)' : 'Access Restricted'}</span>
                </button>
              ) : hasLiveLecture ? (
                <button
                  type="button"
                  className="sp-btn-live"
                  onClick={() => handleJoinLive(activeLiveLecture?.title, activeLiveLecture?.meetingUrl)}
                  aria-label={isAr ? 'الدخول للمحاضرة الحية الآن' : 'Join Live Lecture Now'}
                >
                  <span className="sp-live-pulse" />
                  <IconLiveVideo width="18" height="18" />
                  <span>{isAr ? 'الدخول للمحاضرة الآن' : 'Join Live Class'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="sp-btn-live"
                  disabled
                  title={
                    isAr
                      ? 'لا يمكن للطلاب الدخول قبل أن يقوم المدرب ببدء المحاضرة وتفعيل زر الدخول للمجموعة.'
                      : 'Students cannot enter until the trainer starts and activates the lecture room.'
                  }
                  aria-label={isAr ? 'في انتظار تفعيل المدرب' : 'Awaiting Trainer Activation'}
                >
                  <span>⏳</span>
                  <span>{isAr ? 'في انتظار تفعيل المدرب' : 'Awaiting Trainer'}</span>
                </button>
              )}

              <a
                href="https://chat.whatsapp.com/demo-tka-group"
                target="_blank"
                rel="noopener noreferrer"
                className="sp-btn-whatsapp"
                aria-label={isAr ? 'واتساب مجموعة الصف' : 'Class WhatsApp Group'}
              >
                <IconWhatsApp width="18" height="18" />
                <span>{isAr ? 'واتساب المجموعة' : 'Class Group'}</span>
              </a>

              <a
                href="https://wa.me/201000000000"
                target="_blank"
                rel="noopener noreferrer"
                className="sp-btn-support"
                aria-label={isAr ? 'واتساب الدعم الفني والأكاديمي' : 'WhatsApp Support'}
              >
                <IconWhatsApp width="18" height="18" />
                <span>{isAr ? 'الدعم الفني' : 'Support'}</span>
              </a>

              <button
                type="button"
                className="sp-btn-logout"
                onClick={() => signOut()}
                title={isAr ? 'تسجيل الخروج من الحساب الأكاديمي' : 'Sign out from academic account'}
                aria-label={isAr ? 'تسجيل الخروج' : 'Sign Out'}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                  <polyline points="16 17 21 12 16 7" />
                  <line x1="21" y1="12" x2="9" y2="12" />
                </svg>
                <span>{isAr ? 'تسجيل الخروج' : 'Sign Out'}</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------
          2. NEXT LECTURE COUNTDOWN ALERT BANNER
          ------------------------------------------------------------------ */}
      <section className="sp-lecture-banner" aria-label={isAr ? 'تنبيه المحاضرة القادمة' : 'Next Lecture Alert'}>
        <div className="sp-lecture-banner-left">
          <div className="sp-bell-badge" aria-hidden="true">
            <IconBell width="22" height="22" />
          </div>
          <div>
            <h3 className="sp-lecture-title">
              {isAr
                ? 'محاضرتك القادمة: خوارزمية تتبع المسار والروبوت الذكي'
                : 'Next Lecture: Line Tracking & Intelligent Robotics'}
            </h3>
            <p className="sp-lecture-sub">
              {isAr
                ? 'السبت القادم في تمام الساعة 06:00 مساءً بتوقيت القاهرة (القاعة الافتراضية 1)'
                : 'Next Saturday at 06:00 PM (Cairo Time) — Virtual Room 1'}
            </p>
          </div>
        </div>

        <div className="sp-lecture-banner-right">
          <div className="sp-countdown-chip">
            <IconCalendarClock width="16" height="16" />
            <span>{isAr ? 'متبقي: 3 أيام و4 ساعات' : 'In 3 days, 4 hours'}</span>
          </div>
          {financialHold.active ? (
            <button
              type="button"
              className="sp-btn-join sp-btn-hold"
              disabled
              title={isAr ? 'الدخول مقيد لوجود تعليق مالي نشط.' : 'Entry restricted due to financial hold.'}
            >
              <span>⛔ {isAr ? 'مقيد مالياً' : 'Restricted'}</span>
            </button>
          ) : hasLiveLecture ? (
            <button
              type="button"
              className="sp-btn-join"
              onClick={() => handleJoinLive(activeLiveLecture?.title, activeLiveLecture?.meetingUrl)}
            >
              <span>{isAr ? 'انضمام الآن' : 'Join Now'}</span>
              <IconChevron width="14" height="14" />
            </button>
          ) : (
            <button
              type="button"
              className="sp-btn-join"
              disabled
              title={
                isAr
                  ? 'لا يمكن للطلاب الدخول قبل أن يقوم المدرب ببدء المحاضرة وتفعيل زر الدخول للمجموعة.'
                  : 'Students cannot enter until the trainer starts and activates the lecture room.'
              }
            >
              <span>⏳ {isAr ? 'في انتظار تفعيل المدرب' : 'Awaiting Trainer'}</span>
            </button>
          )}
        </div>
      </section>

      {/* Live joined toast feedback */}
      {liveJoinedMessage && (
        <div
          role="status"
          style={{
            padding: '12px 18px',
            background: 'rgba(8, 70, 237, 0.08)',
            border: '1px solid rgba(8, 70, 237, 0.2)',
            borderRadius: 8,
            fontSize: 13,
            color: 'var(--blue)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span>{liveJoinedMessage}</span>
          <button
            type="button"
            onClick={() => setLiveJoinedMessage(null)}
            aria-label={isAr ? 'إغلاق الإشعار' : 'Close Notification'}
            style={{
              background: 'transparent',
              border: 0,
              cursor: 'pointer',
              color: 'var(--blue)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 4,
            }}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
      )}

      {/* ------------------------------------------------------------------
          3. METRIC STATS RIBBON (Modern White Capsules)
          ------------------------------------------------------------------ */}
      <section className="sp-metrics-ribbon" aria-label={isAr ? 'مؤشرات الأداء الأكاديمي' : 'Academic Performance Stats'}>
        <article className="sp-metric-capsule">
          <div className="sp-metric-icon">
            <IconCourse width="24" height="24" />
          </div>
          <div>
            <span className="sp-metric-value">{stats.coursesCount}</span>
            <h4 className="sp-metric-label">{isAr ? 'الكورسات المسجلة' : 'Registered Courses'}</h4>
            <p className="sp-metric-note">{isAr ? 'سجلات دراسية معتمدة' : 'Official Enrolled Records'}</p>
          </div>
        </article>

        <article className="sp-metric-capsule">
          <div className="sp-metric-icon">
            <IconCheckCircle width="24" height="24" />
          </div>
          <div>
            <span className="sp-metric-value">{stats.assessmentsCount}</span>
            <h4 className="sp-metric-label">{isAr ? 'التقييمات المعتمدة' : 'Approved Assessments'}</h4>
            <p className="sp-metric-note">{isAr ? 'تقييمات نهائية ومرحلية' : 'Midterm & Final Evaluations'}</p>
          </div>
        </article>

        <article className="sp-metric-capsule">
          <div className="sp-metric-icon">
            <IconAcademicBadge width="24" height="24" />
          </div>
          <div>
            <span className="sp-metric-value">
              {certificateState.status === 'issued'
                ? (isAr ? 'صادرة' : 'Issued')
                : certificateState.status === 'ready'
                ? (isAr ? 'مؤهل' : 'Ready')
                : (isAr ? 'قيد الدراسة' : 'In Progress')}
            </span>
            <h4 className="sp-metric-label">{isAr ? 'حالة الشهادة الأكاديمية' : 'Certificate Status'}</h4>
            <p className="sp-metric-note">
              {certificateState.status === 'issued'
                ? (isAr ? 'رقم الشهادة معتمد' : 'Verified Number')
                : certificateState.status === 'ready'
                ? (isAr ? 'بانتظار الاعتماد الإداري' : 'Pending Admin Issuance')
                : (isAr ? 'عتبة الاجتياز 75%' : '75% Pass Standard')}
            </p>
          </div>
        </article>
      </section>

      {/* ------------------------------------------------------------------
          4. ACADEMIC TABS SYSTEM
          ------------------------------------------------------------------ */}
      <div className="sp-tabs-container">
        {/* Navigation Tabs Bar */}
        <div className="sp-tabs-nav" role="tablist" aria-label={isAr ? 'أقسام دراسة الطالب' : 'Student Study Sections'}>
          <button
            type="button"
            role="tab"
            id="tab-lectures"
            aria-selected={activeTab === 'lectures'}
            aria-controls="panel-lectures"
            className={`sp-tab-button ${activeTab === 'lectures' ? 'active' : ''}`}
            onClick={() => setActiveTab('lectures')}
          >
            <IconCalendarClock width="18" height="18" />
            <span>{isAr ? 'المحاضرات والبث' : 'Lectures & Schedule'}</span>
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
            <IconCourse width="18" height="18" />
            <span>{isAr ? 'المقررات والمسار' : 'Courses & Path'}</span>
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
            <IconAssignment width="18" height="18" />
            <span>{isAr ? 'المهام والواجبات' : 'Assignments & Tasks'}</span>
          </button>

          <button
            type="button"
            role="tab"
            id="tab-assessments"
            aria-selected={activeTab === 'assessments'}
            aria-controls="panel-assessments"
            className={`sp-tab-button ${activeTab === 'assessments' ? 'active' : ''}`}
            onClick={() => setActiveTab('assessments')}
          >
            <IconAcademicBadge width="18" height="18" />
            <span>{isAr ? 'التقييمات والنتائج' : 'Assessments & Results'}</span>
          </button>
        </div>

        {/* Tab 1: Lectures & Schedule */}
        {activeTab === 'lectures' && (
          <section
            id="panel-lectures"
            role="tabpanel"
            aria-labelledby="tab-lectures"
            className="sp-tab-content-card"
          >
            <div className="sp-tab-header">
              <h3 className="sp-tab-title">{isAr ? 'جدول المحاضرات والحضور الأكاديمي' : 'Lectures & Attendance Schedule'}</h3>
              <p className="sp-tab-desc">
                {isAr
                  ? 'سجل مواعيد الدروس الأسبوعية وحالة الحضور المعتمدة ورابط البث المباشر لكل محاضرة.'
                  : 'Weekly lessons, attendance records, and direct virtual classroom links.'}
              </p>
            </div>

            <div className="sp-table-scroll">
              <table className="sp-data-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>{isAr ? 'عنوان المحاضرة' : 'Lecture Title'}</th>
                    <th>{isAr ? 'التاريخ والوقت' : 'Date & Time'}</th>
                    <th>{isAr ? 'حالة الحضور' : 'Attendance Status'}</th>
                    <th>{isAr ? 'القاعة الافتراضية' : 'Virtual Room'}</th>
                  </tr>
                </thead>
                <tbody>
                  {lectures.map((lec) => (
                    <tr key={lec.id}>
                      <td><strong>{lec.num}</strong></td>
                      <td>{lec.title}</td>
                      <td>{lec.dateStr} — {lec.timeStr}</td>
                      <td>
                        {lec.status === 'present' ? (
                          <span className="sp-status-chip sp-status-present">
                            <IconCheckCircle width="14" height="14" />
                            {isAr ? 'حاضر (معتمد)' : 'Present'}
                          </span>
                        ) : lec.status === 'absent' ? (
                          <span className="sp-status-chip sp-status-absent">
                            {isAr ? 'غائب' : 'Absent'}
                          </span>
                        ) : (
                          <span className="sp-status-chip sp-status-upcoming">
                            <IconCalendarClock width="14" height="14" />
                            {isAr ? 'محاضرة قادمة' : 'Upcoming'}
                          </span>
                        )}
                      </td>
                      <td>
                        {financialHold.active ? (
                          <button
                            type="button"
                            className="sp-btn-join sp-btn-hold"
                            disabled
                            title={isAr ? 'الدخول مقيد لوجود تعليق مالي' : 'Entry restricted due to financial hold'}
                          >
                            <span>⛔ {isAr ? 'مقيد مالياً' : 'Restricted'}</span>
                          </button>
                        ) : lec.lectureStatus === 'live' && lec.meetingUrl ? (
                          <button
                            type="button"
                            className="sp-btn-join"
                            style={{ background: 'var(--success)' }}
                            onClick={() => handleJoinLive(lec.title, lec.meetingUrl)}
                          >
                            <IconLiveVideo width="14" height="14" />
                            <span>{isAr ? 'دخول الغرفة' : 'Join Room'}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="sp-btn-join"
                            disabled
                            title={
                              isAr
                                ? 'لا يمكن للطلاب الدخول قبل أن يقوم المدرب ببدء المحاضرة وتفعيل زر الدخول للمجموعة.'
                                : 'Students cannot enter until the trainer starts and activates the lecture room.'
                            }
                          >
                            <span>⏳ {isAr ? 'في انتظار تفعيل المدرب' : 'Awaiting Trainer'}</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Responsive Cards (Screens <= 700px) */}
            <div className="sp-lecture-mobile-cards">
              {lectures.map((lec) => (
                <article className="sp-lecture-mobile-card" key={`mobile-${lec.id}`}>
                  <div className="sp-lmc-header">
                    <span className="sp-lmc-number">#{lec.num}</span>
                    <h4 className="sp-lmc-title">{lec.title}</h4>
                  </div>
                  <div className="sp-lmc-meta">
                    <span className="sp-lmc-time">
                      <IconCalendarClock width="14" height="14" />
                      <span>{lec.dateStr} — {lec.timeStr}</span>
                    </span>
                    {lec.status === 'present' ? (
                      <span className="sp-status-chip sp-status-present">
                        <IconCheckCircle width="14" height="14" />
                        {isAr ? 'حاضر (معتمد)' : 'Present'}
                      </span>
                    ) : lec.status === 'absent' ? (
                      <span className="sp-status-chip sp-status-absent">
                        {isAr ? 'غائب' : 'Absent'}
                      </span>
                    ) : (
                      <span className="sp-status-chip sp-status-upcoming">
                        <IconCalendarClock width="14" height="14" />
                        {isAr ? 'محاضرة قادمة' : 'Upcoming'}
                      </span>
                    )}
                  </div>
                  {financialHold.active ? (
                    <button
                      type="button"
                      className="sp-btn-join sp-btn-join-mobile sp-btn-hold"
                      disabled
                      title={isAr ? 'الدخول مقيد لوجود تعليق مالي' : 'Entry restricted due to financial hold'}
                    >
                      <span>⛔ {isAr ? 'الدخول مقيد (تعليق مالي)' : 'Access Restricted (Financial Hold)'}</span>
                    </button>
                  ) : lec.lectureStatus === 'live' && lec.meetingUrl ? (
                    <button
                      type="button"
                      className="sp-btn-join sp-btn-join-mobile"
                      style={{ background: 'var(--success)' }}
                      onClick={() => handleJoinLive(lec.title, lec.meetingUrl)}
                    >
                      <IconLiveVideo width="16" height="16" />
                      <span>{isAr ? 'دخول الغرفة الافتراضية' : 'Join Virtual Room'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="sp-btn-join sp-btn-join-mobile"
                      disabled
                      title={
                        isAr
                          ? 'لا يمكن للطلاب الدخول قبل أن يقوم المدرب ببدء المحاضرة وتفعيل زر الدخول للمجموعة.'
                          : 'Students cannot enter until the trainer starts and activates the lecture room.'
                      }
                    >
                      <span>⏳ {isAr ? 'في انتظار تفعيل المدرب' : 'Awaiting Trainer Activation'}</span>
                    </button>
                  )}
                </article>
              ))}
            </div>
          </section>
        )}

        {/* Tab 2: Courses & Academic Path */}
        {activeTab === 'courses' && (
          <section
            id="panel-courses"
            role="tabpanel"
            aria-labelledby="tab-courses"
            className="sp-tab-content-card"
          >
            <div className="sp-tab-header">
              <h3 className="sp-tab-title">{isAr ? 'المقررات والمسار الأكاديمي' : 'Enrolled Courses & Academic Track'}</h3>
              <p className="sp-tab-desc">
                {isAr
                  ? 'المقررات التي تدرسها حالياً ونسبة إنجاز المنهاج مع المستويات التي أتممتها بنجاح.'
                  : 'Current coursework, curriculum progress, and completed prerequisite tracks.'}
              </p>
            </div>

            <div className="sp-courses-grid">
              {courses.map((course) => (
                <div key={course.id} className="sp-course-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                    <h4 style={{ margin: '0 0 6px', fontSize: 16, color: 'var(--ink)' }}>{course.title}</h4>
                    <span className={`badge ${course.rawStatus === 'active' ? 'badge-success' : course.rawStatus === 'completed' ? 'badge-blue' : 'badge-warn'}`}>
                      {course.status}
                    </span>
                  </div>
                  <p style={{ margin: '4px 0 12px', fontSize: 12, color: 'var(--muted)' }}>
                    <strong>{isAr ? 'نمط الدراسة:' : 'Study Mode:'}</strong> {course.mode}
                  </p>

                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 700 }}>
                    <span>{isAr ? 'نسبة التقدم الأكاديمي' : 'Course Progress'}</span>
                    <span style={{ color: 'var(--blue)' }}>{course.progress}%</span>
                  </div>

                  <div className="sp-progress-bar-bg" aria-hidden="true">
                    <div
                      className="sp-progress-bar-fill"
                      style={{ width: `${course.progress}%` }}
                    />
                  </div>

                  <p style={{ margin: '8px 0 0', fontSize: 11, color: 'var(--muted)' }}>
                    {course.progress >= 100
                      ? (isAr ? 'أتممت متطلبات هذا المقرر بنجاح.' : 'Course completed successfully.')
                      : (isAr ? 'مستمر وفق الخطة الأكاديمية للفصل الحالي.' : 'In progress according to semester schedule.')}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Tab 3: Assignments & Submissions */}
        {activeTab === 'assignments' && (
          <section
            id="panel-assignments"
            role="tabpanel"
            aria-labelledby="tab-assignments"
            className="sp-tab-content-card"
          >
            <div className="sp-tab-header">
              <h3 className="sp-tab-title">{isAr ? 'المهام والتطبيقات العملية' : 'Assignments & Practical Projects'}</h3>
              <p className="sp-tab-desc">
                {isAr
                  ? 'تسليم مشاريع الروبوت والبرمجة ومتابعة ملاحظات المدرب ودرجات التقييم العملي.'
                  : 'Submit coding & robotics projects, review trainer notes, and check practical grades.'}
              </p>
            </div>

            <div
              role="note"
              style={{
                marginBottom: 16,
                padding: '12px 14px',
                background: 'var(--paper)',
                border: '1px solid var(--line)',
                borderRadius: 8,
                fontSize: 12,
                color: 'var(--ink)',
                lineHeight: 1.6,
              }}
            >
              <strong>{isAr ? 'ℹ️ الضوابط التشغيلية للمهام (D-36 / D-45):' : 'ℹ️ Operating Policy for Assignments (D-36 / D-45):'}</strong>{' '}
              {isAr
                ? 'تُرسل الواجبات والمشاريع العملية وتُناقش مباشرة عبر قناة WhatsApp الرسمية للمجموعة كقناة تشغيلية معتمدة وفق قرارات المنظومة، ولا تُرفع ملفات ثقيلة على الخادم في الإصدار الحالي. النموذج أدناه للمعاينة وحفظ الروابط محلياً.'
                : 'Assignments and practical projects are submitted and reviewed directly through the official group WhatsApp channel per system operating decisions; no raw files are stored on server in current release. The form below is a local preview aid.'}
            </div>

            <div className="sp-assignments-layout">
              {/* Assignments list */}
              <div>
                {assignments.map((asg) => (
                  <div key={asg.id} className="sp-assignment-card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                      <h4 style={{ margin: 0, fontSize: 15, color: 'var(--ink)' }}>{asg.title}</h4>
                      {asg.status === 'graded' ? (
                        <span className="sp-status-chip sp-status-present">
                          <IconCheckCircle width="14" height="14" />
                          {isAr ? `معتمد: ${asg.grade}` : `Graded: ${asg.grade}`}
                        </span>
                      ) : (
                        <span className="sp-status-chip sp-status-absent">
                          {isAr ? 'مطلوب التسليم' : 'Due for submission'}
                        </span>
                      )}
                    </div>

                    <p style={{ margin: '6px 0 4px', fontSize: 12, color: 'var(--muted)' }}>
                      <strong>{isAr ? 'المقرر:' : 'Course:'}</strong> {asg.courseTitle}
                    </p>
                    <p style={{ margin: 0, fontSize: 11, color: 'var(--muted)' }}>
                      <strong>{isAr ? 'الموعد النهائي:' : 'Deadline:'}</strong> {asg.dueDate}
                    </p>
                  </div>
                ))}
              </div>

              {/* Submission Box */}
              <div>
                <form className="sp-submission-box" onSubmit={handleAssignmentSubmit}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--blue)', fontWeight: 700 }}>
                    <IconUploadCloud width="20" height="20" />
                    <span>{isAr ? 'تسليم مهمة أو مشروع' : 'Submit Task / Project'}</span>
                  </div>

                  {submissionSuccessMsg && (
                    <div
                      role="status"
                      style={{
                        padding: '10px 12px',
                        background: 'var(--success-bg)',
                        border: '1px solid var(--success)',
                        borderRadius: 8,
                        fontSize: 12,
                        color: 'var(--success)',
                      }}
                    >
                      {submissionSuccessMsg}
                    </div>
                  )}

                  <div>
                    <label htmlFor="assignment-select">{isAr ? 'اختر المهمة:' : 'Select Assignment:'}</label>
                    <select
                      id="assignment-select"
                      value={submissionAssignmentId}
                      onChange={(e) => setSubmissionAssignmentId(e.target.value)}
                    >
                      {assignments.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.title}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="submission-url">{isAr ? 'رابط المشروع (GitHub / Drive):' : 'Project Link (GitHub / Drive):'}</label>
                    <input
                      id="submission-url"
                      type="url"
                      required
                      placeholder="https://..."
                      value={submissionUrl}
                      onChange={(e) => setSubmissionUrl(e.target.value)}
                    />
                  </div>

                  <div>
                    <label htmlFor="submission-notes">{isAr ? 'ملاحظات إضافية للمدرب:' : 'Notes for Trainer:'}</label>
                    <textarea
                      id="submission-notes"
                      rows={3}
                      placeholder={isAr ? 'اكتب ملاحظاتك هنا...' : 'Write notes here...'}
                      value={submissionNotes}
                      onChange={(e) => setSubmissionNotes(e.target.value)}
                    />
                  </div>

                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                    <button type="submit" className="sp-btn-submit">
                      <IconUploadCloud width="16" height="16" />
                      <span>{isAr ? 'تسجيل الرابط محلياً (معاينة)' : 'Save Link Locally (Preview)'}</span>
                    </button>
                    <a
                      href="https://chat.whatsapp.com/tka-demo-group"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="sp-btn-submit"
                      style={{
                        background: '#25d366',
                        color: '#fff',
                        textDecoration: 'none',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 6,
                      }}
                    >
                      <IconWhatsApp width="16" height="16" />
                      <span>{isAr ? 'إرسال لمجموعة WhatsApp' : 'Submit via WhatsApp'}</span>
                    </a>
                  </div>
                </form>
              </div>
            </div>
          </section>
        )}

        {/* Tab 4: Assessments & Results */}
        {activeTab === 'assessments' && (
          <section
            id="panel-assessments"
            role="tabpanel"
            aria-labelledby="tab-assessments"
            className="sp-tab-content-card"
          >
            <div className="sp-tab-header">
              <h3 className="sp-tab-title">{isAr ? 'التقييمات والنتائج ومعايير الشهادة' : 'Assessments, Grades & Certification'}</h3>
              <p className="sp-tab-desc">
                {isAr
                  ? 'بيان درجات الطالب التفصيلية، وتحقيق عتبة الـ 75% المطلوبة لإصدار الشهادة الأكاديمية الرسمية.'
                  : 'Detailed breakdown of student grades and verification of the 75% graduation threshold.'}
              </p>
            </div>

            {/* Live Certificate Status Card (3 Authentic States) */}
            {certificateState.status === 'issued' ? (
              <div
                className="sp-assessment-score-card"
                style={{
                  background: 'var(--success-bg)',
                  borderColor: 'rgba(5, 150, 105, 0.3)',
                  flexDirection: 'column',
                  alignItems: 'stretch',
                  gap: 16,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                    <div className="sp-score-circle" style={{ background: 'var(--success)', color: '#fff' }}>
                      <IconAcademicBadge width="28" height="28" />
                    </div>
                    <div>
                      <span className="badge badge-success" style={{ marginBottom: 6 }}>
                        <IconCheckCircle width="14" height="14" />
                        {isAr ? 'صدرت الشهادة رسمياً' : 'Certificate Officially Issued'}
                      </span>
                      <h4 style={{ margin: '4px 0 2px', fontSize: 18, color: 'var(--ink)' }}>
                        {certificateState.courseTitle}
                      </h4>
                      <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>
                        {isAr ? 'تم توثيق وإصدار الشهادة الأكاديمية بنجاح من إدارة المنصة.' : 'Academic certificate has been officially issued and verified.'}
                      </p>
                    </div>
                  </div>

                  <div style={{ textAlign: isAr ? 'left' : 'right' }}>
                    <div style={{ fontSize: 12, color: 'var(--muted)' }}>{isAr ? 'رقم الشهادة الأكاديمية:' : 'Certificate Number:'}</div>
                    <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--ink)', letterSpacing: '0.05em' }}>
                      {certificateState.certificateNumber}
                    </div>
                    {certificateState.issuedAt && (
                      <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>
                        {isAr ? 'تاريخ الإصدار:' : 'Issued:'} {new Date(certificateState.issuedAt).toLocaleDateString(isAr ? 'ar-EG' : 'en-US')}
                      </div>
                    )}
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: 12, borderTop: '1px solid rgba(5, 150, 105, 0.2)' }}>
                  <Link
                    to={href(`/certificate?cert=${encodeURIComponent(certificateState.certificateNumber || '')}`)}
                    className="btn btn-primary"
                    style={{ gap: 8 }}
                  >
                    <IconAcademicBadge width="16" height="16" />
                    <span>{isAr ? 'اطّلع على شهادتك' : 'View Your Certificate'}</span>
                  </Link>
                </div>
              </div>
            ) : certificateState.status === 'ready' ? (
              <div className="sp-assessment-score-card">
                <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                  <div className="sp-score-circle">
                    <span className="sp-score-circle-num">{certificateState.score ?? 75}</span>
                    <span className="sp-score-circle-label">{isAr ? 'من 100' : '/ 100'}</span>
                  </div>
                  <div>
                    <h4 style={{ margin: '0 0 4px', fontSize: 16, color: 'var(--success)' }}>
                      {isAr ? 'مستوفي شروط الاجتياز والشهادة بنجاح' : 'Qualified for Certified Graduation'}
                    </h4>
                    <p style={{ margin: 0, fontSize: 12, color: 'var(--ink)' }}>
                      {isAr
                        ? `حصلت على ${certificateState.score ?? 75}% وتجاوزت عتبة الـ 75% المعتمدة. تم اعتماد التقييم النهائي وجاري إصدار الشهادة من إدارة الأكاديمية.`
                        : `Achieved ${certificateState.score ?? 75}%, surpassing the required 75% standard. Final assessment is approved; certificate issuance pending admin review.`}
                    </p>
                  </div>
                </div>

                <div className="badge badge-success" style={{ fontSize: 13, padding: '8px 14px' }}>
                  <IconCheckCircle width="16" height="16" />
                  <span>{isAr ? 'مؤهل لإصدار الشهادة' : 'Ready for Issuance'}</span>
                </div>
              </div>
            ) : (
              <div
                className="sp-assessment-score-card"
                style={{
                  background: 'var(--paper)',
                  borderColor: 'var(--line)',
                  flexDirection: 'column',
                  alignItems: 'stretch',
                  gap: 14,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                    <div className="sp-score-circle" style={{ background: 'var(--paper)', borderColor: 'var(--line)', color: 'var(--muted)' }}>
                      <span className="sp-score-circle-num">{certificateState.score !== undefined ? certificateState.score : '—'}</span>
                      <span className="sp-score-circle-label">{isAr ? 'الدرجة الحالية' : 'Current Grade'}</span>
                    </div>
                    <div>
                      <h4 style={{ margin: '0 0 4px', fontSize: 16, color: 'var(--ink)' }}>
                        {isAr ? 'متطلبات استحقاق الشهادة الأكاديمية' : 'Graduation & Certification Requirements'}
                      </h4>
                      <p style={{ margin: 0, fontSize: 12, color: 'var(--muted)' }}>
                        {isAr
                          ? 'يشترط لإصدار الشهادة الرسمية استكمال كافة المتطلبات الأكاديمية الموضحة أدناه واعتمادها.'
                          : 'Official certificate issuance requires completing and approving all criteria below.'}
                      </p>
                    </div>
                  </div>

                  <div className="badge badge-warn" style={{ fontSize: 13, padding: '8px 14px' }}>
                    <IconCalendarClock width="16" height="16" />
                    <span>{isAr ? 'قيد الدراسة ومتابعة المتطلبات' : 'Requirements In Progress'}</span>
                  </div>
                </div>

                {certificateState.missingRequirements.length > 0 && (
                  <div style={{ paddingTop: 10, borderTop: '1px solid var(--line)' }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink)', marginBottom: 8 }}>
                      {isAr ? 'المتطلبات المتبقية لاستحقاق الشهادة:' : 'Pending Requirements Checklist:'}
                    </div>
                    <ul style={{ margin: 0, paddingInlineStart: 20, display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {certificateState.missingRequirements.map((req, idx) => (
                        <li key={idx} style={{ fontSize: 12, color: 'var(--muted)' }}>
                          <span style={{ marginInlineEnd: 6, color: 'var(--warn)' }}>⏳</span>
                          <strong>{req}</strong>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {/* Component breakdown */}
            <h4 style={{ margin: '16px 0 8px', fontSize: 14, color: 'var(--ink)' }}>
              {isAr ? 'معايير التقييم الأكاديمي المعتمد ولائحة الاجتياز:' : 'Academic Grading & Certification Standards:'}
            </h4>

            <div className="sp-components-grid">
              <div className="sp-component-box">
                <span>{isAr ? 'الحضور والمشاركة والتفاعل' : 'Attendance & Engagement'}</span>
                <strong>{isAr ? '20% من الإجمالي' : '20% of Total'}</strong>
              </div>

              <div className="sp-component-box">
                <span>{isAr ? 'التطبيقات العملية والمهام' : 'Practical Tasks & Labs'}</span>
                <strong>{isAr ? '40% من الإجمالي' : '40% of Total'}</strong>
              </div>

              <div className="sp-component-box">
                <span>{isAr ? 'المشروع النهائي والعرض' : 'Final Project & Demo'}</span>
                <strong>{isAr ? '40% من الإجمالي' : '40% of Total'}</strong>
              </div>
            </div>

            <p style={{ margin: '14px 0 0', fontSize: 12, color: 'var(--muted)' }}>
              * {isAr
                ? 'تخضع كافة الدرجات للاعتماد النهائي من المشرف الأكاديمي. عتبة استحقاق الشهادة الرسمية هي 75% كحد أدنى في التقييم النهائي المعتمد.'
                : 'All assessments are verified under academic supervisory governance. Minimum certification threshold is 75% on the approved final evaluation.'}
            </p>
          </section>
        )}
      </div>
    </div>
  );
}
