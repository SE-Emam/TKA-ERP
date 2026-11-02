/** Domain values confirmed by the owner or explicit data contracts. */
export type Currency = 'EGP' | 'SAR' | 'AED';

export type SubscriptionPeriod =
  | 'monthly'
  | 'quarterly'
  | 'semiannual'
  | 'annual';

export type PaymentMethod =
  | 'instapay'
  | 'wallet'
  | 'bank_transfer'
  | 'branch_cash';

export type AdmissionStatus = 'pending' | 'approved' | 'rejected' | 'withdrawn';

export type EnrollmentStatus =
  | 'pending'
  | 'active'
  | 'completed'
  | 'withdrawn'
  | 'suspended';

export type LessonStatus = 'scheduled' | 'live' | 'ended' | 'cancelled';

/** Integer minor units; never a floating-point currency amount. */
export interface SubscriptionTerms {
  enrollmentId: string;
  amountMinor: string;
  currency: Currency;
  period: SubscriptionPeriod;
  startsOn: string;
  endsOn?: string;
}

/** A due is a manual command against an existing subscription, not a schedule. */
export interface CreateDueCommand {
  subscriptionId: string;
  dueOn: string;
  amountMinor: string;
  currency: Currency;
}

/** Represents only a successful, full payment attempt. */
export interface RecordPaymentCommand {
  dueId: string;
  amountMinor: string;
  currency: Currency;
  method: PaymentMethod;
  paidAt: string;
  idempotencyKey: string;
}
