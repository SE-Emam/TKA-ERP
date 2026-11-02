// Messaging provider contract. Implementations must be server-side (Edge Function)
// or a trusted worker. Never call a provider from the browser with real secrets.

export interface OutboxMessage {
  id: string;
  recipient: string;
  templateKey: string;
  channel: 'email' | 'whatsapp';
  payload: Record<string, unknown>;
  idempotencyKey: string;
}

export interface SendResult {
  ok: boolean;
  providerMessageId?: string;
  error?: string;
}

export interface MessagingProvider {
  readonly name: string;
  send(message: OutboxMessage): Promise<SendResult>;
}

export const MESSAGING_DISABLED = 'Messaging provider is disabled (no credentials or owner approval).';
