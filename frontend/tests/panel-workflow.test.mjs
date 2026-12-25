import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const sqlFile = name => readFile(new URL('../../backend/database/' + name + '.sql', import.meta.url), 'utf8')
const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0')
const [admin, owner, other, alpha, beta, inactive, teamA, teamB] = Array.from({ length: 8 }, (_, i) => id(i + 1))

test('panel migrations on real schemas with Supabase roles, storage and auth stubs', async () => {
  const db = new PGlite()
  const run = async (sql, params = []) => (await db.query(sql, params)).rows
  const one = async (sql, params) => (await run(sql, params))[0]
  const as = async user => db.exec(`reset role; set role authenticated; set request.jwt.claim.sub='${user}';`)
  const migrate = async file => {
    try { await db.exec(await sqlFile(file)) }
    catch (e) { throw Error(file + ' ' + e.message + ' ' + e.position + ' ' + e.where) }
  }
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create schema storage;
      create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}');
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
      create table storage.objects(bucket_id text,name text);
      create function storage.foldername(text) returns text[] language sql as $$ select string_to_array($1,'/') $$;
      grant usage on schema auth,storage to anon,authenticated;
      grant select,insert,delete on storage.objects to authenticated;
      alter table storage.objects enable row level security;
      alter default privileges in schema public grant select,insert,update,delete on tables to authenticated;
    `)
    for (const name of ['user','report','notification','barangay','announcement','schedule','feedback','system_setting','role_permission','report_category','audit_log','teams']) await migrate('schema/' + name)
    for (const name of ['secure_staff_provisioning','report_arrivals','staff_live_tracking','resident_live_tracking','offline_report_sync','push_and_alert_triggers','harden_public_security_and_demo_tags']) await migrate('migrations/' + name)
    for (let pass = 0; pass < 2; pass++) {
      for (const name of ['incident_consolidation','consumer_verification','repair_job_orders','repair_progress_updates','automated_outage_alerts','incident_operations']) await migrate('migrations/' + name)
    }
    for (const uid of [admin,owner,other,alpha,beta,inactive]) await run('insert into auth.users(id,email) values($1,$2)', [uid,uid+'@example.test'])
    await db.exec(`
      update system_settings set value='false' where key='auto_publish_incidents';
      update barangays set contact_number='09000000001' where name='Poblacion';
      update barangays set contact_number='09000000002' where name='Lumbo';
      insert into teams(id,name) values('${teamA}','Alpha'),('${teamB}','Beta');
      update users set role='admin',is_active=id='${admin}' where id in ('${admin}','${inactive}');
      update users set address='Poblacion',notification_preferences='{"scheduledReminders":true}' where id='${owner}';
      update users set role='staff',team_id='${teamA}' where id='${alpha}';
      update users set role='staff',team_id='${teamB}' where id='${beta}';
    `)
    await as(owner)
    await run("insert into push_subscriptions(user_id,endpoint) values(auth.uid(),'https://fcm.googleapis.com/test')")
    await assert.rejects(run('select * from claim_powerwatch_push()'),/permission/)
    const submit = (n,lat=7.9) => one(`insert into reports(user_id,barangay,outage_type,started_time,pin_x,pin_y,latitude,longitude,client_submission_id,issue_tags)
      values(auth.uid(),'Poblacion','line-fault','Today',50,50,$1,125.1,$2,array['sparks','no-power']) returning *`, [lat,id(n)])
    await assert.rejects(run("insert into resident_reviews(resident_id,flagged,reason) values(auth.uid(),false,'test')"))
    const root = await submit(100)
    const repeat = await submit(101)
    await assert.rejects(submit(100), /unique/)
    const far = await submit(102,8.1)
    assert.equal(far.needs_review,false)
    await assert.rejects(run('insert into reports(user_id,status) values(auth.uid(),\'verified\')'),/permission/)
    await run("insert into storage.objects values('resident-selfies',$1)",[owner+'/private.jpg'])
    const selfie = await one('insert into resident_verifications(user_id,object_path) values(auth.uid(),$1) returning id',[owner+'/private.jpg'])
    await assert.rejects(run('select review_resident($1,true,null)',[selfie.id]))
    await as(other)
    const third = await submit(103)
    assert.equal((await run('select * from storage.objects')).length,0)
    await as(inactive)
    assert.equal((await one('select is_admin() as allowed')).allowed,false)
    await assert.rejects(run('select verify_incident($1,$2)',[root.reference,[]]))
    await as(admin)
    await run('select review_resident($1,true,null)',[selfie.id])
    await assert.rejects(run('select verify_incident($1,$2)',[root.reference,[far.reference]]))
    await run('select verify_incident($1,$2)',[root.reference,[repeat.reference,third.reference]])
    assert.equal((await run('select * from job_orders')).length,1)
    const packet = await one('select * from dispatch_packets where report_id=$1',[root.id])
    assert.equal(packet.liaison_phone,'09000000001')
    assert.deepEqual(packet.issue_tags,['sparks','no-power'])
    await run("insert into resident_reviews(resident_id,flagged,reason) values($1,true,'Review pin')",[owner])
    assert.equal((await run('select * from public_outage_map')).length,2)
    const plan = async (orders, ref=root.reference) => run('select save_repair_orders($1,$2,(select updated_at from reports where reference=$1))',[ref, JSON.stringify(orders)])
    const a = {team_id:teamA,starts_at:'2027-01-01T08:00:00+08',ends_at:'2027-01-01T10:00:00+08'}
    await plan([a,{team_id:teamB}])
    await run('select verify_incident($1,$2)',[far.reference,[]])
    await assert.rejects(plan([a],far.reference),/conflict/)
    await as(beta)
    const order = await one("select * from job_orders where state='assigned'")
    assert.equal(order.team_id,teamB)
    await run('select confirm_report_arrival($1,7.9,125.1,5)',[root.reference])
    await run('select share_staff_navigation_for_report($1,7.9,125.1,5,true)',[root.reference])
    assert.equal((await run("update reports set status='resolved' where id=$1 returning id",[root.id])).length,0)
    await assert.rejects(run("select assign_staff_team($1,$2)",[beta,teamA]))
    await as(admin)
    await run('select assign_staff_team($1,null)',[beta])
    assert.equal((await run("select * from admin_live_staff_locations()")).length,0)
    await as(beta)
    assert.equal((await run('select * from job_orders')).length,0)
    await as(admin)
    await run('select edit_staff_profile($1,$2)',[beta,JSON.stringify({team_id:teamB,full_name:'Crew member'})])
    assert.equal((await one('select team_id from users where id=$1',[beta])).team_id,teamB)
    await as(other)
    assert.equal((await one('select * from reports where reference=$1',[third.reference])).linked_stage,'arrived')
    assert.equal((await run('select * from incident_drafts')).length,0)
    await as(admin)
    await plan([a])
    await as(beta)
    assert.equal((await run('select * from reports')).length,0)
    await assert.rejects(run('select confirm_report_arrival($1,7.9,125.1,5)',[root.reference]))
    await as(admin)
    await plan([a,{team_id:teamB}])
    await as(beta)
    const progress = async (n,finished,files=[]) => run(`select record_repair_update($1,(select id from job_orders where state='assigned' limit 1),$2,$3,'Clearing','10 AM',$4)`,[id(n),root.reference,finished,JSON.stringify(files)])
    await run("insert into storage.objects values('report-evidence',$1)",[beta+'/site.jpg'])
    await progress(500,false,[{path:beta+'/site.jpg'}])
    await progress(500,false)
    assert.equal((await run('select * from repair_updates')).length,1)
    await as(other)
    const activity = await one('select resident_repair_activity($1) result',[third.reference])
    assert.equal(activity.result.orders.length,2)
    assert.equal(activity.result.updates[0].remarks,'Clearing')
    assert.equal(activity.result.updates[0].staff_id,undefined)
    assert.equal((await one('select resident_repair_activity($1) result',[root.reference])).result,null)
    assert.equal((await run('select * from dispatch_packets')).length,0)
    assert.equal((await run('select * from resident_reviews')).length,0)
    assert.equal((await run('select * from storage.objects where name=$1',[beta+'/site.jpg'])).length,1)
    await as(beta)
    await progress(501,true)
    assert.equal((await one('select * from reports')).status,'verified')
    await as(alpha)
    await progress(502,true)
    await as(owner)
    const own = await one('select * from reports where reference=$1',[repeat.reference])
    assert.equal(own.status,'resolved')
    assert.deepEqual(own.photos,[])
    assert.ok((await run("select * from notifications where report_reference=$1 and title='Your report was verified'",[repeat.reference])).length)
    await as(admin)
    const draft = await one('select * from incident_drafts where report_id=$1 and reviewed_at is null',[root.id])
    assert.equal(draft.stage,'resolved')
    await run("select decide_advisory($1,'Restored','Power is back',true)",[draft.id])
    await assert.rejects(run("select decide_advisory($1,'Restored','Power is back',true)",[draft.id]))
    await run("insert into schedules(title,barangay,date,start_time,end_time,status) values('Test','Lumbo, Poblacion',current_date+4,'10:00','12:00','published')")
    await db.exec('reset role')
    assert.equal((await run('select * from schedule_reminders')).length,2)
    await db.exec("update schedule_reminders set due_at=now() where hours_before=24; select run_powerwatch_reminders(); select run_powerwatch_reminders();")
    assert.equal((await run("select * from notifications where type='schedule' and user_id=$1",[owner])).length,2)
    await db.exec("set role service_role")
    const claimed = await run("select * from claim_powerwatch_push()")
    assert.equal(claimed.filter(row => row.event_type === 'schedule').length,2)
    assert.ok(claimed.filter(row => row.channel==='pwa_push').every(row => row.recipient_user_id === owner && row.leased_until))
    assert.equal(claimed.filter(row=>row.channel==='sms' && row.event_type==='scheduled_advisory').length,2)
    assert.equal(claimed.filter(row=>row.channel==='email' && row.event_type==='scheduled_advisory').length,1)
    assert.ok(claimed.some(row=>row.channel==='pwa_push' && row.title==='Repair progress updated'))
    assert.equal((await run("select * from claim_powerwatch_push()")).length,0)
    await run("update alert_deliveries set status='sent',leased_until=null where id=$1 and leased_until=$2",[claimed[0].id, claimed[0].leased_until])
    await db.exec("reset role")
    await as(owner)
    const nearby = await submit(104)
    const flagged = await submit(105)
    assert.equal(flagged.needs_review,true)
    await as(admin)
    await run('select set_report_demo_flag($1,true)',[flagged.reference])
    await assert.rejects(run('select verify_incident($1,$2)',[nearby.reference,[flagged.reference]]),/candidates/)
    assert.equal((await one('select status from reports where id=$1',[nearby.id])).status,'pending')
    await run('select verify_incident($1,$2)',[flagged.reference,[]])
    assert.equal((await run('select * from incident_drafts where report_id=$1',[flagged.id])).length,0)
    await assert.rejects(plan([{team_id:teamA}],flagged.reference))
    await run("update schedules set status='cancelled' where title='Test'")
    await db.exec('reset role')
    assert.equal((await run('select * from schedule_reminders')).length,0)
    await as(admin)
    await run("update system_settings set value='true' where key='auto_publish_incidents'")
    await as(owner)
    const verified = await submit(106)
    const linked = await submit(107)
    const suppressed = await submit(108)
    assert.equal(suppressed.needs_review,true)
    await as(admin)
    const countPublic = async () => (await run('select id from announcements')).length
    const initial = await countPublic()
    await run('select set_report_duplicate_flag($1,true)',[suppressed.reference])
    await run('select verify_incident($1,$2)',[suppressed.reference,[]])
    assert.equal(await countPublic(), initial)
    await run('select verify_incident($1,$2)',[verified.reference,[linked.reference]])
    assert.equal(await countPublic(), initial+1)
    await plan([{team_id:teamA}],verified.reference)
    assert.equal(await countPublic(), initial+2)
    await as(alpha)
    await run('select confirm_report_arrival($1,7.9,125.1,5)',[verified.reference])
    const record = async (n,done) => run("select record_repair_update($1,(select id from job_orders where state='assigned' limit 1),$2,$3,'Checked line','', '[]')",[id(n),verified.reference,done])
    await record(900,false)
    await record(901,true)
    await record(901,true)
    await as(admin)
    assert.equal(await countPublic(), initial+5)
    assert.equal((await run('select * from incident_drafts where report_id=$1 and announcement_id is not null',[verified.id])).length,5)
    assert.equal((await run('select * from incident_drafts where report_id=$1',[linked.id])).length,0)
    await run("insert into announcements(title,body,barangay,category,is_demo) values('Demo','Skip','Poblacion','advisory',true)")
    assert.equal((await run("select * from alert_deliveries where title='Demo'")).length,0)
    await run("update reports set status='rejected' where client_submission_id=$1",[id(104)])
    const dispatched = await run("select title from alert_deliveries where channel='pwa_push' and report_reference=$1",[verified.reference])
    for (const title of ['Your report was verified','Response team dispatched','Response crew arrived on site','Repair progress updated','Your report was resolved']) {
      assert.equal(dispatched.filter(row => row.title===title).length,1,title)
    }
    assert.equal((await run("select * from alert_deliveries where channel='pwa_push' and report_reference=$1 and body like '%rejected%'",[nearby.reference])).length,1)
    await as(owner)
    assert.ok((await run("select * from notifications where report_reference=(select reference from reports where client_submission_id=$1) and type='report_status'",[id(104)])).length)
  } finally { await db.close() }
})
