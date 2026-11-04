import { useEffect, useRef } from 'react';

/**
 * WP-5 — Lightweight modal accessibility hook (no external dependencies).
 *
 * Contract (28-architect-work-order-ui-remediation.md, WP-5 §1):
 * 1. Escape key closes the open modal immediately.
 * 2. Tab / Shift+Tab focus cycles exclusively between focusable elements
 *    inside the dialog while it is open (focus trap).
 * 3. When the modal closes (Escape, Cancel, or close button), document.activeElement
 *    is restored deterministically to the button that opened it.
 *
 * Usage:
 *   const confirmModal = useModalTrap(showConfirm, () => setShowConfirm(false));
 *   <button className="button ..." onClick={() => setShowConfirm(true)}>…</button>
 *   {showConfirm && (
 *     <div className="x-overlay" onClick={…}>
 *       <div ref={confirmModal.dialogRef} role="dialog" aria-modal="true">…</div>
 *     </div>
 *   )}
 */

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

function getFocusableList(dialog: HTMLElement | null): HTMLElement[] {
  if (!dialog) return [];
  const all = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
  // Keep only elements actually rendered and visible (offsetParent rules out display:none).
  const visible = all.filter((el) => el.offsetParent !== null);
  return visible.length > 0 ? visible : all;
}

export function useModalTrap(isOpen: boolean, onClose: () => void) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;

    // Snapshot the opener BEFORE moving focus anywhere else. The effect runs
    // right after the open state commits, while the activating button is still
    // the document's active element.
    openerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const dialog = dialogRef.current;

    let focusFrame = 0;
    focusFrame = requestAnimationFrame(() => {
      const list = getFocusableList(dialog);
      if (list.length > 0) {
        list[0].focus();
      } else {
        dialog?.focus();
      }
    });

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        // Capture phase + stopPropagation keeps workspace/header Escape
        // handlers (navigation, dropdowns) from reacting to the modal close.
        event.stopPropagation();
        event.preventDefault();
        onCloseRef.current();
        return;
      }

      if (event.key !== 'Tab') return;

      const list = getFocusableList(dialog);
      if (list.length === 0) {
        event.preventDefault();
        if (dialog) {
          dialog.focus();
        }
        return;
      }

      const first = list[0];
      const last = list[list.length - 1];
      const active = document.activeElement;

      if (!(active instanceof HTMLElement) || !dialog?.contains(active) || active === dialog) {
        // Focus escaped the dialog or never entered it: pull it back in.
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
        return;
      }

      if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', onKeyDown, true);

    return () => {
      cancelAnimationFrame(focusFrame);
      document.removeEventListener('keydown', onKeyDown, true);
      // Deterministic focus return to the original opener button.
      const opener = openerRef.current;
      openerRef.current = null;
      if (opener && document.contains(opener)) {
        opener.focus();
      }
    };
  }, [isOpen]);

  return { dialogRef, openerRef };
}
