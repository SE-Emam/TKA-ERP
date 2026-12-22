import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabase/client';
import { useAuth } from '../auth/AuthProvider';
import { useLocale } from '../../i18n/locale';
import { StatusPanel } from '../../components/shared/StatusPanel';
import { useModalTrap } from '../../hooks/useModalTrap';
import { AdmissionsActionManager } from '../admissions/AdmissionsActionManager';
import { FinanceOperationsManager } from '../finance/FinanceOperationsManager';
import {
  IconCheckCircle,
  IconCreditCard,
  IconFileText,
  IconHourglass,
  IconPlus,
  IconShieldCheck,
  IconUsers,
  IconX,
} from '../student/icons';
import { translateGroupStatus, translateLessonStatus } from '../../i18n/status';
import { useSupervisorGrants } from './useSupervisorGrants';
import { SupervisorExcuseQueue } from './SupervisorExcuseQueue';
import { grantAllowsEnrollmentManage, isGroupOnlyManageScope } from './enrollmentScope';
import './supervisor-operations.css';

interface AuditLesson {
  id: string;
  starts_at: string | null;
  ended_at: string | null;
  status: string;
  group_id: string;
  group?: {
    code: string;
    level_name: string;
    course?: { title: string } | null;
  } | null;
}

interface ScopeGroup {
  id: string;
  code: string;
  level_name: string;
  status: string;
  planned_lessons: number;
  lesson_minutes: number;
  course_title: string;
  course_id: string;
}

interface TrainerOption {
  trainer_id: string;
  display_name: string;
}

interface GroupTrainer {
  group_id: string;
  assignment_id: string;
  trainer_id: string;
  trainer_name: string;
  subject: string;
}

interface GroupMember {
  membership_id: string;
  enrollment_id: string;
  student_id: string;
  student_name: string;
}

interface SupervisorEnrollment {
  enrollment_id: string;
  student_id: string;
  student_name: string;
  course_id: string;
  course_title: string;
  status: string;
  started_at: string | null;
  group_id: string | null;
  group_code: string | null;
  membership_id: string | null;
}

export type DeskTab = 'admissions' | 'students' | 'groups' | 'finance' | 'attendance' | 'excuses' | 'grants';

