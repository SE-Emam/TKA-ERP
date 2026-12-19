// Supabase Edge Function: placement-test
//
// The only writer for the placement test. The browser posts one action at a
// time (start / answer / result / certificate) and never sees an answer key or
// touches the tables: placement_attempts, placement_answers and
// placement_certificates grant nothing to anon or authenticated, so this
// function is the whole public surface.
//
// Configuration (names only; no values in the repository):
//   SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
//   PLACEMENT_TEST_NOTIFY_URL        optional webhook for "a test was completed"
//   PLACEMENT_TEST_MAX_PER_SOURCE    optional, default 5 per hour
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.118.0';
import { corsHeaders, preflightResponse } from '../_shared/cors.ts';
import { hashSource, parseClientSource } from '../_shared/nationalId.ts';
import {
  createPlacementHandler,
  type AttemptState,
  type CertificateRecord,
  type PlacementDeps,
} from './handler.ts';
import type { AnswerRecord, PlacementResult } from './engine.ts';
import type { Band, Pool, Section } from './bank.ts';
import { buildNotification, sendNotification } from './notify.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const NOTIFY_URL = Deno.env.get('PLACEMENT_TEST_NOTIFY_URL') ?? '';
const MAX_PER_SOURCE = Number(Deno.env.get('PLACEMENT_TEST_MAX_PER_SOURCE') ?? '5');

const CONFIGURED = Boolean(SUPABASE_URL && SERVICE_KEY);
const admin = CONFIGURED ? createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } }) : null;

