-- Only on the dedicated synthetic Alpha/Beta test project, never in production.
begin;
-- These are synthetic metadata rows only; no media bytes are uploaded.
insert into storage.objects(bucket_id,name) values('epp-player-photos','20000000-0000-4000-8000-000000000001.jpg'),('epp-player-photos','20000000-0000-4000-8000-000000000002.jpg'),('epp-private-brand-assets','802193fc-83ff-4190-8c3f-8296380fa985/90000000-0000-4000-8000-000000000099/logo-512.png');
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',true);
do $$ begin
 if (select count(*) from storage.objects where bucket_id='epp-player-photos' and name in ('20000000-0000-4000-8000-000000000001.jpg','20000000-0000-4000-8000-000000000002.jpg'))<>1 or not exists(select 1 from storage.objects where name='20000000-0000-4000-8000-000000000001.jpg') then raise exception 'Alpha photo scope failed';end if;
 if exists(select 1 from storage.objects where bucket_id='epp-private-brand-assets' and name='802193fc-83ff-4190-8c3f-8296380fa985/90000000-0000-4000-8000-000000000099/logo-512.png') then raise exception 'Foreign logo visible';end if;
 begin insert into storage.objects(bucket_id,name) values('epp-private-brand-assets','802193fc-83ff-4190-8c3f-8296380fa985/90000000-0000-4000-8000-000000000099/icon-192.png');raise exception 'Foreign logo upload accepted'; exception when insufficient_privilege then null;end;
 begin insert into storage.objects(bucket_id,name) values('epp-player-photos','20000000-0000-4000-8000-000000000004.jpg');raise exception 'Foreign photo upload accepted'; exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000004',true);
do $$ begin
 if not exists(select 1 from storage.objects where bucket_id='epp-private-brand-assets' and name='802193fc-83ff-4190-8c3f-8296380fa985/90000000-0000-4000-8000-000000000099/logo-512.png') then raise exception 'Beta member cannot read logo';end if;
 if exists(select 1 from storage.objects where name='20000000-0000-4000-8000-000000000001.jpg') then raise exception 'Alpha photo leaked';end if;
 begin insert into storage.objects(bucket_id,name) values('epp-private-brand-assets','802193fc-83ff-4190-8c3f-8296380fa985/90000000-0000-4000-8000-000000000099/icon-192.png');raise exception 'Assistant can upload logo'; exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
do $$ begin
 insert into storage.objects(bucket_id,name) values('epp-private-brand-assets','802193fc-83ff-4190-8c3f-8296380fa985/90000000-0000-4000-8000-000000000099/icon-192.png'),('epp-private-brand-assets','802193fc-83ff-4190-8c3f-8296380fa985/90000000-0000-4000-8000-000000000099/icon-180.png');
 begin insert into storage.objects(bucket_id,name) values('epp-brand-assets','802193fc-83ff-4190-8c3f-8296380fa985/90000000-0000-4000-8000-000000000099/logo-512.png');raise exception 'New league logo public upload allowed';exception when insufficient_privilege then null;end;
end $$;
reset role;
set local role anon;
select set_config('request.jwt.claim.sub','',true);
do $$ begin
 if exists(select 1 from storage.objects where bucket_id in ('epp-private-brand-assets','epp-player-photos')) then raise exception 'Anonymous media leaked';end if;
end $$;
select 'Storage RLS: same league only, founder only logo uploads, public bypass blocked, anonymous denied' result;
rollback;
