"""Local Supabase integration test. Requires Docker and the Supabase database container.
Copies schema and public plan definitions into a uniquely named temporary database,
runs competing authenticated transactions, verifies ledger/stock invariants, then
drops only the database carrying this test's ownership marker. No live app data is changed.
Run: python3 supabase/tests/circle_reward_shop_concurrency.py
"""
import subprocess, pathlib, concurrent.futures, time, os
container=os.environ.get('CIRCLES_TEST_CONTAINER','supabase_db_qrmpogczieanpahxxxkc')
name='codex_shop_test_'+str(time.time_ns())
root=pathlib.Path(__file__).resolve().parents[2]
marker='Codex isolated reward-shop concurrency verification'
def docker(*args, data=None):
 return subprocess.run(['docker','exec','-i',container,*args], input=data, text=True, capture_output=True)
def sql(query, database=name, check=True):
 result=docker('psql','-U','supabase_admin','-d',database,'-v','ON_ERROR_STOP=1','-qAt',data=query)
 if check and result.returncode: raise RuntimeError(result.stderr[-1200:])
 return result
created=False
try:
 r=docker('createdb','-U','supabase_admin',name)
 if r.returncode: raise RuntimeError(r.stderr)
 created=True
 sql("COMMENT ON DATABASE "+name+" IS '"+marker+"';")
 schema=docker('pg_dump','-U','postgres','-d','postgres','--schema-only','--no-owner')
 if schema.returncode: raise RuntimeError(schema.stderr[-1000:])
 sql(schema.stdout)
 plans=docker('pg_dump','-U','postgres','-d','postgres','--data-only','--no-owner','--table=public.subscription_plans')
 sql(plans.stdout)
 migrations=['20261219010000_bible_highlights.sql','20261219020000_weekly_challenge_schedule.sql','20261220010000_weekly_challenge_completion.sql','20261231020000_member_growth.sql','20270101020000_circle_reward_rules.sql','20270101030000_circle_reward_shop.sql']
 tables=['circle_bible_highlights','circle_weekly_challenges','circle_weekly_challenge_completions','circle_growth_settings','circle_reward_rules','circle_shop_settings']
 for migration,table in zip(migrations,tables):
  if sql(f"SELECT to_regclass('public.{table}') IS NOT NULL;").stdout.strip()!='t':
   sql((root/'supabase/migrations'/migration).read_text())
 fixture=(root/'supabase/tests/circle_reward_shop.sql').read_text().split('-- An existing activity',1)[0]
 sql(fixture+'\nRESET ROLE; COMMIT;')
 sql("""INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) VALUES('61000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000000','authenticated','authenticated','shop-race@example.test','',now(),'{}','{}',now(),now());
 INSERT INTO public.people(id,organization_id,first_name,last_name,email,birthdate,status,membership_type,evangelism_stage) VALUES('61000000-0000-0000-0000-000000000104','61000000-0000-0000-0000-000000000010','Race','Member','shop-race@example.test','1990-01-01','Active','Member','Small Group');
 INSERT INTO public.circle_user_links(organization_id,user_id,person_id,status) VALUES('61000000-0000-0000-0000-000000000010','61000000-0000-0000-0000-000000000004','61000000-0000-0000-0000-000000000104','active');
 INSERT INTO public.cell_group_members(cell_group_id,person_id) VALUES('61000000-0000-0000-0000-000000000201','61000000-0000-0000-0000-000000000104');
 INSERT INTO public.circle_shop_wallets(organization_id,person_id,balance) SELECT organization_id,person_id,100 FROM public.circle_user_links WHERE organization_id='61000000-0000-0000-0000-000000000010';
 INSERT INTO public.circle_shop_transactions(organization_id,person_id,kind,amount,notice_key,source_key,description) SELECT organization_id,person_id,'earn',100,'fixture','fixture','Fixture credit' FROM public.circle_shop_wallets;""")
 coffee=sql("SELECT id FROM public.circle_shop_items WHERE title='Coffee';").stdout.strip()
 org='61000000-0000-0000-0000-000000000010'
 actors=['61000000-0000-0000-0000-000000000002','61000000-0000-0000-0000-000000000004']
 keys=['61000000-0000-0000-0000-000000000911','61000000-0000-0000-0000-000000000912']
 def reserve(pair):
  actor,key=pair
  return sql(f"BEGIN; SELECT set_config('request.jwt.claim.sub','{actor}',true); SET LOCAL ROLE authenticated; SELECT public.request_circle_shop_item('{org}','{coffee}',100,'{key}'); COMMIT;",check=False)
 with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool: results=list(pool.map(reserve,zip(actors,keys)))
 assert sum(r.returncode==0 for r in results)==1, [r.stderr for r in results]
 assert sql(f"SELECT stock FROM public.circle_shop_items WHERE id='{coffee}';").stdout.strip()=='0'
 assert sql("SELECT sum(balance) FROM public.circle_shop_wallets;").stdout.strip()=='100'
 assert sql("SELECT count(*) FROM public.circle_shop_redemptions;").stdout.strip()=='1'
 winner=actors[next(i for i,r in enumerate(results) if r.returncode==0)]
 request=sql("SELECT id FROM public.circle_shop_redemptions;").stdout.strip()
 admin='61000000-0000-0000-0000-000000000001'
 def cancel(_):
  return sql(f"BEGIN; SELECT set_config('request.jwt.claim.sub','{admin}',true); SET LOCAL ROLE authenticated; SELECT public.update_circle_shop_redemption('{org}','{request}','cancelled',false,'Race test reset'); COMMIT;",check=False)
 with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool: cancellations=list(pool.map(cancel,range(2)))
 assert all(r.returncode==0 for r in cancellations),[r.stderr for r in cancellations]
 assert sql("SELECT sum(balance) FROM public.circle_shop_wallets;").stdout.strip()=='200'
 assert sql(f"SELECT stock FROM public.circle_shop_items WHERE id='{coffee}';").stdout.strip()=='1'

 new_key='61000000-0000-0000-0000-000000000913'
 with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool: retries=list(pool.map(reserve,[(winner,new_key),(winner,new_key)]))
 assert all(r.returncode==0 for r in retries),[r.stderr for r in retries]
 assert sql("SELECT count(*) FROM public.circle_shop_redemptions WHERE status='requested';").stdout.strip()=='1'
 request=sql("SELECT id FROM public.circle_shop_redemptions WHERE status='requested';").stdout.strip()
 sql(f"BEGIN; SELECT set_config('request.jwt.claim.sub','{admin}',true); SET LOCAL ROLE authenticated; SELECT public.update_circle_shop_redemption('{org}','{request}','ready',false,''); COMMIT;")
 def handover(_):
  return sql(f"BEGIN; SELECT set_config('request.jwt.claim.sub','{admin}',true); SET LOCAL ROLE authenticated; SELECT public.update_circle_shop_redemption('{org}','{request}','redeemed',true,''); COMMIT;",check=False)
 with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool: handovers=list(pool.map(handover,range(2)))
 assert all(r.returncode==0 for r in handovers),[r.stderr for r in handovers]
 assert sql(f"SELECT count(*) FROM public.circle_shop_redemption_events WHERE redemption_id='{request}' AND status='redeemed';").stdout.strip()=='1'
 print('PASS: last-item race, concurrent duplicate request, concurrent refund, and concurrent handover retry; isolated database only.')
finally:
 if created:
  owner=sql(f"SELECT shobj_description(oid,'pg_database') FROM pg_database WHERE datname='{name}';",database='postgres').stdout.strip()
  if owner!=marker:
   raise RuntimeError('Refusing test cleanup: shared database ownership marker does not match')
  result=docker('dropdb','-U','supabase_admin',name)
  if result.returncode:
   raise RuntimeError('Isolated test database cleanup failed: '+result.stderr[-300:])
