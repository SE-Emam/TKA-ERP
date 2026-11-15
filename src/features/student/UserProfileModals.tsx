import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLocale, rememberLocale, type Locale } from '../../i18n/locale';
import { IconCamera, IconX, IconMail, IconSettings } from './icons';
import './student-profile.css';

/**
 * Shared user-profile surfaces (student masthead + workspace hero):
 * - AvatarEditModal: functional *local* photo management (device-local storage).
 * - SettingsModal: official enrollment data + functional interface-language switch.
 *
 * Per project governance (03-roles-workflows-decisions.md / 08-security-and-rls.md):
 * no server-side avatar storage or auth flow is provisioned yet — the modal works,
 * but it is honest about its scope: saved photos persist only in this browser
 * (localStorage), never claiming a server-side profile update.
 */

const avatarKey = (userId?: string | null) => `tka.avatar.${userId ?? 'anon'}`;

// Storage access is best-effort: private browsing or a storage quota error must
// not break the profile UI, so these helpers degrade silently to "no avatar".
export function readLocalAvatar(userId?: string | null): string | null {
  if (typeof window === 'undefined' || !userId) return null;
  try {
    return window.localStorage.getItem(avatarKey(userId));
  } catch {
    return null;
  }
}

export function writeLocalAvatar(userId: string | null | undefined, dataUrl: string): boolean {
  if (!userId) return false;
  try {
    window.localStorage.setItem(avatarKey(userId), dataUrl);
    return true;
  } catch {
    return false;
  }
}

export function removeLocalAvatar(userId: string | null | undefined): boolean {
  if (!userId) return false;
  try {
    window.localStorage.removeItem(avatarKey(userId));
    return true;
  } catch {
    return false;
  }
}

function useEscapeKey(onClose: () => void, active: boolean) {
  useEffect(() => {
    if (!active) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && typeof onClose === 'function') onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [active, onClose]);
}

export interface AvatarEditModalProps {
  userId: string | null | undefined;
  displayName?: string;
  open: boolean;
  onClose: () => void;
  /** Called with the persisted data URL on save, or null on removal. */
  onSaved?: (dataUrl: string | null) => void;
}

