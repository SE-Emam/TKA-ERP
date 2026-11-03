/**
 * Centralized status translations for academic domain entities:
 * - enrollments.status
 * - attendance_records.status
 * - admissions.status
 * - groups.status
 * - lessons.status
 * - assessments
 * - certificates
 */

export type EnrollmentStatus = 'pending' | 'active' | 'completed' | 'withdrawn' | 'suspended';
export type AttendanceStatus = 'present' | 'absent' | 'excused';
export type AdmissionStatus = 'pending' | 'approved' | 'rejected' | 'withdrawn';
export type CertificateLiveStatus = 'issued' | 'ready' | 'in_progress';
export type LessonStatus = 'scheduled' | 'live' | 'ended' | 'cancelled';
export type GroupStatus = 'open' | 'in_progress' | 'closed';

const ENROLLMENT_STATUS_MAP: Record<string, { ar: string; en: string }> = {
  pending: { ar: 'قيد الانتظار', en: 'Pending' },
  active: { ar: 'منتظم / نشط', en: 'Active' },
  completed: { ar: 'مكتمل', en: 'Completed' },
  withdrawn: { ar: 'منسحب', en: 'Withdrawn' },
  suspended: { ar: 'معلق مؤقتاً', en: 'Suspended' },
};

const ATTENDANCE_STATUS_MAP: Record<string, { ar: string; en: string }> = {
  present: { ar: 'حاضر', en: 'Present' },
  absent: { ar: 'غائب', en: 'Absent' },
  excused: { ar: 'معتذر', en: 'Excused' },
  upcoming: { ar: 'قادمة', en: 'Upcoming' },
};

const ADMISSION_STATUS_MAP: Record<string, { ar: string; en: string }> = {
  pending: { ar: 'قيد المراجعة', en: 'Pending Review' },
  approved: { ar: 'مقبول', en: 'Approved' },
  rejected: { ar: 'مرفوض', en: 'Rejected' },
  withdrawn: { ar: 'مسحوب', en: 'Withdrawn' },
};

const GROUP_STATUS_MAP: Record<string, { ar: string; en: string }> = {
  open: { ar: 'مفتوحة للتسجيل', en: 'Open' },
  in_progress: { ar: 'جارية / قيد التدريب', en: 'In Progress' },
  closed: { ar: 'مغلقة', en: 'Closed' },
};

const LESSON_STATUS_MAP: Record<string, { ar: string; en: string }> = {
  scheduled: { ar: 'مجدولة', en: 'Scheduled' },
  live: { ar: 'مباشرة الآن', en: 'Live Now' },
  ended: { ar: 'منتهية', en: 'Ended' },
  cancelled: { ar: 'ملغاة', en: 'Cancelled' },
};

const CERTIFICATE_STATUS_MAP: Record<CertificateLiveStatus, { ar: string; en: string }> = {
  issued: { ar: 'صدرت الشهادة', en: 'Certificate Issued' },
  ready: { ar: 'مؤهل للإصدار', en: 'Ready for Issuance' },
  in_progress: { ar: 'قيد الدراسة', en: 'In Progress' },
};

export function translateEnrollmentStatus(status: string | null | undefined, locale: string = 'ar'): string {
  if (!status) return '—';
  const item = ENROLLMENT_STATUS_MAP[status.toLowerCase()];
  if (!item) return status;
  return locale === 'en' ? item.en : item.ar;
}

export function translateAttendanceStatus(status: string | null | undefined, locale: string = 'ar'): string {
  if (!status) return '—';
  const item = ATTENDANCE_STATUS_MAP[status.toLowerCase()];
  if (!item) return status;
  return locale === 'en' ? item.en : item.ar;
}

export function translateAdmissionStatus(status: string | null | undefined, locale: string = 'ar'): string {
  if (!status) return '—';
  const item = ADMISSION_STATUS_MAP[status.toLowerCase()];
  if (!item) return status;
  return locale === 'en' ? item.en : item.ar;
}

export function translateGroupStatus(status: string | null | undefined, locale: string = 'ar'): string {
  if (!status) return '—';
  const item = GROUP_STATUS_MAP[status.toLowerCase()];
  if (!item) return status;
  return locale === 'en' ? item.en : item.ar;
}

export function translateLessonStatus(status: string | null | undefined, locale: string = 'ar'): string {
  if (!status) return '—';
  const item = LESSON_STATUS_MAP[status.toLowerCase()];
  if (!item) return status;
  return locale === 'en' ? item.en : item.ar;
}

export function translateCertificateStatus(status: CertificateLiveStatus, locale: string = 'ar'): string {
  const item = CERTIFICATE_STATUS_MAP[status];
  if (!item) return status;
  return locale === 'en' ? item.en : item.ar;
}

export function translateAssessmentKind(isFinal: boolean, locale: string = 'ar'): string {
  if (locale === 'en') {
    return isFinal ? 'Final Assessment' : 'Midterm Assessment';
  }
  return isFinal ? 'تقييم نهائي' : 'تقييم مرحلي';
}