/** No 0/O, 1/I/L: a code is read off a printed page and typed back in. */
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function newCertificateCode(): string {
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  let out = '';
  for (const byte of bytes) out += CODE_ALPHABET[byte % CODE_ALPHABET.length];
  return out;
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

interface AttemptRow {
  id: string;
  status: 'in_progress' | 'completed';
  pool: Pool;
  age_band: string;
  escalated: boolean;
  plan: string[];
  position: number;
  started_at: string;
  score_percent: number | null;
  achieved_band: string | null;
  start_level: number | null;
  certificate_eligible: boolean | null;
  registration_offered: boolean | null;
  components: PlacementResult['components'] | null;
  bands: PlacementResult['bands'] | null;
}

async function loadAttempt(id: string): Promise<AttemptState | null> {
  const { data: row, error } = await admin!
    .from('placement_attempts')
    .select(
      'id,status,pool,age_band,escalated,plan,position,started_at,score_percent,achieved_band,start_level,certificate_eligible,registration_offered,components,bands',
    )
    .eq('id', id)
    .maybeSingle<AttemptRow>();
  if (error) throw new Error('attempt read failed');
  if (!row) return null;

  const { data: answers, error: answerError } = await admin!
    .from('placement_answers')
    .select('item_id,band,section,correct')
    .eq('attempt_id', id)
    .order('position', { ascending: true });
  if (answerError) throw new Error('answer read failed');

  const { data: certificate } = await admin!
    .from('placement_certificates')
    .select('code')
    .eq('attempt_id', id)
    .maybeSingle<{ code: string }>();

  const records: AnswerRecord[] = (answers ?? []).map((answer) => ({
    itemId: answer.item_id as string,
    band: answer.band as Band,
    section: answer.section as Section,
    correct: Boolean(answer.correct),
  }));

  const result: PlacementResult | null =
    row.status === 'completed' && row.achieved_band
      ? {
          scorePercent: Number(row.score_percent ?? 0),
          achieved: row.achieved_band as PlacementResult['achieved'],
          startLevel: (row.start_level as PlacementResult['startLevel']) ?? null,
          certificateEligible: Boolean(row.certificate_eligible),
          registrationOffered: Boolean(row.registration_offered),
          components: row.components ?? [],
          bands: row.bands ?? [],
        }
      : null;

  return {
    id: row.id,
    status: row.status,
    pool: row.pool,
    ageBand: row.age_band,
    escalated: Boolean(row.escalated),
    plan: Array.isArray(row.plan) ? row.plan : [],
    position: row.position ?? 0,
    startedAt: new Date(row.started_at).getTime(),
    answers: records,
    result,
    certificateCode: certificate?.code ?? null,
  };
}

const deps: PlacementDeps = {
  configured: CONFIGURED,
  maxPerSource: Number.isFinite(MAX_PER_SOURCE) && MAX_PER_SOURCE > 0 ? MAX_PER_SOURCE : 5,
  now: () => Date.now(),
  newCertificateCode,

  createAttempt: async (row) => {
    const { data, error } = await admin!
      .from('placement_attempts')
      .insert({
        full_name: row.name,
        phone: row.phone,
        email: row.email,
        age: row.age,
        age_band: row.ageBand,
        pool: row.pool,
        locale: row.locale,
        consent_given: true,
        plan: row.plan,
        position: 0,
        source_hash: row.sourceHash ? `\\x${row.sourceHash}` : null,
      })
      .select('id,started_at')
      .single<{ id: string; started_at: string }>();
    if (error || !data) throw new Error('attempt insert failed');
    return {
      id: data.id,
      status: 'in_progress',
      pool: row.pool,
      ageBand: row.ageBand,
      escalated: false,
      plan: row.plan,
      position: 0,
      startedAt: new Date(data.started_at).getTime(),
      answers: [],
      result: null,
      certificateCode: null,
    };
  },

  getAttempt: loadAttempt,

  saveProgress: async (id, patch) => {
    const { error } = await admin!
      .from('placement_attempts')
      .update({ plan: patch.plan, position: patch.position, escalated: patch.escalated })
      .eq('id', id)
      .eq('status', 'in_progress');
    if (error) throw new Error('progress update failed');
  },

  saveAnswer: async (id, position, record, chosen, elapsedMs) => {
    const { error } = await admin!.from('placement_answers').insert({
      attempt_id: id,
      position,
      item_id: record.itemId,
      band: record.band,
      section: record.section,
      chosen,
      correct: record.correct,
      elapsed_ms: elapsedMs,
    });
    if (error) throw new Error('answer insert failed');
  },

  completeAttempt: async (id, result, certificateCode) => {
    const { error } = await admin!
      .from('placement_attempts')
      .update({
        status: 'completed',
        completed_at: new Date().toISOString(),
        score_percent: result.scorePercent,
        achieved_band: result.achieved,
        start_level: result.startLevel,
        certificate_eligible: result.certificateEligible,
        registration_offered: result.registrationOffered,
        components: result.components,
        bands: result.bands,
      })
      .eq('id', id)
      .eq('status', 'in_progress');
    if (error) throw new Error('attempt completion failed');

    if (certificateCode && result.achieved !== 'pre-a1') {
      // Six calendar months, so "valid for six months" on the printed page is
      // exactly true whatever the month lengths are.
      const expiry = new Date();
      expiry.setMonth(expiry.getMonth() + 6);
      const expires = expiry.toISOString();
      const { error: certificateError } = await admin!.from('placement_certificates').insert({
        code: certificateCode,
        attempt_id: id,
        level: result.achieved,
        expires_at: expires,
      });
      if (certificateError) throw new Error('certificate insert failed');
    }
  },

  readCertificate: async (code) => {
    const { data, error } = await admin!
      .from('placement_certificates')
      .select('code,level,issued_at,expires_at,revoked_at,placement_attempts(full_name)')
      .eq('code', code)
      .maybeSingle<{
        code: string;
        level: Band;
        issued_at: string;
        expires_at: string;
        revoked_at: string | null;
        placement_attempts: { full_name: string } | { full_name: string }[] | null;
      }>();
    if (error) throw new Error('certificate read failed');
    if (!data) return null;
    const owner = Array.isArray(data.placement_attempts)
      ? data.placement_attempts[0]
      : data.placement_attempts;
    const record: CertificateRecord = {
      code: data.code,
      name: owner?.full_name ?? '',
      level: data.level,
      issuedAt: data.issued_at,
      expiresAt: data.expires_at,
      revoked: Boolean(data.revoked_at),
    };
    return record;
  },

  recordSource: async (hash) => {
    const { data, error } = await admin!.rpc('placement_source_hit', { p_source_hash: hash });
    if (error) throw new Error('counter unavailable');
    return Number(data ?? 0);
  },

  notify: async (payload) => {
    await sendNotification(NOTIFY_URL || null, buildNotification(payload));
  },

  log: (stage) => {
    // Fixed categories only: no name, no phone, no email, no error text.
    console.error(`placement-test: ${stage}`);
  },
};

const handle = createPlacementHandler(deps);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return preflightResponse(req);
  try {
    const source = parseClientSource(req.headers);
    const hash = source ? toHex(await hashSource(source)) : null;
    const response = await handle(req, hash);
    const headers = new Headers(response.headers);
    for (const [key, value] of Object.entries(corsHeaders(req))) headers.set(key, value);
    return new Response(response.body, { status: response.status, headers });
  } catch {
    return new Response(JSON.stringify({ error: 'service unavailable' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json', ...corsHeaders(req) },
    });
  }
});