export function SupervisorOperationsDesk({ initialTab }: { initialTab?: DeskTab } = {}) {
  const { user } = useAuth();
  const { t, locale } = useLocale();
  const {
    grants,
    loading: grantsLoading,
    error: grantsError,
    isAdmin,
    has,
    scopeTypesFor,
  } = useSupervisorGrants();

  const [lessonsForAudit, setLessonsForAudit] = useState<AuditLesson[]>([]);
  const [groups, setGroups] = useState<ScopeGroup[]>([]);
  const [courses, setCourses] = useState<{ id: string; title: string }[]>([]);
  const [trainers, setTrainers] = useState<TrainerOption[]>([]);
  const [groupTrainers, setGroupTrainers] = useState<Record<string, GroupTrainer[]>>({});
  const [enrollments, setEnrollments] = useState<SupervisorEnrollment[]>([]);
  const [enrollmentsLoading, setEnrollmentsLoading] = useState(false);
  // A failed load is not an empty scope: keep the two apart so the tab never
  // shows a restricted notice next to "no enrollments" at the same time.
  const [enrollmentsError, setEnrollmentsError] = useState<string | null>(null);
  const [enrollStudentId, setEnrollStudentId] = useState('');
  const [enrollCourseId, setEnrollCourseId] = useState('');
  const [enrollingStudent, setEnrollingStudent] = useState(false);
  const [studentActionNotice, setStudentActionNotice] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);
  const [studentActionBusy, setStudentActionBusy] = useState<string | null>(null);
  const [placeGroupDraft, setPlaceGroupDraft] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  // Active desk tab
  const [activeTab, setActiveTab] = useState<DeskTab>(initialTab ?? 'admissions');
  // S-3: a deep link to a tab the grants do not cover must say so instead of
  // silently landing on another tab.
  const [routeNoticeDismissed, setRouteNoticeDismissed] = useState(false);

  // Manual intake state (requires admissions.review)
  const [intakeAccountId, setIntakeAccountId] = useState('');
  const [intakeCourseId, setIntakeCourseId] = useState('');
  const [creatingIntake, setCreatingIntake] = useState(false);
  const [intakeError, setIntakeError] = useState<string | null>(null);
  const [admissionsKey, setAdmissionsKey] = useState(0);

  // Trainer assignment modal (requires groups.manage)
  const [assignGroup, setAssignGroup] = useState<ScopeGroup | null>(null);
  const [assignTrainerId, setAssignTrainerId] = useState('');
  const [assignSubject, setAssignSubject] = useState('Computer Science');
  const [assigning, setAssigning] = useState(false);
  const [assignError, setAssignError] = useState<string | null>(null);
  const assignModal = useModalTrap(Boolean(assignGroup), () => setAssignGroup(null));

  // Members / transfer modal (requires groups.manage)
  const [membersGroup, setMembersGroup] = useState<ScopeGroup | null>(null);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [membersLoading, setMembersLoading] = useState(false);
  const [transferMember, setTransferMember] = useState<GroupMember | null>(null);
  const [transferTargetId, setTransferTargetId] = useState('');
  const [transferring, setTransferring] = useState(false);
  const [membersError, setMembersError] = useState<string | null>(null);
  const membersModal = useModalTrap(Boolean(membersGroup), () => {
    setMembersGroup(null);
    setTransferMember(null);
  });

  // Attendance approval modal (admin only: trainers own attendance approval)
  const [auditLessonModal, setAuditLessonModal] = useState<AuditLesson | null>(null);
  const [approving, setApproving] = useState(false);
  const auditModal = useModalTrap(Boolean(auditLessonModal), () => setAuditLessonModal(null));

  // Create group modal (requires groups.manage on course/all scope)
  const [createGroupOpen, setCreateGroupOpen] = useState(false);
  const [createCourseId, setCreateCourseId] = useState('');
  const [createCode, setCreateCode] = useState('');
  const [createLevelName, setCreateLevelName] = useState('');
  const [createPlannedLessons, setCreatePlannedLessons] = useState(12);
  const [createLessonMinutes, setCreateLessonMinutes] = useState(60);
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [createGroupError, setCreateGroupError] = useState<string | null>(null);
  const createGroupModal = useModalTrap(createGroupOpen, () => setCreateGroupOpen(false));

  // Create course modal (requires courses.manage)
  const [createCourseOpen, setCreateCourseOpen] = useState(false);
  const [courseTitle, setCourseTitle] = useState('');
  const [courseSlug, setCourseSlug] = useState('');
  const [creatingCourse, setCreatingCourse] = useState(false);
  const [createCourseError, setCreateCourseError] = useState<string | null>(null);
  const createCourseModal = useModalTrap(createCourseOpen, () => setCreateCourseOpen(false));

  // Add trainer role modal (requires trainers.manage)
  const [addTrainerOpen, setAddTrainerOpen] = useState(false);
  const [trainerAccountId, setTrainerAccountId] = useState('');
  const [addingTrainerRole, setAddingTrainerRole] = useState(false);
  const [trainerRoleError, setTrainerRoleError] = useState<string | null>(null);
  const [trainersVersion, setTrainersVersion] = useState(0);
  const addTrainerModal = useModalTrap(addTrainerOpen, () => setAddTrainerOpen(false));

  const canReviewAdmissions = has('admissions.review', { type: 'admissions', id: null });
  const canViewGroups = has('groups.view') || has('groups.manage');
  const canManageGroups = has('groups.manage');
  const canManageCourses = has('courses.manage');
  const canManageTrainers = has('trainers.manage');
  const canApproveAttendance = has('attendance.approve');
  const canUseGroupsTab = canViewGroups || canManageCourses || canManageTrainers;
  const canViewStudents =
    has('students.view') || has('enrollments.view') || has('enrollments.manage');
  // A supervisor whose student scope is one group sees a student only once that
  // student is placed in the group; say so instead of implying an empty scope.
  const studentScopeTypes = [
    ...scopeTypesFor('students.view'),
    ...scopeTypesFor('enrollments.view'),
    ...scopeTypesFor('enrollments.manage'),
  ];
  const groupOnlyStudentScope =
    !isAdmin &&
    studentScopeTypes.length > 0 &&
    !studentScopeTypes.includes('all') &&
    !studentScopeTypes.includes('course');
  // The write RPCs check course scope, so a group-scoped manage grant can only
  // read. Render the controls when the grant can actually carry them out, and
  // say why when it cannot.
  const enrollmentManageScopes = scopeTypesFor('enrollments.manage');
  const canManageEnrollments = grantAllowsEnrollmentManage(enrollmentManageScopes, isAdmin);
  const manageGroupScopeOnly = isGroupOnlyManageScope(enrollmentManageScopes, isAdmin);
  const canPlaceStudents = has('groups.manage');
  const canViewFinance =
    has('finance.view') || has('finance.manage') || has('finance.dues') || has('finance.payments');
  const canManageFinance =
    has('finance.manage') || has('finance.dues') || has('finance.payments');

  const groupManageScopes = scopeTypesFor('groups.manage');
  const canCreateGroup =
    isAdmin || groupManageScopes.includes('all') || groupManageScopes.includes('course');

  const tabs = useMemo(() => {
    const items: { id: DeskTab; label: string; icon: typeof IconFileText }[] = [];
    if (canReviewAdmissions) {
      items.push({
        id: 'admissions',
        label: locale === 'ar' ? 'مراجعة طلبات القبول' : 'Admissions Review',
        icon: IconFileText,
      });
    }
    if (canViewStudents) {
      items.push({
        id: 'students',
        label: locale === 'ar' ? 'الطلاب والتسجيلات' : 'Students & Enrollments',
        icon: IconUsers,
      });
    }
    if (canUseGroupsTab) {
      items.push({
        id: 'groups',
        label: locale === 'ar' ? 'المجموعات والتسكين' : 'Groups & Allocation',
        icon: IconUsers,
      });
    }
    if (canViewFinance) {
      items.push({
        id: 'finance',
        label: locale === 'ar' ? 'المالية والتحصيل' : 'Finance & Collection',
        icon: IconCreditCard,
      });
    }
    if (isAdmin || canApproveAttendance) {
      items.push({
        id: 'attendance',
        label: locale === 'ar' ? 'تدقيق الحضور' : 'Attendance Audit',
        icon: IconCheckCircle,
      });
    }
    if (isAdmin || canApproveAttendance) {
      items.push({
        id: 'excuses',
        label: locale === 'ar' ? 'أعذار الغياب' : 'Absence Excuses',
        icon: IconFileText,
      });
    }
    items.push({
      id: 'grants',
      label: locale === 'ar' ? 'سجل الصلاحيات' : 'Active Grants',
      icon: IconShieldCheck,
    });
    return items;
  }, [canReviewAdmissions, canViewStudents, canUseGroupsTab, canViewFinance, isAdmin, canApproveAttendance, locale]);

  // Keep the active tab valid after grants load/revoke.
  useEffect(() => {
    if (!tabs.some((tab) => tab.id === activeTab)) {
      setActiveTab(tabs[0]?.id ?? 'grants');
    }
  }, [tabs, activeTab]);

  // Deep links such as /supervisor/finance open the matching tab.
  useEffect(() => {
    if (initialTab && tabs.some((tab) => tab.id === initialTab)) {
      setActiveTab(initialTab);
    }
  }, [initialTab, tabs]);

  async function loadDeskData() {
    if (!supabase || !user) return;
    setLoading(true);
    setError(null);

    try {
      const jobs: Promise<void>[] = [];

      if (canViewGroups) {
        jobs.push(
          (async () => {
            const { data, error: groupsError } = await supabase!
              .from('groups')
              .select('id, course_id, code, level_name, status, planned_lessons, lesson_minutes, course:courses(title)')
              .order('code');

            if (groupsError) throw groupsError;

            setGroups(
              (data ?? []).map((group: any) => ({
                id: group.id,
                course_id: group.course_id,
                code: group.code,
                level_name: group.level_name,
                status: group.status,
                planned_lessons: group.planned_lessons,
                lesson_minutes: group.lesson_minutes,
                course_title: group.course?.title || (locale === 'ar' ? 'مقرر معتمد' : 'Course'),
              })),
            );
          })(),
        );
      }

      if (isAdmin || canApproveAttendance) {
        jobs.push(
          (async () => {
            const { data, error: lessonsError } = await supabase!
              .from('lessons')
              .select('id, starts_at, ended_at, status, group_id, group:groups(code, level_name, course:courses(title))')
              .order('starts_at', { ascending: false });

            if (lessonsError) throw lessonsError;

            setLessonsForAudit(
              (data ?? []).map((lesson: any) => ({
                id: lesson.id,
                starts_at: lesson.starts_at,
                ended_at: lesson.ended_at,
                status: lesson.status,
                group_id: lesson.group_id,
                group: Array.isArray(lesson.group) ? lesson.group[0] : lesson.group,
              })),
            );
          })(),
        );
      }

      await Promise.all(jobs);
    } catch (err: any) {
      setError(err?.message || String(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadDeskData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, canViewGroups, isAdmin, canApproveAttendance, locale]);

  // Courses feed the group form, the manual-intake form, and course creation.
  useEffect(() => {
    if ((!canCreateGroup && !canReviewAdmissions && !canManageCourses && !canManageEnrollments) || !supabase) return;
    let cancelled = false;
    (async () => {
      const { data, error: coursesError } = await supabase
        .from('courses')
        .select('id, title')
        .order('title');
      if (cancelled) return;
      if (!coursesError) {
        const list = data ?? [];
        setCourses(list);
        setCreateCourseId((current) => current || list[0]?.id || '');
        setIntakeCourseId((current) => current || list[0]?.id || '');
        setEnrollCourseId((current) => current || list[0]?.id || '');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [canCreateGroup, canReviewAdmissions, canManageCourses, canManageEnrollments]);

  // Trainers available for assignment, only when groups.manage is granted.
  useEffect(() => {
    if (!canManageGroups || !supabase) return;
    let cancelled = false;
    (async () => {
      const { data, error: trainersError } = await supabase.rpc('list_assignable_trainers');
      if (cancelled || trainersError) return;
      const list = ((data ?? []) as TrainerOption[]).map((row) => ({
        trainer_id: row.trainer_id,
        display_name: row.display_name,
      }));
      setTrainers(list);
    })();
    return () => {
      cancelled = true;
    };
  }, [canManageGroups, trainersVersion]);

  // Current trainer per group, scoped by the same grant.
  useEffect(() => {
    if (!canViewGroups || !supabase || groups.length === 0) {
      setGroupTrainers({});
      return;
    }
    let cancelled = false;
    (async () => {
      const { data, error: assignmentsError } = await supabase.rpc('list_group_trainers', {
        p_group_ids: groups.map((group) => group.id),
      });
      if (cancelled || assignmentsError) return;
      const map: Record<string, GroupTrainer[]> = {};
      ((data ?? []) as GroupTrainer[]).forEach((row) => {
        map[row.group_id] = [...(map[row.group_id] ?? []), row];
      });
      setGroupTrainers(map);
    })();
    return () => {
      cancelled = true;
    };
  }, [canViewGroups, groups]);

  // Students/enrollments load through one grant-checked RPC. The RPC filters
  // every row to the courses the supervisor may see, so the tab can never
  // widen beyond the granted scope even though it renders client-side.
  async function loadEnrollments() {
    if (!supabase || !canViewStudents) {
      setEnrollments([]);
      return;
    }
    setEnrollmentsLoading(true);
    setEnrollmentsError(null);
    try {
      const { data, error: rpcError } = await supabase.rpc('list_supervisor_enrollments');
      if (rpcError) throw rpcError;
      setEnrollments((data ?? []) as SupervisorEnrollment[]);
    } catch (err: any) {
      setEnrollments([]);
      setEnrollmentsError(err?.message || String(err));
    } finally {
      setEnrollmentsLoading(false);
    }
  }

  useEffect(() => {
    void loadEnrollments();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, canViewStudents]);

  async function handleEnrollStudent() {
    if (!supabase || !canManageEnrollments) return;
    if (!enrollStudentId.trim() || !enrollCourseId) {
      setStudentActionNotice({
        kind: 'error',
        message:
          locale === 'ar'
            ? 'أدخل معرف حساب الطالب واختر الكورس.'
            : 'Enter the student account ID and choose a course.',
      });
      return;
    }
    setEnrollingStudent(true);
    setStudentActionNotice(null);
    try {
      const { error: rpcError } = await supabase.rpc('enroll_student_in_course', {
        p_student_id: enrollStudentId.trim(),
        p_course_id: enrollCourseId,
      });
      if (rpcError) throw rpcError;
      setStudentActionNotice({
        kind: 'success',
        message:
          locale === 'ar'
            ? 'تم تسجيل الطالب في الكورس. يظهر التسجيل الآن في الجدول بحالته الفعلية.'
            : 'Student enrolled. The enrollment now appears in the table with its real status.',
      });
      setEnrollStudentId('');
      await loadEnrollments();
    } catch (err: any) {
      setStudentActionNotice({ kind: 'error', message: err?.message || String(err) });
    } finally {
      setEnrollingStudent(false);
    }
  }

  async function handleSetEnrollmentStatus(enrollment: SupervisorEnrollment, nextStatus: string) {
    if (!supabase || !canManageEnrollments) return;
    setStudentActionBusy(enrollment.enrollment_id);
    setStudentActionNotice(null);
    try {
      const { error: rpcError } = await supabase.rpc('set_enrollment_status', {
        p_enrollment_id: enrollment.enrollment_id,
        p_status: nextStatus,
      });
      if (rpcError) throw rpcError;
      setStudentActionNotice({
        kind: 'success',
        message:
          locale === 'ar'
            ? `تم تحديث حالة تسجيل (${enrollment.student_name}) إلى ${nextStatus}.`
            : `Enrollment status for (${enrollment.student_name}) set to ${nextStatus}.`,
      });
      await loadEnrollments();
    } catch (err: any) {
      setStudentActionNotice({ kind: 'error', message: err?.message || String(err) });
    } finally {
      setStudentActionBusy(null);
    }
  }

  async function handlePlaceStudent(enrollment: SupervisorEnrollment) {
    if (!supabase || !canPlaceStudents) return;
    const groupId = placeGroupDraft[enrollment.enrollment_id];
    if (!groupId) {
      setStudentActionNotice({
        kind: 'error',
        message: locale === 'ar' ? 'اختر المجموعة أولاً.' : 'Choose a group first.',
      });
      return;
    }
    setStudentActionBusy(enrollment.enrollment_id);
    setStudentActionNotice(null);
    try {
      const { error: rpcError } = await supabase.rpc('place_student_in_group', {
        p_enrollment_id: enrollment.enrollment_id,
        p_group_id: groupId,
      });
      if (rpcError) throw rpcError;
      setStudentActionNotice({
        kind: 'success',
        message:
          locale === 'ar'
            ? `تم تسكين (${enrollment.student_name}) في المجموعة المختارة.`
            : `(${enrollment.student_name}) placed in the selected group.`,
      });
      setPlaceGroupDraft((current) => ({ ...current, [enrollment.enrollment_id]: '' }));
      await loadEnrollments();
      await loadDeskData();
    } catch (err: any) {
      setStudentActionNotice({ kind: 'error', message: err?.message || String(err) });
    } finally {
      setStudentActionBusy(null);
    }
  }

  async function handleApproveAttendance(lessonId: string) {
    if (!supabase) return;
    setApproving(true);
    setActionNotice(null);
    try {
      const { error: rpcError } = await supabase.rpc('approve_lesson_attendance', {
        p_lesson_id: lessonId,
      });

      if (rpcError) throw rpcError;

      setActionNotice({
        kind: 'success',
        message:
          locale === 'ar'
            ? 'تم اعتماد وتوثيق كشف الحضور بنجاح. السجلات الآن مقفلة ومحمية من أي تعديل لاحق.'
            : 'Attendance roster approved and locked successfully.',
      });
      setAuditLessonModal(null);
      await loadDeskData();
    } catch (err: any) {
      setActionNotice({
        kind: 'error',
        message: err?.message || String(err),
      });
    } finally {
      setApproving(false);
    }
  }

  async function handleCreateGroup() {
    if (!supabase) return;
    if (!createCourseId || !createCode.trim() || !createLevelName.trim()) {
      setCreateGroupError(
        locale === 'ar'
          ? 'يرجى استيفاء المقرر وكود المجموعة والمستوى.'
          : 'Please provide the course, group code, and level.',
      );
      return;
    }
    if (createPlannedLessons <= 0 || createLessonMinutes <= 0) {
      setCreateGroupError(
        locale === 'ar' ? 'عدد المحاضرات ومدتها يجب أن يكونا أكبر من صفر.' : 'Lessons and minutes must be positive.',
      );
      return;
    }

    setCreatingGroup(true);
    setCreateGroupError(null);
    try {
      const { error: rpcError } = await supabase.rpc('create_group', {
        p_course_id: createCourseId,
        p_code: createCode.trim(),
        p_level_name: createLevelName.trim(),
        p_planned_lessons: Number(createPlannedLessons),
        p_lesson_minutes: Number(createLessonMinutes),
        p_status: 'open',
      });

      if (rpcError) throw rpcError;

      setActionNotice({
        kind: 'success',
        message:
          locale === 'ar'
            ? `تم إنشاء المجموعة (${createCode.trim()}) بنجاح.`
            : `Group (${createCode.trim()}) created successfully.`,
      });
      setCreateGroupOpen(false);
      setCreateCode('');
      setCreateLevelName('');
      setCreatePlannedLessons(12);
      setCreateLessonMinutes(60);
      await loadDeskData();
    } catch (err: any) {
      setCreateGroupError(err?.message || String(err));
    } finally {
      setCreatingGroup(false);
    }
  }

  async function handleCreateCourse() {
    if (!supabase) return;
    if (!courseTitle.trim() || !courseSlug.trim()) {
      setCreateCourseError(
        locale === 'ar'
          ? 'يرجى إدخال عنوان الكورس والرمز (slug).'
          : 'Please provide the course title and slug.',
      );
      return;
    }
    setCreatingCourse(true);
    setCreateCourseError(null);
    try {
      const { error: rpcError } = await supabase.rpc('create_course', {
        p_title: courseTitle.trim(),
        p_slug: courseSlug.trim(),
        p_program_id: null,
        p_mode: 'approval_required',
      });
      if (rpcError) throw rpcError;

      setActionNotice({
        kind: 'success',
        message:
          locale === 'ar'
            ? `تم إنشاء الكورس (${courseTitle.trim()}) بنجاح.`
            : `Course (${courseTitle.trim()}) created successfully.`,
      });
      setCreateCourseOpen(false);
      setCourseTitle('');
      setCourseSlug('');

      const { data } = await supabase.from('courses').select('id, title').order('title');
      if (data) {
        setCourses(data);
        setCreateCourseId((current) => current || data[0]?.id || '');
        setIntakeCourseId((current) => current || data[0]?.id || '');
      }
      await loadDeskData();
    } catch (err: any) {
      setCreateCourseError(err?.message || String(err));
    } finally {
      setCreatingCourse(false);
    }
  }

  async function handleAddTrainerRole() {
    if (!supabase) return;
    if (!trainerAccountId.trim()) {
      setTrainerRoleError(
        locale === 'ar' ? 'يرجى إدخال معرف حساب المستخدم.' : 'Please enter the account ID.',
      );
      return;
    }
    setAddingTrainerRole(true);
    setTrainerRoleError(null);
    try {
      const { error: rpcError } = await supabase.rpc('assign_trainer_role', {
        p_user_id: trainerAccountId.trim(),
      });
      if (rpcError) throw rpcError;

      setActionNotice({
        kind: 'success',
        message:
          locale === 'ar'
            ? 'تم منح دور المدرب للحساب. يمكنك الآن إسناده إلى مجموعة.'
            : 'Trainer role granted. You can now assign the account to a group.',
      });
      setAddTrainerOpen(false);
      setTrainerAccountId('');
      setTrainersVersion((current) => current + 1);
    } catch (err: any) {
      setTrainerRoleError(err?.message || String(err));
    } finally {
      setAddingTrainerRole(false);
    }
  }

  async function handleCreateIntake() {
    if (!supabase) return;
    if (!intakeAccountId.trim() || !intakeCourseId) {
      setIntakeError(
        locale === 'ar'
          ? 'يرجى إدخال معرف حساب الطالب واختيار الكورس.'
          : 'Provide the student account ID and select a course.',
      );
      return;
    }

    setCreatingIntake(true);
    setIntakeError(null);
    try {
      const { error: rpcError } = await supabase.rpc('create_manual_admission', {
        p_applicant_user_id: intakeAccountId.trim(),
        p_course_id: intakeCourseId,
        p_kind: 'student_course',
      });
      if (rpcError) throw rpcError;

      setActionNotice({
        kind: 'success',
        message:
          locale === 'ar'
            ? 'تم تسجيل طلب الالتحاق اليدوي. يمكنك الآن اعتماده وتسكينه من قائمة الطلبات.'
            : 'Manual intake recorded. Review and place it from the admissions list.',
      });
      setIntakeAccountId('');
      setAdmissionsKey((current) => current + 1);
      await loadDeskData();
    } catch (err: any) {
      setIntakeError(err?.message || String(err));
    } finally {
      setCreatingIntake(false);
    }
  }

  function openAssignModal(group: ScopeGroup) {
    setAssignGroup(group);
    setAssignError(null);
    setAssignTrainerId(trainers[0]?.trainer_id ?? '');
    setAssignSubject(groupTrainers[group.id]?.[0]?.subject ?? 'Computer Science');
  }

  async function handleAssignTrainer() {
    if (!supabase || !assignGroup || !assignTrainerId) {
      setAssignError(
        locale === 'ar' ? 'يرجى اختيار مدرب معتمد.' : 'Please select an approved trainer.',
      );
      return;
    }
    setAssigning(true);
    setAssignError(null);
    try {
      const { error: rpcError } = await supabase.rpc('assign_trainer_to_group', {
        p_group_id: assignGroup.id,
        p_trainer_id: assignTrainerId,
        p_subject: assignSubject.trim() || 'Computer Science',
      });
      if (rpcError) throw rpcError;

      setActionNotice({
        kind: 'success',
        message:
          locale === 'ar'
            ? `تم إسناد المدرب إلى المجموعة (${assignGroup.code}) بنجاح.`
            : `Trainer assigned to group (${assignGroup.code}) successfully.`,
      });
      setAssignGroup(null);
      await loadDeskData();
    } catch (err: any) {
      setAssignError(err?.message || String(err));
    } finally {
      setAssigning(false);
    }
  }

  async function openMembersModal(group: ScopeGroup) {
    if (!supabase) return;
    setMembersGroup(group);
    setMembers([]);
    setMembersError(null);
    setTransferMember(null);
    setMembersLoading(true);
    try {
      const { data, error: rpcError } = await supabase.rpc('list_group_members', {
        p_group_id: group.id,
      });
      if (rpcError) throw rpcError;
      setMembers((data ?? []) as GroupMember[]);
    } catch (err: any) {
      setMembersError(err?.message || String(err));
    } finally {
      setMembersLoading(false);
    }
  }

  async function handleTransfer() {
    if (!supabase || !transferMember || !transferTargetId) {
      setMembersError(
        locale === 'ar' ? 'يرجى اختيار المجموعة الهدف.' : 'Please select a target group.',
      );
      return;
    }
    setTransferring(true);
    setMembersError(null);
    try {
      const { error: rpcError } = await supabase.rpc('transfer_student_group', {
        p_membership_id: transferMember.membership_id,
        p_target_group_id: transferTargetId,
      });
      if (rpcError) throw rpcError;

      setActionNotice({
        kind: 'success',
        message:
          locale === 'ar'
            ? `تم نقل الطالب (${transferMember.student_name}) إلى المجموعة الجديدة.`
            : `Student (${transferMember.student_name}) transferred successfully.`,
      });
      setTransferMember(null);
      setTransferTargetId('');
      if (membersGroup) await openMembersModal(membersGroup);
      await loadDeskData();
    } catch (err: any) {
      setMembersError(err?.message || String(err));
    } finally {
      setTransferring(false);
    }
  }

  const noGrants = !isAdmin && !grantsLoading && grants.length === 0;

  return (
    <div className="supervisor-operations-desk">
      {/* 1. Active Operational Grants Bar */}
      <div
        className="supervisor-grants-bar"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 10,
          padding: '12px 16px',
          background: 'var(--paper)',
          border: '1px solid var(--line)',
          borderRadius: 8,
          marginBottom: 16,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <IconShieldCheck width={18} height={18} style={{ color: 'var(--blue)' }} />
          <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink)' }}>
            {locale === 'ar' ? 'التفويضات التشغيلية النشطة:' : 'Active Operational Grants:'}
          </span>
          {grants.length > 0 ? (
            grants.map((grant) => (
              <span
                key={grant.id}
                className="supervisor-doc-tag"
                style={{ background: '#ffffff', border: '1px solid var(--line)' }}
              >
                <code>{grant.permission_key}</code> ({grant.scope_type}:{' '}
                {grant.scope_id ? grant.scope_id.slice(0, 8) : 'All'})
              </span>
            ))
          ) : (
            <span style={{ fontSize: 12, color: 'var(--muted)' }}>
              {isAdmin
                ? locale === 'ar'
                  ? 'وصول مدير كامل'
                  : 'Full admin access'
                : locale === 'ar'
                  ? 'لا توجد تفويضات نشطة'
                  : 'No active grants'}
            </span>
          )}
        </div>
        <span style={{ fontSize: 12, color: 'var(--muted)' }}>
          {locale === 'ar' ? 'كل إجراء محكوم بالصلاحية والنطاق' : 'Every action is grant- and scope-bound'}
        </span>
      </div>

      {grantsError && <StatusPanel kind="error" message={grantsError} />}

      {noGrants && (
        <div style={{ marginBottom: 16 }}>
          <StatusPanel
            kind="empty"
            message={
              locale === 'ar'
                ? 'لم يمنحك المدير أي صلاحيات تشغيلية بعد. تواصل مع الإدارة لتفعيل ما تحتاجه.'
                : 'The administrator has not granted you any operational permissions yet.'
            }
          />
        </div>
      )}

      {actionNotice && (
        <div style={{ marginTop: 20 }}>
          <StatusPanel kind={actionNotice.kind} message={actionNotice.message} />
        </div>
      )}

      {error && (
        <div style={{ marginTop: 20 }}>
          <StatusPanel kind="error" message={error} />
        </div>
      )}

      {/* 2. Operational Position Strip */}
      <section className="supervisor-position-strip" style={{ marginTop: 20 }}>
        <div className="supervisor-position-item">
          <p className="supervisor-position-label">{locale === 'ar' ? 'التفويضات المعتمدة' : 'Active Grants'}</p>
          <span className="supervisor-position-value is-accent">{isAdmin ? '∞' : grants.length}</span>
          <p className="supervisor-position-note">
            {locale === 'ar' ? 'صلاحيات إشرافية محددة' : 'Scoped permissions'}
          </p>
        </div>
        <div className="supervisor-position-item">
          <p className="supervisor-position-label">
            {locale === 'ar' ? 'المجموعات تحت الإشراف' : 'Supervised Groups'}
          </p>
          <span className="supervisor-position-value is-accent">{canViewGroups ? groups.length : '—'}</span>
          <p className="supervisor-position-note">
            {locale === 'ar' ? 'مجموعات تدريبية ضمن النطاق' : 'Groups in scope'}
          </p>
        </div>
        <div className="supervisor-position-item">
          <p className="supervisor-position-label">{locale === 'ar' ? 'الوصول المالي' : 'Finance Access'}</p>
          <span
            className="supervisor-position-value"
            style={{ color: canViewFinance ? 'var(--success)' : 'var(--muted)' }}
          >
            {canManageFinance
              ? locale === 'ar'
                ? 'إدارة'
                : 'Manage'
              : canViewFinance
                ? locale === 'ar'
                  ? 'عرض'
                  : 'View'
                : locale === 'ar'
                  ? 'غير مفعّل'
                  : 'Not granted'}
          </span>
          <p className="supervisor-position-note">
            {locale === 'ar' ? 'حسب تفويض المدير' : 'Per admin grant'}
          </p>
        </div>
      </section>

      {/* 3. Desk Navigation & Records Center */}
      <section className="supervisor-records" style={{ marginTop: 20 }}>
        <div className="supervisor-tabs-nav">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                className={`supervisor-tab-button ${activeTab === tab.id ? 'active' : ''}`}
                onClick={() => {
                  setRouteNoticeDismissed(true);
                  setActiveTab(tab.id);
                }}
              >
                <Icon width={16} height={16} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="supervisor-tab-content-card">
          {grantsLoading ? (
            <StatusPanel kind="loading" message={locale === 'ar' ? 'جارٍ تحميل الصلاحيات…' : 'Loading grants…'} />
          ) : (
            <>
              {Boolean(initialTab) &&
                !routeNoticeDismissed &&
                !tabs.some((tab) => tab.id === initialTab) && (
                  <div style={{ marginBottom: 16 }}>
                    <StatusPanel
                      kind="empty"
                      message={
                        locale === 'ar'
                          ? 'الوصول إلى هذا القسم غير ممنوح لحسابك. الصلاحيات الممنوحة لك معروضة في سجل الصلاحيات.'
                          : 'Access to this section is not granted for your account. Your granted permissions are listed in Active Grants.'
                      }
                    />
                    <button
                      type="button"
                      className="button"
                      style={{ marginTop: 8 }}
                      onClick={() => {
                        setRouteNoticeDismissed(true);
                        setActiveTab('grants');
                      }}
                    >
                      {locale === 'ar' ? 'عرض سجل الصلاحيات' : 'Open Active Grants'}
                    </button>
                  </div>
                )}
              {/* Tab 1: Admissions Review */}
              {activeTab === 'admissions' && canReviewAdmissions && (
                <div style={{ display: 'grid', gap: 20 }}>
                  {!canViewGroups && (
                    <StatusPanel
                      kind="empty"
                      message={
                        locale === 'ar'
                          ? 'لديك صلاحية مراجعة القبول، لكن قائمة المجموعات غير متاحة. يمنحك المدير groups.view لاختيار مجموعة التسكين.'
                          : 'Admissions review is granted, but group visibility is not. The administrator must grant groups.view to choose a placement group.'
                      }
                    />
                  )}
                  <div className="admin-table-card" style={{ padding: 20 }}>
                    <div style={{ marginBottom: 12 }}>
                      <p className="eyebrow eyebrow-blue">
                        {locale === 'ar' ? 'تسجيل طالب يدويًا' : 'Manual Student Intake'}
                      </p>
                      <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--muted)', lineHeight: 1.6 }}>
                        {locale === 'ar'
                          ? 'ينشئ طلب التحاق لحساب مستخدم قائم. إنشاء الحساب نفسه يتم عبر إدارة النظام، ثم يُعتمد الطلب ويُسكَّن من القائمة أدناه.'
                          : 'Creates an admission for an existing account. Account creation is handled by the administrator; then approve and place the request below.'}
                      </p>
                    </div>

                    {intakeError && (
                      <div style={{ marginBottom: 12 }}>
                        <StatusPanel kind="error" message={intakeError} />
                      </div>
                    )}

                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                        gap: 12,
                        alignItems: 'end',
                      }}
                    >
                      <label style={{ display: 'grid', gap: 6, fontSize: 12, fontWeight: 700 }}>
                        <span>{locale === 'ar' ? 'معرف حساب الطالب (UUID):' : 'Student account ID (UUID):'}</span>
                        <input
                          type="text"
                          value={intakeAccountId}
                          onChange={(event) => setIntakeAccountId(event.target.value)}
                          disabled={creatingIntake}
                          placeholder="00000000-0000-0000-0000-000000000000"
                          style={{ padding: '8px 12px', borderRadius: 7, border: '1px solid var(--line)', fontSize: 12 }}
                        />
                      </label>
                      <label style={{ display: 'grid', gap: 6, fontSize: 12, fontWeight: 700 }}>
                        <span>{locale === 'ar' ? 'الكورس:' : 'Course:'}</span>
                        <select
                          value={intakeCourseId}
                          onChange={(event) => setIntakeCourseId(event.target.value)}
                          disabled={creatingIntake}
                          style={{ padding: '8px 12px', borderRadius: 7, border: '1px solid var(--line)', background: '#fff', fontSize: 12 }}
                        >
                          {courses.length === 0 && <option value="">{locale === 'ar' ? 'لا توجد مقررات' : 'No courses'}</option>}
                          {courses.map((course) => (
                            <option key={course.id} value={course.id}>
                              {course.title}
                            </option>
                          ))}
                        </select>
                      </label>
                      <button
                        type="button"
                        className="button button-blue"
                        onClick={handleCreateIntake}
                        disabled={creatingIntake || courses.length === 0}
                        style={{ minHeight: 38, padding: '0 18px', fontSize: 12, fontWeight: 700 }}
                      >
                        <IconPlus width={14} height={14} style={{ marginInlineEnd: 6 }} />
                        {creatingIntake
                          ? locale === 'ar'
                            ? 'جارٍ التسجيل…'
                            : 'Recording…'
                          : locale === 'ar'
                            ? 'تسجيل طلب الالتحاق'
                            : 'Record Admission'}
                      </button>
                    </div>
                  </div>

                  <AdmissionsActionManager
                    key={admissionsKey}
                    title={locale === 'ar' ? 'مكتب فحص وتسكين طلبات القبول' : 'Admissions Review Desk'}
                  />
                </div>
              )}

              {/* Tab 2: Groups & Allocation */}
              {activeTab === 'groups' && canUseGroupsTab && (
                <div>
                  <div
                    className="supervisor-tab-header"
                    style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}
                  >
                    <div>
                      <h3 className="supervisor-tab-title">
                        {locale === 'ar' ? 'سجل المجموعات والتسكين الأكاديمي' : 'Group Allocation & Capacity'}
                      </h3>
                      <p className="supervisor-tab-desc">
                        {canManageGroups
                          ? locale === 'ar'
                            ? 'يمكنك إنشاء المجموعات وإدارتها ضمن النطاق الممنوح من المدير.'
                            : 'Create and manage groups within the scope granted by the administrator.'
                          : locale === 'ar'
                            ? 'عرض المجموعات ضمن نطاق الإشراف (صلاحية عرض فقط).'
                            : 'Read-only view of groups in your supervised scope.'}
                      </p>
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {canManageCourses && (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => {
                            setCreateCourseError(null);
                            setCreateCourseOpen(true);
                          }}
                          style={{ minHeight: 38, padding: '0 16px', fontSize: 12, fontWeight: 700 }}
                        >
                          <IconPlus width={14} height={14} style={{ marginInlineEnd: 6 }} />
                          {locale === 'ar' ? 'إنشاء كورس' : 'Create Course'}
                        </button>
                      )}
                      {canManageTrainers && (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => {
                            setTrainerRoleError(null);
                            setAddTrainerOpen(true);
                          }}
                          style={{ minHeight: 38, padding: '0 16px', fontSize: 12, fontWeight: 700 }}
                        >
                          <IconUsers width={14} height={14} style={{ marginInlineEnd: 6 }} />
                          {locale === 'ar' ? 'منح دور مدرب' : 'Grant Trainer Role'}
                        </button>
                      )}
                      {canCreateGroup && (
                        <button
                          type="button"
                          className="button button-blue"
                          onClick={() => {
                            setCreateGroupError(null);
                            setCreateGroupOpen(true);
                          }}
                          style={{ minHeight: 38, padding: '0 16px', fontSize: 12, fontWeight: 700 }}
                        >
                          <IconPlus width={14} height={14} style={{ marginInlineEnd: 6 }} />
                          {locale === 'ar' ? 'إنشاء مجموعة' : 'Create Group'}
                        </button>
                      )}
                    </div>
                  </div>

                  {loading ? (
                    <StatusPanel kind="loading" message={locale === 'ar' ? 'جارٍ تحميل المجموعات…' : 'Loading groups…'} />
                  ) : groups.length === 0 ? (
                    <StatusPanel
                      kind="empty"
                      message={
                        locale === 'ar'
                          ? 'لا توجد مجموعات مسجلة ضمن نطاق الإشراف حالياً.'
                          : 'No groups in supervised scope.'
                      }
                    />
                  ) : (
                    <div className="supervisor-data-table-wrap">
                      <table className="supervisor-data-table">
                        <thead>
                          <tr>
                            <th>{locale === 'ar' ? 'رمز المجموعة' : 'Group Code'}</th>
                            <th>{locale === 'ar' ? 'المقرر الدراسي' : 'Course'}</th>
                            <th>{locale === 'ar' ? 'المستوى الأكاديمي' : 'Level'}</th>
                            <th>{locale === 'ar' ? 'الحالة التشغيلية' : 'Status'}</th>
                            <th>{locale === 'ar' ? 'المحاضرات المقررة' : 'Planned Lessons'}</th>
                            <th>{locale === 'ar' ? 'مدة الجلسة' : 'Duration'}</th>
                            <th>{locale === 'ar' ? 'المدرب المسند' : 'Assigned Trainer'}</th>
                            {canManageGroups && <th>{locale === 'ar' ? 'الإجراءات' : 'Actions'}</th>}
                          </tr>
                        </thead>
                        <tbody>
                          {groups.map((group) => (
                            <tr key={group.id}>
                              <td>
                                <strong>{group.code}</strong>
                              </td>
                              <td>{group.course_title}</td>
                              <td>{group.level_name}</td>
                              <td>
                                <span className="supervisor-chip-approved">
                                  {translateGroupStatus(group.status, locale)}
                                </span>
                              </td>
                              <td>
                                {group.planned_lessons} {locale === 'ar' ? 'محاضرة' : 'lessons'}
                              </td>
                              <td>
                                {group.lesson_minutes} {locale === 'ar' ? 'دقيقة' : 'min'}
                              </td>
                              <td>
                                {groupTrainers[group.id]?.length ? (
                                  <div style={{ display: 'grid', gap: 2 }}>
                                    {groupTrainers[group.id].map((assignment) => (
                                      <span key={assignment.assignment_id} style={{ fontSize: 12 }}>
                                        <strong>{assignment.trainer_name}</strong>
                                        <span style={{ color: 'var(--muted)' }}> · {assignment.subject}</span>
                                      </span>
                                    ))}
                                  </div>
                                ) : (
                                  <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                                    {locale === 'ar' ? 'غير مسند' : 'Unassigned'}
                                  </span>
                                )}
                              </td>
                              {canManageGroups && (
                                <td>
                                  <div style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap' }}>
                                    <button
                                      type="button"
                                      className="btn btn-secondary btn-sm"
                                      onClick={() => openAssignModal(group)}
                                      style={{ fontSize: 11, padding: '4px 10px' }}
                                    >
                                      {locale === 'ar' ? 'إسناد مدرب' : 'Assign Trainer'}
                                    </button>
                                    <button
                                      type="button"
                                      className="btn btn-secondary btn-sm"
                                      onClick={() => void openMembersModal(group)}
                                      style={{ fontSize: 11, padding: '4px 10px' }}
                                    >
                                      {locale === 'ar' ? 'الطلاب والنقل' : 'Members & Transfer'}
                                    </button>
                                  </div>
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* Tab 3: Finance */}
              {activeTab === 'finance' && canViewFinance && (
                <div>
                  <div className="supervisor-tab-header">
                    <h3 className="supervisor-tab-title">
                      {locale === 'ar' ? 'الاشتراكات والاستحقاقات والتحصيل' : 'Subscriptions, Dues & Collection'}
                    </h3>
                    <p className="supervisor-tab-desc">
                      {canManageFinance
                        ? locale === 'ar'
                          ? 'إنشاء استحقاق يدوي وتسجيل سداد كامل ضمن النطاق المالي الممنوح.'
                          : 'Create manual dues and record full payments within the granted finance scope.'
                        : locale === 'ar'
                          ? 'عرض السجلات المالية فقط. إنشاء الاستحقاقات وتسجيل السداد يحتاج صلاحية إدارة مالية.'
                          : 'Read-only finance records. Managing dues and payments requires finance.manage.'}
                    </p>
                  </div>
                  <FinanceOperationsManager readOnly={!canManageFinance} />
                </div>
              )}

              {/* Tab 4: Attendance Audit (admin, assigned trainer, or attendance.approve) */}
              {activeTab === 'excuses' && (isAdmin || canApproveAttendance) && (
                <SupervisorExcuseQueue locale={locale} />
              )}

              {activeTab === 'attendance' && (isAdmin || canApproveAttendance) && (
                <div>
                  <div className="supervisor-tab-header">
                    <h3 className="supervisor-tab-title">
                      {locale === 'ar' ? 'تدقيق واعتماد كشوف حضور المحاضرات' : 'Attendance Verification & Audit Desk'}
                    </h3>
                    <p className="supervisor-tab-desc">
                      {locale === 'ar'
                        ? 'مراجعة وتوثيق كشوف الحضور للجلسات المنتهية. اعتماد الكشف يقفل السجلات نهائياً.'
                        : 'Review and approve completed lesson rosters. Approval freezes the lifecycle permanently.'}
                    </p>
                  </div>

                  <div className="supervisor-notice-honest" style={{ marginBottom: 20 }}>
                    <IconHourglass width={20} height={20} style={{ color: 'var(--blue)' }} />
                    <div>
                      <strong>{locale === 'ar' ? 'حوكمة دورة حياة الحضور:' : 'Attendance Lifecycle:'}</strong>{' '}
                      {locale === 'ar'
                        ? 'المدرب المسند أو المدير أو المشرف الممنوح صلاحية attendance.approve يعتمد الكشف ضمن نطاقه. الاعتماد يقفل السجل نهائيًا.'
                        : 'The assigned trainer, an admin, or a supervisor with attendance.approve may approve within their scope. Approval freezes the record.'}
                    </div>
                  </div>

                  {loading ? (
                    <StatusPanel kind="loading" message={locale === 'ar' ? 'جارٍ جلب جلسات المحاضرات…' : 'Loading lessons…'} />
                  ) : lessonsForAudit.length === 0 ? (
                    <StatusPanel kind="empty" message={locale === 'ar' ? 'لا توجد جلسات محاضرات بانتظار التدقيق حالياً.' : 'No lessons for audit.'} />
                  ) : (
                    <div className="supervisor-data-table-wrap">
                      <table className="supervisor-data-table">
                        <thead>
                          <tr>
                            <th>{locale === 'ar' ? 'معرف الجلسة' : 'Lesson ID'}</th>
                            <th>{locale === 'ar' ? 'المجموعة والمقرر' : 'Group & Course'}</th>
                            <th>{locale === 'ar' ? 'موعد المحاضرة' : 'Schedule'}</th>
                            <th>{locale === 'ar' ? 'حالة الجلسة' : 'Status'}</th>
                            <th>{locale === 'ar' ? 'إجراء التدقيق' : 'Audit Action'}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {lessonsForAudit.map((lesson) => (
                            <tr key={lesson.id}>
                              <td>
                                <code>{lesson.id.slice(0, 8)}</code>
                              </td>
                              <td>
                                <strong>{lesson.group?.code || '—'}</strong>
                                <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>
                                  {lesson.group?.course?.title || lesson.group?.level_name || '—'}
                                </div>
                              </td>
                              <td>
                                {lesson.starts_at
                                  ? new Date(lesson.starts_at).toLocaleString(locale === 'ar' ? 'ar-EG' : 'en-US')
                                  : '—'}
                              </td>
                              <td>
                                <span className="supervisor-chip-approved">
                                  {translateLessonStatus(lesson.status, locale)}
                                </span>
                              </td>
                              <td>
                                <button
                                  type="button"
                                  className="btn btn-primary"
                                  style={{ fontSize: 12, padding: '6px 12px' }}
                                  onClick={() => setAuditLessonModal(lesson)}
                                >
                                  <IconCheckCircle width={14} height={14} style={{ marginInlineEnd: 4 }} />
                                  <span>{locale === 'ar' ? 'تدقيق واعتماد الكشف' : 'Audit & Approve'}</span>
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* Tab 5: Students & Enrollments */}
              {activeTab === 'students' && canViewStudents && (
                <div>
                  <div className="supervisor-tab-header">
                    <h3 className="supervisor-tab-title">
                      {locale === 'ar' ? 'الطلاب وتسجيلات الكورسات' : 'Students & Course Enrollments'}
                    </h3>
                    <p className="supervisor-tab-desc">
                      {canManageEnrollments
                        ? locale === 'ar'
                          ? 'تسجيل حساب طالب قائم في كورس، تعديل حالة التسجيل، وتسكينه في مجموعة ضمن النطاق الممنوح.'
                          : 'Enroll an existing student account, update the enrollment status, and place it in a group within the granted scope.'
                        : locale === 'ar'
                          ? 'عرض الطلاب وتسجيلاتهم ضمن النطاق الممنوح (صلاحية عرض فقط).'
                          : 'Read-only view of students and enrollments in the granted scope.'}
                    </p>
                    {groupOnlyStudentScope && (
                      <p className="supervisor-tab-desc">
                        {locale === 'ar'
                          ? 'نطاقك مجموعة واحدة: يظهر الطالب هنا بعد تسكينه في مجموعتك، والطلاب غير المسكَّنين لا يظهرون.'
                          : 'Your scope is one group: a student appears here once they are placed in your group. Unplaced students are not shown.'}
                      </p>
                    )}
                    {manageGroupScopeOnly && (
                      <p className="supervisor-tab-desc">
                        {locale === 'ar'
                          ? 'إدارة التسجيلات تحتاج نطاق كورس، وصلاحيتك على إدارة التسجيلات محدودة بمجموعة. الصفحة تعرض طلاب مجموعتك للعرض فقط.'
                          : 'Managing enrollments needs course scope. Your enrollments.manage grant covers one group, so this page shows your group read-only.'}
                      </p>
                    )}
                  </div>

                  {studentActionNotice && (
                    <div style={{ marginBottom: 16 }}>
                      <StatusPanel kind={studentActionNotice.kind} message={studentActionNotice.message} />
                    </div>
                  )}

                  {canManageEnrollments && (
                    <div
                      style={{
                        display: 'grid',
                        gap: 10,
                        padding: 16,
                        border: '1px solid var(--line)',
                        borderRadius: 8,
                        background: 'var(--paper)',
                        marginBottom: 20,
                      }}
                    >
                      <strong style={{ fontSize: 13 }}>
                        {locale === 'ar' ? 'تسجيل طالب قائم في كورس' : 'Enroll an Existing Student'}
                      </strong>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <input
                          type="text"
                          value={enrollStudentId}
                          onChange={(event) => setEnrollStudentId(event.target.value)}
                          disabled={enrollingStudent}
                          placeholder={locale === 'ar' ? 'معرف حساب الطالب (UUID)' : 'Student account UUID'}
                          dir="ltr"
                          style={{ flex: '1 1 260px', padding: '8px 12px', borderRadius: 7, border: '1px solid var(--line)' }}
                        />
                        <select
                          value={enrollCourseId}
                          onChange={(event) => setEnrollCourseId(event.target.value)}
                          disabled={enrollingStudent}
                          style={{ flex: '1 1 200px', padding: '8px 12px', borderRadius: 7, border: '1px solid var(--line)' }}
                          aria-label={locale === 'ar' ? 'الكورس' : 'Course'}
                        >
                          {courses.map((course) => (
                            <option key={course.id} value={course.id}>
                              {course.title}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={enrollingStudent || !enrollStudentId.trim() || !enrollCourseId}
                          onClick={handleEnrollStudent}
                        >
                          {enrollingStudent
                            ? locale === 'ar'
                              ? 'جارٍ التسجيل…'
                              : 'Enrolling…'
                            : locale === 'ar'
                              ? 'تسجيل الطالب'
                              : 'Enroll Student'}
                        </button>
                      </div>
                      <small style={{ color: 'var(--muted)', fontSize: 11 }}>
                        {locale === 'ar'
                          ? 'يقبل هذا النموذج حساب طالب موجودًا فقط. إنشاء حساب دخول جديد يحتاج نقطة خادم موثوقة غير متاحة من الواجهة.'
                          : 'This form accepts an existing student account only. Creating a new login needs a trusted server endpoint that the browser cannot provide.'}
                      </small>
                    </div>
                  )}

                  {enrollmentsLoading ? (
                    <StatusPanel kind="loading" message={locale === 'ar' ? 'جارٍ جلب التسجيلات…' : 'Loading enrollments…'} />
                  ) : enrollmentsError ? (
                    <StatusPanel kind="error" message={enrollmentsError} />
                  ) : enrollments.length === 0 ? (
                    <StatusPanel
                      kind="empty"
                      message={locale === 'ar' ? 'لا توجد تسجيلات ضمن نطاقك حالياً.' : 'No enrollments in your scope yet.'}
                    />
                  ) : (
                    <div className="supervisor-data-table-wrap">
                      <table className="supervisor-data-table">
                        <thead>
                          <tr>
                            <th>{locale === 'ar' ? 'الطالب' : 'Student'}</th>
                            <th>{locale === 'ar' ? 'الكورس' : 'Course'}</th>
                            <th>{locale === 'ar' ? 'حالة التسجيل' : 'Status'}</th>
                            <th>{locale === 'ar' ? 'المجموعة' : 'Group'}</th>
                            <th>{locale === 'ar' ? 'إجراءات' : 'Actions'}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {enrollments.map((enrollment) => {
                            const scopedGroups = groups.filter((group) => group.course_id === enrollment.course_id);
                            const busy = studentActionBusy === enrollment.enrollment_id;
                            return (
                              <tr key={enrollment.enrollment_id}>
                                <td>
                                  <strong>{enrollment.student_name}</strong>
                                  <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }} dir="ltr">
                                    {enrollment.student_id.slice(0, 8)}
                                  </div>
                                </td>
                                <td>{enrollment.course_title}</td>
                                <td>
                                  {canManageEnrollments ? (
                                    <select
                                      value={enrollment.status}
                                      disabled={busy}
                                      onChange={(event) =>
                                        handleSetEnrollmentStatus(enrollment, event.target.value)
                                      }
                                      style={{ padding: '5px 8px', borderRadius: 7, border: '1px solid var(--line)', fontSize: 12 }}
                                      aria-label={locale === 'ar' ? 'حالة التسجيل' : 'Enrollment status'}
                                    >
                                      <option value="pending">{locale === 'ar' ? 'قيد المراجعة' : 'Pending'}</option>
                                      <option value="active">{locale === 'ar' ? 'نشط' : 'Active'}</option>
                                      <option value="suspended">{locale === 'ar' ? 'موقوف' : 'Suspended'}</option>
                                      <option value="withdrawn">{locale === 'ar' ? 'منسحب' : 'Withdrawn'}</option>
                                      <option value="completed">{locale === 'ar' ? 'مكتمل' : 'Completed'}</option>
                                    </select>
                                  ) : (
                                    <span className="badge badge-secondary">{enrollment.status}</span>
                                  )}
                                </td>
                                <td>
                                  {enrollment.group_code ? (
                                    <span className="supervisor-chip-approved">{enrollment.group_code}</span>
                                  ) : canPlaceStudents && (enrollment.status === 'active' || enrollment.status === 'pending') ? (
                                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                      <select
                                        value={placeGroupDraft[enrollment.enrollment_id] ?? ''}
                                        disabled={busy}
                                        onChange={(event) =>
                                          setPlaceGroupDraft((current) => ({
                                            ...current,
                                            [enrollment.enrollment_id]: event.target.value,
                                          }))
                                        }
                                        style={{ padding: '5px 8px', borderRadius: 7, border: '1px solid var(--line)', fontSize: 12 }}
                                        aria-label={locale === 'ar' ? 'المجموعة' : 'Group'}
                                      >
                                        <option value="">{locale === 'ar' ? 'اختر مجموعة…' : 'Choose group…'}</option>
                                        {scopedGroups.map((group) => (
                                          <option key={group.id} value={group.id}>
                                            {group.code}
                                          </option>
                                        ))}
                                      </select>
                                      <button
                                        type="button"
                                        className="btn btn-secondary"
                                        style={{ fontSize: 12, padding: '4px 10px' }}
                                        disabled={busy || !placeGroupDraft[enrollment.enrollment_id]}
                                        onClick={() => handlePlaceStudent(enrollment)}
                                      >
                                        {locale === 'ar' ? 'تسكين' : 'Place'}
                                      </button>
                                    </div>
                                  ) : (
                                    <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                                      {locale === 'ar' ? 'غير مسكَّن' : 'Not placed'}
                                    </span>
                                  )}
                                </td>
                                <td>
                                  <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                                    {busy
                                      ? locale === 'ar'
                                        ? 'جارٍ التنفيذ…'
                                        : 'Working…'
                                      : enrollment.started_at
                                        ? new Date(enrollment.started_at).toLocaleDateString(
                                            locale === 'ar' ? 'ar-EG' : 'en-US',
                                          )
                                        : '—'}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* Tab 6: Active Grants Ledger */}
              {activeTab === 'grants' && (
                <div>
                  <div className="supervisor-tab-header">
                    <h3 className="supervisor-tab-title">
                      {locale === 'ar' ? 'سجل التفويضات الأكاديمية الرسمية' : 'Official Supervisor Grants'}
                    </h3>
                    <p className="supervisor-tab-desc">
                      {locale === 'ar'
                        ? 'بيان الصلاحيات الممنوحة من المدير ونطاقاتها الرسمية المعتمدة.'
                        : 'Permissions and grants assigned to the supervisor by the administrator.'}
                    </p>
                  </div>

                  {grants.length === 0 ? (
                    <StatusPanel
                      kind="empty"
                      message={
                        isAdmin
                          ? locale === 'ar'
                            ? 'حساب المدير يملك وصولاً كاملاً.'
                            : 'Admin account has full access.'
                          : locale === 'ar'
                            ? 'لا توجد تفويضات نشطة حالياً.'
                            : 'No active grants.'
                      }
                    />
                  ) : (
                    <div className="supervisor-data-table-wrap">
                      <table className="supervisor-data-table">
                        <thead>
                          <tr>
                            <th>{locale === 'ar' ? 'مفتاح الصلاحية' : 'Permission Key'}</th>
                            <th>{locale === 'ar' ? 'نوع النطاق' : 'Scope Type'}</th>
                            <th>{locale === 'ar' ? 'معرف النطاق' : 'Scope ID'}</th>
                            <th>{locale === 'ar' ? 'تاريخ المنح' : 'Granted Date'}</th>
                            <th>{locale === 'ar' ? 'الحالة' : 'Status'}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {grants.map((grant) => (
                            <tr key={grant.id}>
                              <td>
                                <code>{grant.permission_key}</code>
                              </td>
                              <td>
                                <span className="supervisor-doc-tag">{grant.scope_type}</span>
                              </td>
                              <td>
                                <code>{grant.scope_id || (locale === 'ar' ? 'عام (كل النطاقات)' : 'Global')}</code>
                              </td>
                              <td>
                                {grant.granted_at
                                  ? new Date(grant.granted_at).toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-US')
                                  : '—'}
                              </td>
                              <td>
                                <span className="supervisor-chip-approved">
                                  {locale === 'ar' ? 'نشط وسارٍ' : 'Active'}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </section>

      {/* Modal: Assign Trainer */}
      {assignGroup && (
        <div className="supervisor-modal-overlay" onClick={() => setAssignGroup(null)}>
          <div
            ref={assignModal.dialogRef}
            className="supervisor-modal-card"
            role="dialog"
            aria-modal="true"
            aria-label={locale === 'ar' ? 'إسناد مدرب للمجموعة' : 'Assign Trainer to Group'}
            onClick={(event) => event.stopPropagation()}
            style={{ maxWidth: 520 }}
          >
            <div className="supervisor-modal-header">
              <div>
                <h3 className="supervisor-modal-title">
                  {locale === 'ar' ? 'إسناد مدرب إلى المجموعة' : 'Assign a Trainer'}
                </h3>
                <p className="supervisor-modal-sub">
                  {assignGroup.code} • {assignGroup.course_title}
                </p>
              </div>
              <button
                type="button"
                className="supervisor-btn-tool"
                onClick={() => setAssignGroup(null)}
                aria-label={t('إغلاق')}
              >
                <IconX width={16} height={16} />
              </button>
            </div>

            {assignError && (
              <div style={{ marginTop: 14 }}>
                <StatusPanel kind="error" message={assignError} />
              </div>
            )}

            {trainers.length === 0 ? (
              <div style={{ marginTop: 14 }}>
                <StatusPanel
                  kind="empty"
                  message={
                    locale === 'ar'
                      ? 'لا يوجد حساب يحمل دور مدرب معتمد. يمنح المدير دور المدرب أولًا.'
                      : 'No account holds the trainer role yet. The administrator assigns roles first.'
                  }
                />
              </div>
            ) : (
              <div style={{ display: 'grid', gap: 12, marginTop: 16 }}>
                <label style={{ display: 'grid', gap: 6, fontSize: 12, fontWeight: 700 }}>
                  <span>{locale === 'ar' ? 'المدرب:' : 'Trainer:'}</span>
                  <select
                    value={assignTrainerId}
                    onChange={(event) => setAssignTrainerId(event.target.value)}
                    disabled={assigning}
                    style={{ padding: '8px 12px', borderRadius: 7, border: '1px solid var(--line)', background: '#fff' }}
                  >
                    {trainers.map((trainer) => (
                      <option key={trainer.trainer_id} value={trainer.trainer_id}>
                        {trainer.display_name}
                      </option>
                    ))}
                  </select>
                </label>
                <label style={{ display: 'grid', gap: 6, fontSize: 12, fontWeight: 700 }}>
                  <span>{locale === 'ar' ? 'المادة:' : 'Subject:'}</span>
                  <input
                    type="text"
                    value={assignSubject}
                    onChange={(event) => setAssignSubject(event.target.value)}
                    disabled={assigning}
                    style={{ padding: '8px 12px', borderRadius: 7, border: '1px solid var(--line)' }}
                  />
                </label>
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setAssignGroup(null)}
                disabled={assigning}
              >
                {locale === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleAssignTrainer}
                disabled={assigning || trainers.length === 0}
              >
                {assigning
                  ? locale === 'ar'
                    ? 'جارٍ الإسناد…'
                    : 'Assigning…'
                  : locale === 'ar'
                    ? 'تأكيد الإسناد'
                    : 'Assign Trainer'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Group Members & Transfer */}
      {membersGroup && (
        <div
          className="supervisor-modal-overlay"
          onClick={() => {
            setMembersGroup(null);
            setTransferMember(null);
          }}
        >
          <div
            ref={membersModal.dialogRef}
            className="supervisor-modal-card"
            role="dialog"
            aria-modal="true"
            aria-label={locale === 'ar' ? 'طلاب المجموعة والنقل' : 'Group Members and Transfer'}
            onClick={(event) => event.stopPropagation()}
            style={{ maxWidth: 620 }}
          >
            <div className="supervisor-modal-header">
              <div>
                <h3 className="supervisor-modal-title">
                  {locale === 'ar' ? 'طلاب المجموعة والنقل بين المجموعات' : 'Group Members & Transfer'}
                </h3>
                <p className="supervisor-modal-sub">
                  {membersGroup.code} • {membersGroup.course_title}
                </p>
              </div>
              <button
                type="button"
                className="supervisor-btn-tool"
                onClick={() => {
                  setMembersGroup(null);
                  setTransferMember(null);
                }}
                aria-label={t('إغلاق')}
              >
                <IconX width={16} height={16} />
              </button>
            </div>

            {membersError && (
              <div style={{ marginTop: 14 }}>
                <StatusPanel kind="error" message={membersError} />
              </div>
            )}

            {membersLoading ? (
              <StatusPanel kind="loading" message={locale === 'ar' ? 'جارٍ تحميل الطلاب…' : 'Loading members…'} />
            ) : members.length === 0 ? (
              <StatusPanel
                kind="empty"
                message={locale === 'ar' ? 'لا يوجد طلاب مسكَّنون في هذه المجموعة.' : 'No students in this group.'}
              />
            ) : (
              <div className="supervisor-data-table-wrap" style={{ marginTop: 16 }}>
                <table className="supervisor-data-table">
                  <thead>
                    <tr>
                      <th>{locale === 'ar' ? 'الطالب' : 'Student'}</th>
                      <th>{locale === 'ar' ? 'النقل' : 'Transfer'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {members.map((member) => (
                      <tr key={member.membership_id}>
                        <td>
                          <strong>{member.student_name}</strong>
                          <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                            <code>{member.student_id.slice(0, 8)}</code>
                          </div>
                        </td>
                        <td>
                          {transferMember?.membership_id === member.membership_id ? (
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                              <select
                                value={transferTargetId}
                                onChange={(event) => setTransferTargetId(event.target.value)}
                                disabled={transferring}
                                style={{ padding: '6px 10px', borderRadius: 7, border: '1px solid var(--line)', background: '#fff', fontSize: 12 }}
                              >
                                <option value="">{locale === 'ar' ? 'اختر المجموعة الهدف' : 'Select target group'}</option>
                                {groups
                                  .filter(
                                    (group) =>
                                      group.course_id === membersGroup.course_id &&
                                      group.id !== membersGroup.id &&
                                      group.status !== 'closed',
                                  )
                                  .map((group) => (
                                    <option key={group.id} value={group.id}>
                                      {group.code} — {group.level_name}
                                    </option>
                                  ))}
                              </select>
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={handleTransfer}
                                disabled={transferring || !transferTargetId}
                                style={{ fontSize: 11, padding: '4px 10px' }}
                              >
                                {transferring
                                  ? locale === 'ar'
                                    ? 'جارٍ النقل…'
                                    : 'Transferring…'
                                  : locale === 'ar'
                                    ? 'تأكيد النقل'
                                    : 'Confirm'}
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => {
                                  setTransferMember(null);
                                  setTransferTargetId('');
                                }}
                                disabled={transferring}
                                style={{ fontSize: 11, padding: '4px 10px' }}
                              >
                                {locale === 'ar' ? 'إلغاء' : 'Cancel'}
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => {
                                setTransferMember(member);
                                setTransferTargetId('');
                              }}
                              style={{ fontSize: 11, padding: '4px 10px' }}
                            >
                              {locale === 'ar' ? 'نقل إلى مجموعة' : 'Transfer'}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: Create Group */}
      {createGroupOpen && (
        <div className="supervisor-modal-overlay" onClick={() => setCreateGroupOpen(false)}>
          <div
            ref={createGroupModal.dialogRef}
            className="supervisor-modal-card"
            role="dialog"
            aria-modal="true"
            aria-label={locale === 'ar' ? 'إنشاء مجموعة دراسية' : 'Create Study Group'}
            onClick={(event) => event.stopPropagation()}
            style={{ maxWidth: 560 }}
          >
            <div className="supervisor-modal-header">
              <div>
                <h3 className="supervisor-modal-title">
                  {locale === 'ar' ? 'إنشاء مجموعة دراسية جديدة' : 'Create a New Study Group'}
                </h3>
                <p className="supervisor-modal-sub">
                  {locale === 'ar'
                    ? 'الكود والمستوى وعدد المحاضرات ومدة الجلسة مطلوبة.'
                    : 'Code, level, lesson count, and session duration are required.'}
                </p>
              </div>
              <button
                type="button"
                className="supervisor-btn-tool"
                onClick={() => setCreateGroupOpen(false)}
                aria-label={t('إغلاق')}
              >
                <IconX width={16} height={16} />
              </button>
            </div>

            {createGroupError && (
              <div style={{ marginTop: 14 }}>
                <StatusPanel kind="error" message={createGroupError} />
              </div>
            )}

            <div style={{ display: 'grid', gap: 12, marginTop: 16 }}>
              <label style={{ display: 'grid', gap: 6, fontSize: 12, fontWeight: 700 }}>
                <span>{locale === 'ar' ? 'المقرر:' : 'Course:'}</span>
                <select
                  value={createCourseId}
                  onChange={(event) => setCreateCourseId(event.target.value)}
                  disabled={creatingGroup}
                  style={{ padding: '8px 12px', borderRadius: 7, border: '1px solid var(--line)', background: '#fff' }}
                >
                  {courses.length === 0 && <option value="">{locale === 'ar' ? 'لا توجد مقررات' : 'No courses'}</option>}
                  {courses.map((course) => (
                    <option key={course.id} value={course.id}>
                      {course.title}
                    </option>
                  ))}
                </select>
              </label>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 }}>
                <label style={{ display: 'grid', gap: 6, fontSize: 12, fontWeight: 700 }}>
                  <span>{locale === 'ar' ? 'كود المجموعة:' : 'Group code:'}</span>
                  <input
                    type="text"
                    value={createCode}
                    onChange={(event) => setCreateCode(event.target.value)}
                    disabled={creatingGroup}
                    placeholder="G101C80-2026"
                    style={{ padding: '8px 12px', borderRadius: 7, border: '1px solid var(--line)' }}
                  />
                </label>

                <label style={{ display: 'grid', gap: 6, fontSize: 12, fontWeight: 700 }}>
                  <span>{locale === 'ar' ? 'المستوى:' : 'Level:'}</span>
                  <input
                    type="text"
                    value={createLevelName}
                    onChange={(event) => setCreateLevelName(event.target.value)}
                    disabled={creatingGroup}
                    style={{ padding: '8px 12px', borderRadius: 7, border: '1px solid var(--line)' }}
                  />
                </label>

                <label style={{ display: 'grid', gap: 6, fontSize: 12, fontWeight: 700 }}>
                  <span>{locale === 'ar' ? 'عدد المحاضرات:' : 'Planned lessons:'}</span>
                  <input
                    type="number"
                    min={1}
                    value={createPlannedLessons}
                    onChange={(event) => setCreatePlannedLessons(Number(event.target.value))}
                    disabled={creatingGroup}
                    style={{ padding: '8px 12px', borderRadius: 7, border: '1px solid var(--line)' }}
                  />
                </label>

                <label style={{ display: 'grid', gap: 6, fontSize: 12, fontWeight: 700 }}>
                  <span>{locale === 'ar' ? 'مدة المحاضرة (دقيقة):' : 'Lesson minutes:'}</span>
                  <input
                    type="number"
                    min={1}
                    value={createLessonMinutes}
                    onChange={(event) => setCreateLessonMinutes(Number(event.target.value))}
                    disabled={creatingGroup}
                    style={{ padding: '8px 12px', borderRadius: 7, border: '1px solid var(--line)' }}
                  />
                </label>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setCreateGroupOpen(false)}
                disabled={creatingGroup}
              >
                {locale === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleCreateGroup}
                disabled={creatingGroup || courses.length === 0}
              >
                {creatingGroup
                  ? locale === 'ar'
                    ? 'جارٍ الإنشاء…'
                    : 'Creating…'
                  : locale === 'ar'
                    ? 'إنشاء المجموعة'
                    : 'Create Group'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Create Course */}
      {createCourseOpen && (
        <div className="supervisor-modal-overlay" onClick={() => setCreateCourseOpen(false)}>
          <div
            ref={createCourseModal.dialogRef}
            className="supervisor-modal-card"
            role="dialog"
            aria-modal="true"
            aria-label={locale === 'ar' ? 'إنشاء كورس جديد' : 'Create Course'}
            onClick={(event) => event.stopPropagation()}
            style={{ maxWidth: 520 }}
          >
            <div className="supervisor-modal-header">
              <div>
                <h3 className="supervisor-modal-title">
                  {locale === 'ar' ? 'إنشاء كورس جديد' : 'Create a New Course'}
                </h3>
                <p className="supervisor-modal-sub">
                  {locale === 'ar'
                    ? 'الكورس يُنشأ منشورًا ليكون متاحًا لإنشاء المجموعات. لا يمنح هذا الإجراء أي صلاحيات مستخدمين.'
                    : 'The course is created as published so groups can reference it. This grants no user permissions.'}
                </p>
              </div>
              <button
                type="button"
                className="supervisor-btn-tool"
                onClick={() => setCreateCourseOpen(false)}
                aria-label={t('إغلاق')}
              >
                <IconX width={16} height={16} />
              </button>
            </div>

            {createCourseError && (
              <div style={{ marginTop: 14 }}>
                <StatusPanel kind="error" message={createCourseError} />
              </div>
            )}

            <div style={{ display: 'grid', gap: 12, marginTop: 16 }}>
              <label style={{ display: 'grid', gap: 6, fontSize: 12, fontWeight: 700 }}>
                <span>{locale === 'ar' ? 'عنوان الكورس:' : 'Course title:'}</span>
                <input
                  type="text"
                  value={courseTitle}
                  onChange={(event) => setCourseTitle(event.target.value)}
                  disabled={creatingCourse}
                  style={{ padding: '8px 12px', borderRadius: 7, border: '1px solid var(--line)' }}
                />
              </label>
              <label style={{ display: 'grid', gap: 6, fontSize: 12, fontWeight: 700 }}>
                <span>{locale === 'ar' ? 'الرمز (slug):' : 'Slug:'}</span>
                <input
                  type="text"
                  value={courseSlug}
                  onChange={(event) => setCourseSlug(event.target.value)}
                  disabled={creatingCourse}
                  placeholder="tech-makers-2026"
                  dir="ltr"
                  style={{ padding: '8px 12px', borderRadius: 7, border: '1px solid var(--line)' }}
                />
              </label>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setCreateCourseOpen(false)}
                disabled={creatingCourse}
              >
                {locale === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleCreateCourse}
                disabled={creatingCourse}
              >
                {creatingCourse
                  ? locale === 'ar'
                    ? 'جارٍ الإنشاء…'
                    : 'Creating…'
                  : locale === 'ar'
                    ? 'إنشاء الكورس'
                    : 'Create Course'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Grant Trainer Role */}
      {addTrainerOpen && (
        <div className="supervisor-modal-overlay" onClick={() => setAddTrainerOpen(false)}>
          <div
            ref={addTrainerModal.dialogRef}
            className="supervisor-modal-card"
            role="dialog"
            aria-modal="true"
            aria-label={locale === 'ar' ? 'منح دور مدرب' : 'Grant Trainer Role'}
            onClick={(event) => event.stopPropagation()}
            style={{ maxWidth: 520 }}
          >
            <div className="supervisor-modal-header">
              <div>
                <h3 className="supervisor-modal-title">
                  {locale === 'ar' ? 'منح دور مدرب لحساب قائم' : 'Grant the Trainer Role to an Existing Account'}
                </h3>
                <p className="supervisor-modal-sub">
                  {locale === 'ar'
                    ? 'أدخل معرف الحساب (UUID). لا يمكن منح الدور لنفسك، ولا إنشاء حساب دخول جديد من هنا.'
                    : 'Enter the account UUID. You cannot grant it to yourself, and no new login account is created here.'}
                </p>
              </div>
              <button
                type="button"
                className="supervisor-btn-tool"
                onClick={() => setAddTrainerOpen(false)}
                aria-label={t('إغلاق')}
              >
                <IconX width={16} height={16} />
              </button>
            </div>

            {trainerRoleError && (
              <div style={{ marginTop: 14 }}>
                <StatusPanel kind="error" message={trainerRoleError} />
              </div>
            )}

            <label style={{ display: 'grid', gap: 6, fontSize: 12, fontWeight: 700, marginTop: 16 }}>
              <span>{locale === 'ar' ? 'معرف الحساب:' : 'Account ID:'}</span>
              <input
                type="text"
                value={trainerAccountId}
                onChange={(event) => setTrainerAccountId(event.target.value)}
                disabled={addingTrainerRole}
                placeholder="00000000-0000-0000-0000-000000000000"
                dir="ltr"
                style={{ padding: '8px 12px', borderRadius: 7, border: '1px solid var(--line)' }}
              />
            </label>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setAddTrainerOpen(false)}
                disabled={addingTrainerRole}
              >
                {locale === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleAddTrainerRole}
                disabled={addingTrainerRole}
              >
                {addingTrainerRole
                  ? locale === 'ar'
                    ? 'جارٍ المنح…'
                    : 'Granting…'
                  : locale === 'ar'
                    ? 'منح الدور'
                    : 'Grant Role'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Confirm Lesson Attendance Approval (admin) */}
      {auditLessonModal && (
        <div className="supervisor-modal-overlay" onClick={() => setAuditLessonModal(null)}>
          <div
            ref={auditModal.dialogRef}
            className="supervisor-modal-card"
            role="dialog"
            aria-modal="true"
            aria-label={locale === 'ar' ? 'اعتماد كشف حضور المحاضرة' : 'Approve Lesson Attendance'}
            onClick={(event) => event.stopPropagation()}
            style={{ maxWidth: 500 }}
          >
            <div className="supervisor-modal-header">
              <div>
                <h3 className="supervisor-modal-title">
                  {locale === 'ar' ? 'اعتماد كشف حضور المحاضرة رسمياً' : 'Official Lesson Attendance Approval'}
                </h3>
                <p className="supervisor-modal-sub">
                  {auditLessonModal.group?.code} • <code>{auditLessonModal.id.slice(0, 8)}</code>
                </p>
              </div>
              <button
                type="button"
                className="supervisor-btn-tool"
                onClick={() => setAuditLessonModal(null)}
                aria-label={t('إغلاق')}
              >
                <IconX width={16} height={16} />
              </button>
            </div>

            <p style={{ fontSize: 13, color: 'var(--ink)', lineHeight: 1.6, margin: '14px 0' }}>
              {locale === 'ar'
                ? 'هل تؤكد اعتماد كشف الحضور لهذه المحاضرة؟ سيتم توثيق الحضور وتجميد السجلات برمجياً لمنع أي تلاعب لاحق.'
                : 'Confirm attendance approval? Records will be frozen permanently.'}
            </p>

            <div
              style={{
                padding: '12px 14px',
                background: 'var(--paper)',
                borderRadius: 8,
                fontSize: 12,
                color: 'var(--muted)',
                marginBottom: 20,
              }}
            >
              <strong>{locale === 'ar' ? 'قاعدة التدقيق:' : 'Rule:'}</strong>{' '}
              {locale === 'ar'
                ? 'الاعتماد يمر عبر إجراء خادم آمن لحماية سجلات الحضور.'
                : 'Executed via approve_lesson_attendance RPC.'}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setAuditLessonModal(null)}
                disabled={approving}
              >
                {locale === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => handleApproveAttendance(auditLessonModal.id)}
                disabled={approving}
              >
                {approving
                  ? locale === 'ar'
                    ? 'جارٍ الاعتماد…'
                    : 'Approving…'
                  : locale === 'ar'
                    ? 'تأكيد واعتماد الكشف'
                    : 'Confirm & Approve'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