export function AvatarEditModal({ userId, displayName, open, onClose, onSaved }: AvatarEditModalProps) {
  const { locale } = useLocale();
  const isAr = locale === 'ar';
  const [preview, setPreview] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [existing, setExisting] = useState<string | null>(() => readLocalAvatar(userId));

  useEscapeKey(onClose, open);

  useEffect(() => {
    if (open) {
      setExisting(readLocalAvatar(userId));
      setPreview(null);
      setFileName(null);
    }
  }, [open, userId]);

  if (!open) return null;

  const initials = (displayName || '')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0])
    .join('');

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => setPreview(typeof reader.result === 'string' ? reader.result : null);
    reader.readAsDataURL(file);
  };

  const handleSave = () => {
    if (!preview || !userId) return;
    if (writeLocalAvatar(userId, preview)) {
      onSaved?.(preview);
      onClose();
    }
  };

  const handleRemove = () => {
    if (!userId) return;
    removeLocalAvatar(userId);
    setExisting(null);
    setPreview(null);
    onSaved?.(null);
    onClose();
  };

  const readyToSave = preview !== null;
  const shown = preview ?? existing;
  const removable = (existing !== null || preview !== null);

  return (
    <div className="sp-modal-overlay" role="presentation" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sp-modal-panel" role="dialog" aria-modal="true" aria-label={isAr ? 'تغيير الصورة الشخصية' : 'Edit Profile Photo'}>
        <div className="sp-modal-head">
          <h3>{isAr ? 'تغيير الصورة الشخصية' : 'Edit Profile Photo'}</h3>
          <button type="button" className="sp-modal-close" onClick={onClose} aria-label={isAr ? 'إغلاق' : 'Close'}>
            <IconX width="16" height="16" />
          </button>
        </div>
        <div className="sp-modal-body">
          <div className="sp-modal-preview">
            {shown ? (
              <img src={shown} alt={isAr ? 'معاينة الصورة' : 'Preview'} />
            ) : (
              <span className="sp-preview-placeholder">{initials || (isAr ? 'ط' : 'U')}</span>
            )}
            <div>
              <label htmlFor="sp-avatar-input">
                {isAr ? 'اختر صورة جديدة (PNG / JPG / WebP)' : 'Choose a new photo (PNG / JPG / WebP)'}
              </label>
              <input id="sp-avatar-input" type="file" accept="image/png,image/jpeg,image/webp" onChange={handleFile} />
              {fileName && <p className="sp-modal-hint" dir="ltr">{fileName}</p>}
            </div>
          </div>
          <div className="sp-modal-note">
            <strong>{isAr ? 'نطاق عمل هذه الوظيفة: ' : 'Current capability scope: '}</strong>
            {isAr
              ? 'تُحفظ الصورة المختارة فعلياً وتظهر في ترويسة بروفايلك مباشرة، لكن مخزنها محلي داخل هذا المتصفح وهذا الجهاز فقط؛ خدمة تخزين مركزية موصولة بجداول المنظومة غير مُفعّلة بعد، فهي وفق حدود الوثائق المنشورة لا تُوهم بحفظ لا وجود له.'
              : 'The selected photo is saved and displayed immediately, but its store is local to this browser and device only; a central storage service wired to the system tables is not provisioned yet, per published docs. Nothing pretends a server-side save.'}
          </div>
        </div>
        <div className="sp-modal-actions">
          {removable && (
            <button type="button" className="sp-btn-danger" onClick={handleRemove}>
              {isAr ? 'إزالة الصورة المختارة' : 'Remove Selected Photo'}
            </button>
          )}
          <button type="button" className="sp-btn-secondary" onClick={onClose}>
            {isAr ? 'إلغاء' : 'Cancel'}
          </button>
          <button type="button" className="sp-btn-primary" onClick={handleSave} disabled={!readyToSave}>
            <IconCamera width="15" height="15" />
            <span>{isAr ? 'حفظ الصورة' : 'Save Photo'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export interface SettingsModalProps {
  userId: string | null | undefined;
  displayName?: string;
  email?: string;
  /** Display-only academic number (students only; derived from the profile UUID). */
  academicCode?: string;
  open: boolean;
  onClose: () => void;
}

export function SettingsModal({ displayName, email, academicCode, open, onClose }: SettingsModalProps) {
  const { locale, appPath } = useLocale();
  const navigate = useNavigate();
  const isAr = locale === 'ar';

  useEscapeKey(onClose, open);
  if (!open) return null;

  // Mirrors App.tsx languageTarget(): the browser URL is the authoritative
  // locale carrier (LocaleGate), so switching navigates to the sibling path.
  const switchLocale = (next: Locale) => {
    if (next === locale) return;
    rememberLocale(next);
    onClose();
    navigate(appPath === '/' ? `/${next}` : `/${next}${appPath}`);
  };

  const languageOptions: { id: Locale; ar: string; en: string }[] = [
    { id: 'ar', ar: 'العربية', en: 'العربية (Arabic)' },
    { id: 'en', ar: 'الإنجليزية', en: 'English' },
  ];

  return (
    <div className="sp-modal-overlay" role="presentation" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sp-modal-panel" role="dialog" aria-modal="true" aria-label={isAr ? 'إعدادات الحساب' : 'Account Settings'}>
        <div className="sp-modal-head">
          <h3>
            <IconSettings width="16" height="16" style={{ verticalAlign: '-3px', marginInlineEnd: 8 }} />
            {isAr ? 'إعدادات الحساب' : 'Account Settings'}
          </h3>
          <button type="button" className="sp-modal-close" onClick={onClose} aria-label={isAr ? 'إغلاق' : 'Close'}>
            <IconX width="16" height="16" />
          </button>
        </div>

        <div className="sp-modal-body">
          <div>
            {displayName && (
              <div className="sp-setting-row">
                <span className="sp-setting-key">{isAr ? 'الاسم الرسمي' : 'Official Name'}</span>
                <span className="sp-row-value">{displayName}</span>
              </div>
            )}
            {academicCode && (
              <div className="sp-setting-row">
                <span className="sp-setting-key">{isAr ? 'الرقم الأكاديمي' : 'Academic No.'}</span>
                <span className="sp-row-value sp-doc-tag">{academicCode}</span>
              </div>
            )}
            {email && (
              <div className="sp-setting-row">
                <span className="sp-setting-key">{isAr ? 'البريد الرسمي' : 'Official Email'}</span>
                <span className="sp-row-value" dir="ltr">
                  <IconMail width="13" height="13" style={{ verticalAlign: '-2px', marginInlineEnd: 4 }} />
                  {email}
                </span>
              </div>
            )}
          </div>

          {/* Functional interface language switch (URL-carried locale, same as the site header) */}
          <div>
            <label>{isAr ? 'لغة الواجهة' : 'Interface Language'}</label>
            <div className="sp-language-row" role="group" aria-label={isAr ? 'اختيار لغة الواجهة' : 'Interface language'}>
              {languageOptions.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`sp-language-option${opt.id === locale ? ' active' : ''}`}
                  aria-pressed={opt.id === locale}
                  onClick={() => switchLocale(opt.id)}
                >
                  {isAr ? opt.ar : opt.en}
                  {opt.id === locale && <span className="sp-language-badge">{isAr ? 'مفعّلة' : 'Active'}</span>}
                </button>
              ))}
            </div>
            <p className="sp-modal-hint" style={{ marginTop: 6 }}>
              {isAr
                ? 'يتغير مفعّل التبديل فوراً في هذه البيانات والقوالب كلاها (نفس آلية استبدال الترويسة الرسمي).'
                : 'Switching applies immediately across the page (same official mechanism as the site header).'}
            </p>
          </div>

          <div className="sp-setting-disabled">
            <strong>{isAr ? 'غير متاح في هذا الإصدار:' : 'Not available in this release:'}</strong>{' '}
            {isAr
              ? 'تحديث رقم هاتف ولي الأمر (يُدار مشفّراً ضمن بيانات الطالب الخاصة بواسطة موظف معتمد فقط)، وتغيير كلمة المرور (تدفق المصادقة الرسمي غير مُوصل بهذه المساحة بعد).'
              : 'Guardian phone updates (handled encrypted through official staff via private student data) and password changes (no official auth flow wired to this workspace yet).'}
          </div>
        </div>

        <div className="sp-modal-actions">
          <button type="button" className="sp-btn-secondary" onClick={onClose}>
            {isAr ? 'إغلاق' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
}
