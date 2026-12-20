/**
 * The "already written for a person" registry.
 *
 * Two kinds of text reach an error panel. One is a technical payload from the
 * database or the network, which has to be translated before anyone sees it. The
 * other is copy the interface itself wrote in the language it is open in: a
 * validation hint, a field message. That second kind must arrive exactly as
 * written.
 *
 * Marking is explicit rather than guessed, because a guess would eventually let a
 * technical string through to a visitor. Before this registry had a name, the
 * panel kept its own private set, so a form could not mark its own copy without
 * importing the whole error translator, and the English messages fell through to
 * the generic fallback (UX report, finding 1).
 *
 * Pure module: no browser, no framework, testable on its own.
 */
const humanized = new Set<string>();

/** Mark a message as final and return it unchanged. */
export function humanMessage(message: string): string {
  humanized.add(message);
  return message;
}

/** True when this exact text was marked by humanMessage. */
export function isHumanMessage(message: string): boolean {
  return humanized.has(message);
}
