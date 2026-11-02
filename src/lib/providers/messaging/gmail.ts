// Gmail SMTP adapter — SERVER-SIDE ONLY (Supabase Edge Function or trusted worker).
// Credentials come from environment variables; never from the client bundle.
// Gmail requires an App Password (not the account password) for SMTP auth.

import type { MessagingProvider, OutboxMessage, SendResult } from './types';
import { supabase } from '../../supabase/client';

export class GmailAdapter implements MessagingProvider {
  readonly name = 'gmail';
  private readonly user: string;
  private readonly password: string;
  private readonly from: string;

  constructor() {
    this.user = (globalThis as any).Deno?.env?.get?.('GMAIL_USER') ?? process.env.GMAIL_USER ?? '';
    this.password = (globalThis as any).Deno?.env?.get?.('GMAIL_APP_PASSWORD') ?? process.env.GMAIL_APP_PASSWORD ?? '';
    this.from = (globalThis as any).Deno?.env?.get?.('MESSAGING_FROM_ADDRESS') ?? process.env.MESSAGING_FROM_ADDRESS ?? this.user;
  }

  isConfigured(): boolean {
    return Boolean(this.user && this.password);
  }

  async send(message: OutboxMessage): Promise<SendResult> {
    if (!this.isConfigured()) {
      return { ok: false, error: 'Gmail adapter not configured (missing GMAIL_USER/GMAIL_APP_PASSWORD).' };
    }
    if (!supabase) {
      return { ok: false, error: 'Supabase client not configured.' };
    }
    const { data, error } = await supabase.functions.invoke('send-email', {
      body: { to: message.recipient, subject: message.templateKey, text: JSON.stringify(message.payload) },
    });
    if (error) return { ok: false, error: error.message };
    if (!data?.ok) return { ok: false, error: data?.error ?? 'unknown' };
    return { ok: true, providerMessageId: data?.resp };
  }
}