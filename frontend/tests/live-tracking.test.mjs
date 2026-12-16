import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { PGlite } from '@electric-sql/pglite'

test('only assigned active staff can share and only active admins can view current GPS', async () => {
  const db = new PGlite()
  const migration = await readFile(new URL('../../backend/database/migrations/staff_live_tracking.sql', import.meta.url), 'utf8')
  const [staff, other, resident, admin, report, team] = Array.from({ length: 6 }, (_, i) => `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`)
  try {
    await db.exec(`create role anon; create role authenticated; create schema auth;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;
      create table public.users(id uuid primary key, role text, is_active boolean, team_id uuid, full_name text);
      create table public.teams(id uuid primary key, name text);
      create table public.reports(id uuid primary key, reference text, status text, assigned_staff_id uuid, assigned_team_id uuid, user_id uuid);`)
    for (const id of [staff, other, resident, admin]) await db.query('insert into auth.users values ($1)', [id])
    await db.query(`insert into public.users values ($1,'staff',true,$5,'Staff'),($2,'staff',true,null,'Other'),($3,'resident',true,null,'Resident'),($4,'admin',true,null,'Admin')`, [staff, other, resident, admin, team])
    await db.query("insert into public.teams values ($1,'Team Alpha')", [team])
    await db.query("insert into public.reports values ($1,'PW-1','verified',$2,$3,$4)", [report, staff, team, resident])
    await db.exec(migration)
    await db.exec(await readFile(new URL('../../backend/database/migrations/resident_live_tracking.sql', import.meta.url), 'utf8'))
    const runAs = (id, sql, params = []) => db.transaction(async (tx) => {
      await tx.exec('set local role authenticated')
      await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [id])
      return tx.query(sql, params)
    })
    const share = (id) => runAs(id, "select public.share_staff_navigation('PW-1',7.9,125.1,10)")
    await assert.rejects(share(resident), /Only active staff/)
    await assert.rejects(share(other), /not assigned/)
    await assert.rejects(runAs(staff, 'select * from public.staff_live_locations'), /permission denied/)
    await assert.rejects(db.transaction(async (tx) => { await tx.exec('set local role anon'); return tx.query('select * from public.admin_live_staff_locations()') }), /permission denied/)
    await share(staff)
    assert.equal((await runAs(resident, "select * from public.resident_live_staff_locations('PW-1')")).rows.length, 0)
    await runAs(staff, "select public.share_staff_navigation_for_report('PW-1',7.9,125.1,10,true)")
    assert.equal((await runAs(resident, "select * from public.resident_live_staff_locations('PW-1')")).rows.length, 1)
    assert.equal((await runAs(other, "select * from public.resident_live_staff_locations('PW-1')")).rows.length, 0)
    await share(staff)
    assert.equal((await runAs(resident, "select * from public.resident_live_staff_locations('PW-1')")).rows.length, 0)
    await assert.rejects(runAs(resident, 'select * from public.admin_live_staff_locations()'), /Only active administrators/)
    assert.equal((await runAs(admin, 'select * from public.admin_live_staff_locations()')).rows.length, 1)
    await db.query('update public.users set is_active = false where id = $1', [admin])
    await assert.rejects(runAs(admin, 'select * from public.admin_live_staff_locations()'), /Only active administrators/)
    await db.query('update public.users set is_active = true where id = $1', [admin])
    await db.exec("update public.staff_live_locations set updated_at = now() - interval '3 minutes'")
    assert.equal((await runAs(admin, 'select * from public.admin_live_staff_locations()')).rows.length, 0)
    await share(staff)
    await runAs(staff, 'select public.stop_staff_navigation_sharing()')
    assert.equal((await runAs(admin, 'select * from public.admin_live_staff_locations()')).rows.length, 0)
    await db.exec("update public.reports set status = 'resolved'")
    await assert.rejects(share(staff), /not assigned/)
  } finally { await db.close() }
})
