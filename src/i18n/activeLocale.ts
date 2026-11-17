/**
 * The language the interface is currently rendered in.
 *
 * Error messages are produced inside callbacks and asynchronous handlers, far
 * from the component that owns them, so they cannot read the locale from a
 * React context at that point. The locale provider publishes the active
 * language here, and the message helpers use it as their default.
 */
export type ActiveLocale = 'ar' | 'en';

let active: ActiveLocale = 'ar';

export function setActiveLocale(locale: ActiveLocale): void {
  active = locale;
}

export function getActiveLocale(): ActiveLocale {
  return active;
}
