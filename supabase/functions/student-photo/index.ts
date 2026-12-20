// Supabase Edge Function: student-photo
//
// The only path in and out of the private student-photos bucket. A photo never
// gets a public link and is never listed: the student uploads their own, and a
// viewer gets a 60-second signed URL after the visibility question is answered.
//
// Who may view is decided in exactly one place: _shared/photoAccess.ts (D8).
// This file only gathers the facts that decision needs — is the caller an admin,
// is the caller the student, is the caller a trainer of a group the student is
// in — and passes them on.
//
// The service role is used here because the bucket has no client policy at all;
// the caller's identity is checked before anything is read, signed or written.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.118.0';
import { createStudentPhotoHandler } from './handler.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const BUCKET = 'student-photos';
const SIGNED_URL_SECONDS = 60;

const CONFIGURED = Boolean(SUPABASE_URL && ANON_KEY && SERVICE_KEY);
const admin = CONFIGURED
  ? createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })
  : null;

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, content-type, apikey, x-client-info, x-locale',
  'access-control-allow-methods': 'POST, OPTIONS',
};

const handle = createStudentPhotoHandler({
  configured: CONFIGURED,

  authenticate: async (req) => {
    const header = req.headers.get('Authorization') ?? '';
    if (!header.startsWith('Bearer ')) return null;
    const token = header.slice('Bearer '.length).trim();
    if (!token) return null;
    const caller = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false },
    });
    const { data, error } = await caller.auth.getUser();
    if (error || !data?.user) return null;
    return { id: data.user.id, token };
  },

  readFacts: async (callerId, studentId) => {
    if (!admin) return { isAdmin: false, isTrainerOfGroup: false };

    const { data: roleRow } = await admin
      .from('user_roles')
      .select('role')
      .eq('user_id', callerId)
      .eq('role', 'admin')
      .is('revoked_at', null)
      .maybeSingle();

    // A trainer sees a photo only for a student in a group they are assigned to.
    const { data: assignments } = await admin
      .from('trainer_assignments')
      .select('group_id')
      .eq('trainer_id', callerId)
      .is('ended_at', null);
    const groupIds = ((assignments as { group_id: string }[] | null) ?? []).map((a) => a.group_id);
    let isTrainerOfGroup = false;
    if (groupIds.length > 0) {
      const { data: membership } = await admin
        .from('group_memberships')
        .select('id')
        .eq('student_id', studentId)
        .is('ended_at', null)
        .in('group_id', groupIds)
        .maybeSingle();
      isTrainerOfGroup = Boolean(membership);
    }

    return { isAdmin: Boolean(roleRow), isTrainerOfGroup };
  },

  storePhoto: async ({ key, bytes, contentType }) => {
    if (!admin) return false;
    const { error } = await admin.storage.from(BUCKET).upload(key, bytes, {
      contentType,
      upsert: false,
    });
    return !error;
  },

  removePhoto: async (key) => {
    if (!admin) return;
    await admin.storage.from(BUCKET).remove([key]);
  },

  readMedia: async (studentId) => {
    if (!admin) return null;
    const { data, error } = await admin
      .from('student_media')
      .select('object_key')
      .eq('student_id', studentId)
      .eq('kind', 'photo')
      .maybeSingle();
    if (error || !data) return null;
    return { objectKey: (data as { object_key: string }).object_key };
  },

  writeMedia: async (args) => {
    if (!admin) return false;
    const { error } = await admin.from('student_media').upsert(
      {
        student_id: args.studentId,
        kind: 'photo',
        object_key: args.objectKey,
        content_type: args.contentType,
        byte_size: args.byteSize,
        width_px: args.width,
        height_px: args.height,
        uploaded_by: args.uploadedBy,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'student_id,kind' },
    );
    return !error;
  },

  signPhoto: async (objectKey) => {
    if (!admin) return null;
    const { data, error } = await admin.storage.from(BUCKET).createSignedUrl(objectKey, SIGNED_URL_SECONDS);
    if (error || !data?.signedUrl) return null;
    return data.signedUrl;
  },

  // Only a code, never a value: no applicant data can reach the log.
  logCode: (code) => console.error(`student-photo ${code}`),
});

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const res = await handle(req);
  for (const [key, value] of Object.entries(CORS)) res.headers.set(key, value);
  return res;
});
