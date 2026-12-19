// Unit tests for the staff placement queue's database privileges.
//
// The queue reads public.placement_attempts with an embedded
// placement_certificates(code) and writes exactly one column, lead_status. The
// migration created the row policies but revoked every table privilege from
// authenticated first, so an administrator's select and update failed with
// "permission denied" before a policy was ever consulted. A policy is not a
// privilege.
//
// This test reads the real migration and the real queue source, derives what the
// queue needs from the code rather than from a hand-written list, and fails when
// the migration stops granting it. The last case runs the same check against the
// migration as it was before the grants were added, so the test is shown to
// catch the defect it exists for.
// Run with: node --experimental-strip-types tests/unit/placementAdminGrants.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const results: string[] = [];
function test(name: string, fn: () => void) {
  fn();
  results.push(`PASS ${name}`);
}

const migrationPath = fileURLToPath(
  new URL('../../supabase/migrations/20261238000000_placement_test.sql', import.meta.url),
);
const queuePath = fileURLToPath(
  new URL('../../src/features/placement-test/PlacementResultsQueue.tsx', import.meta.url),
);

const migrationSql = readFileSync(migrationPath, 'utf8');
const queueSource = readFileSync(queuePath, 'utf8');

/** Strip SQL comments and collapse whitespace so a statement can be matched. */
function normalise(sql: string): string {
  return sql.replace(/--[^\n]*/g, ' ').replace(/\s+/g, ' ').toLowerCase();
}

/** The tables the queue reads: its own table plus every embedded relation. */
function tablesReadByQueue(source: string): string[] {
  const base = source.match(/\.from\('([a-z_]+)'\)/)?.[1];
  const selectList = source.match(/const SELECT =\s*'([^']+)'/)?.[1] ?? '';
  const embedded = [...selectList.matchAll(/([a-z_]+)\(/g)].map((match) => match[1]);
  return [...new Set([...(base ? [base] : []), ...embedded])].sort();
}

/** The single column the queue writes. */
function columnWrittenByQueue(source: string): string {
  return source.match(/\.update\(\{\s*([a-z_]+):/)?.[1] ?? '';
}

const selectGrant = (table: string) =>
  new RegExp(`grant select on (table )?public\\.${table} to authenticated`);
const columnUpdateGrant = (table: string, column: string) =>
  new RegExp(`grant update \\( ?${column} ?\\) on (table )?public\\.${table} to authenticated`);

/** One message per privilege the queue needs and the migration does not grant. */
function missingPrivileges(sql: string, tables: string[], column: string): string[] {
  const text = normalise(sql);
  const missing: string[] = [];
  for (const table of tables) {
    if (!selectGrant(table).test(text)) missing.push(`no select grant to authenticated on ${table}`);
  }
  if (column && tables.includes('placement_attempts')) {
    if (!columnUpdateGrant('placement_attempts', column).test(text)) {
      missing.push(`no update(${column}) grant to authenticated on placement_attempts`);
    }
  }
  return missing;
}

const tables = tablesReadByQueue(queueSource);
const written = columnWrittenByQueue(queueSource);

test('the queue reads the attempts table and the certificate code it joins', () => {
  assert.ok(tables.includes('placement_attempts'), `tables read: ${tables.join(', ')}`);
  assert.ok(tables.includes('placement_certificates'), `tables read: ${tables.join(', ')}`);
});

test('the queue writes one column, the lead status', () => {
  assert.equal(written, 'lead_status');
});

test('the migration grants select on every table the queue reads', () => {
  assert.deepEqual(missingPrivileges(migrationSql, tables, written), []);
});

test('each table the queue reads still has an admin policy, so the grant is scoped', () => {
  const text = normalise(migrationSql);
  for (const table of tables) {
    assert.match(
      text,
      new RegExp(`create policy ${table}_admin_read on public\\.${table} for select to authenticated using \\( ?public\\.is_admin\\(\\) ?\\)`),
      `${table} has no admin read policy`,
    );
  }
});

test('the grants come after the revokes that strip the same privileges', () => {
  const text = normalise(migrationSql);
  for (const table of tables) {
    const revokeAt = text.indexOf(`revoke all on table public.${table} from anon, authenticated`);
    assert.ok(revokeAt >= 0, `${table} is not revoked from authenticated`);
    const grantAt = text.search(selectGrant(table));
    assert.ok(grantAt > revokeAt, `the select grant on ${table} is revoked again later in the migration`);
  }
});

test('the check fails on the migration as it was before the fix', () => {
  const beforeFix = migrationSql.replace(/^\s*grant (select|update)[^\n]*$/gm, '');
  const missing = missingPrivileges(beforeFix, tables, written);
  assert.ok(missing.includes('no select grant to authenticated on placement_attempts'), missing.join('; '));
  assert.ok(missing.includes('no select grant to authenticated on placement_certificates'), missing.join('; '));
  assert.ok(
    missing.includes('no update(lead_status) grant to authenticated on placement_attempts'),
    missing.join('; '),
  );
});

console.log(results.join('\n'));
console.log(`\n${results.length} unit cases PASSED`);
