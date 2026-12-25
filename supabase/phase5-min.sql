begin;
create table if not exists public.skyora_settings (
key text primary key,
value text,
updated_by uuid references public.profiles(id) on delete set null,
updated_at timestamptz not null default now()
);
insert into public.skyora_settings (key, value) values
('approval_limit_supplier_payment', '0'),
('approval_limit_expense', '0'),
('financial_year_start', '2026-01-01'),
('financial_year_end', '2026-12-31')
on conflict (key) do nothing;
create table if not exists public.skyora_user_permissions (
user_id uuid not null references public.profiles(id) on delete cascade,
permission text not null check (trim(permission) <> ''),
granted_by uuid references public.profiles(id) on delete set null,
created_at timestamptz not null default now(),
primary key (user_id, permission)
);
create or replace function public.has_permission(p_permission text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
select public.is_ceo() or exists (
select 1 from public.skyora_user_permissions up
where up.user_id = auth.uid() and up.permission = p_permission)
$$;
create or replace function public.skyora_setting_numeric(p_key text)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
select coalesce(
(select nullif(trim(value), '')::numeric
from public.skyora_settings where key = p_key), 0)
$$;
alter table public.skyora_chart_of_accounts
add column if not exists parent_code text,
add column if not exists is_heading boolean not null default false,
add column if not exists party_id bigint
references public.skyora_parties(id) on delete restrict,
add column if not exists employee_id uuid
references public.skyora_employees(id) on delete restrict,
add column if not exists service_type text;
do $$
declare c record;
begin
for c in
select conname from pg_constraint
where conrelid = 'public.skyora_chart_of_accounts'::regclass
and contype = 'c'
and pg_get_constraintdef(oid) ilike '%account_type%'
loop
execute format(
'alter table public.skyora_chart_of_accounts drop constraint %I',
c.conname);
end loop;
end $$;
alter table public.skyora_chart_of_accounts
add constraint skyora_coa_account_type_check
check (account_type in ('asset','liability','equity','revenue','income',
'cost','expense','heading'));
alter table public.skyora_bookings
add column if not exists supplier_invoice_no text,
add column if not exists supplier_due_date date,
add column if not exists cancellation_reason text,
add column if not exists approval_status text not null default 'approved',
add column if not exists deleted_at timestamptz;
alter table public.skyora_payments
add column if not exists document_no text,
add column if not exists approval_status text not null default 'approved',
add column if not exists deleted_at timestamptz;
alter table public.skyora_expenses
add column if not exists account_code text,
add column if not exists document_no text,
add column if not exists approval_status text not null default 'approved',
add column if not exists deleted_at timestamptz;
alter table public.skyora_parties
add column if not exists deleted_at timestamptz;
alter table public.skyora_financial_accounts
add column if not exists coa_code text;
alter table public.skyora_journal_entries
add column if not exists journal_no text;
do $$
declare c record;
begin
for c in
select conname from pg_constraint
where conrelid = 'public.skyora_journal_entries'::regclass
and contype = 'c'
and pg_get_constraintdef(oid) ilike '%source_type%'
loop
execute format(
'alter table public.skyora_journal_entries drop constraint %I',
c.conname);
end loop;
end $$;
alter table public.skyora_journal_entries
add constraint skyora_journal_source_type_check
check (source_type is null or source_type in
('booking','booking_sale','booking_cost','payment','expense',
'payroll','payroll_accrual','advance','opening','invoice',
'manual','other'));
do $$
declare t text;
begin
foreach t in array array['skyora_bookings','skyora_payments',
'skyora_expenses']
loop
execute format(
'alter table public.%I drop constraint if exists %I',
t, t || '_approval_status_check');
execute format(
'alter table public.%I add constraint %I check '
'(approval_status in (''approved'',''pending_approval'',''rejected''))',
t, t || '_approval_status_check');
end loop;
end $$;
alter table public.skyora_employees
add column if not exists father_name text,
add column if not exists dob date,
add column if not exists cnic text,
add column if not exists whatsapp text,
add column if not exists address text,
add column if not exists permanent_address text,
add column if not exists city text,
add column if not exists designation text,
add column if not exists department text,
add column if not exists employment_type text,
add column if not exists house_allowance numeric(14,2) not null default 0,
add column if not exists transport_allowance numeric(14,2) not null default 0,
add column if not exists other_allowance numeric(14,2) not null default 0,
add column if not exists bank_name text,
add column if not exists bank_account_masked text,
add column if not exists emergency_contact text,
add column if not exists documents_ref text,
add column if not exists reporting_manager text,
add column if not exists work_location text,
add column if not exists deleted_at timestamptz;
alter table public.skyora_employees
drop constraint if exists skyora_employees_employment_type_check;
alter table public.skyora_employees
add constraint skyora_employees_employment_type_check
check (employment_type is null or employment_type in
('permanent','contract','part_time'));
alter table public.skyora_payroll_runs
add column if not exists approved_by uuid
references public.profiles(id) on delete set null;
do $$
declare c record;
begin
for c in
select conname from pg_constraint
where conrelid = 'public.skyora_payroll_runs'::regclass
and contype = 'c'
and pg_get_constraintdef(oid) ilike '%status%'
loop
execute format(
'alter table public.skyora_payroll_runs drop constraint %I', c.conname);
end loop;
end $$;
alter table public.skyora_payroll_runs
add constraint skyora_payroll_runs_status_check
check (status in ('draft','approved','paid'));
alter table public.skyora_payroll_items
add column if not exists payslip_no text,
add column if not exists advance_recovery numeric(14,2) not null default 0;
alter table public.skyora_payroll_items
drop constraint if exists skyora_payroll_advance_recovery_check;
alter table public.skyora_payroll_items
add constraint skyora_payroll_advance_recovery_check
check (advance_recovery >= 0 and advance_recovery <= deductions);
create table if not exists public.skyora_audit_log (
id uuid primary key default gen_random_uuid(),
table_name text not null,
record_id text,
action text not null check (action in ('insert','update','delete')),
old_data jsonb,
new_data jsonb,
changed_by uuid,
created_at timestamptz not null default now()
);
create index if not exists skyora_audit_log_table_idx
on public.skyora_audit_log (table_name, created_at desc);
create index if not exists skyora_audit_log_record_idx
on public.skyora_audit_log (record_id);
create table if not exists public.skyora_period_locks (
period_month date primary key
check (period_month = date_trunc('month', period_month)::date),
locked_by uuid references public.profiles(id) on delete set null,
locked_at timestamptz not null default now(),
notes text
);
create table if not exists public.skyora_budgets (
id uuid primary key default gen_random_uuid(),
month date not null
check (month = date_trunc('month', month)::date),
account_code text not null
references public.skyora_chart_of_accounts(account_code)
on delete restrict,
amount numeric(14,2) not null default 0 check (amount >= 0),
created_by uuid default auth.uid(),
created_at timestamptz not null default now(),
updated_at timestamptz not null default now(),
unique (month, account_code)
);
create table if not exists public.skyora_attendance (
id uuid primary key default gen_random_uuid(),
employee_id uuid not null
references public.skyora_employees(id) on delete restrict,
date date not null default current_date,
status text not null default 'present'
check (status in ('present','absent','late','half_day','leave')),
notes text,
created_by uuid default auth.uid(),
created_at timestamptz not null default now(),
updated_at timestamptz not null default now(),
unique (employee_id, date)
);
create table if not exists public.skyora_leave_requests (
id uuid primary key default gen_random_uuid(),
employee_id uuid not null
references public.skyora_employees(id) on delete restrict,
leave_type text not null default 'casual'
check (leave_type in ('casual','sick','annual','other')),
from_date date not null,
to_date date not null,
status text not null default 'pending'
check (status in ('pending','approved','rejected','cancelled')),
approved_by uuid references public.profiles(id) on delete set null,
notes text,
created_by uuid default auth.uid(),
created_at timestamptz not null default now(),
updated_at timestamptz not null default now(),
check (to_date >= from_date)
);
create table if not exists public.skyora_employee_advances (
id uuid primary key default gen_random_uuid(),
employee_id uuid not null
references public.skyora_employees(id) on delete restrict,
advance_date date not null default current_date,
amount numeric(14,2) not null check (amount > 0),
recovered_amount numeric(14,2) not null default 0
check (recovered_amount >= 0 and recovered_amount <= amount),
financial_account_id uuid
references public.skyora_financial_accounts(id) on delete restrict,
reference text,
notes text,
status text not null default 'active'
check (status in ('active','recovered','cancelled')),
created_by uuid default auth.uid(),
created_at timestamptz not null default now(),
updated_at timestamptz not null default now()
);
create table if not exists public.skyora_approvals (
id uuid primary key default gen_random_uuid(),
entity_type text not null,
entity_id text not null,
amount numeric(14,2),
requested_by uuid references public.profiles(id) on delete set null,
status text not null default 'pending'
check (status in ('pending','approved','rejected')),
approved_by uuid references public.profiles(id) on delete set null,
reason text,
created_at timestamptz not null default now(),
decided_at timestamptz
);
create index if not exists skyora_approvals_status_idx
on public.skyora_approvals (status, created_at desc);
create index if not exists skyora_approvals_entity_idx
on public.skyora_approvals (entity_type, entity_id);
create sequence if not exists public.skyora_customer_seq;
create sequence if not exists public.skyora_supplier_seq;
create sequence if not exists public.skyora_employee_seq;
create sequence if not exists public.skyora_receipt_seq;
create sequence if not exists public.skyora_payment_doc_seq;
create sequence if not exists public.skyora_expense_doc_seq;
create sequence if not exists public.skyora_journal_seq;
create sequence if not exists public.skyora_payslip_seq;
create sequence if not exists public.skyora_bank_coa_seq;
do $$
declare
r record;
v_max bigint;
v_last bigint;
v_called boolean;
begin
for r in
select * from (values
('skyora_customer_seq',
'select max(substring(party_code from ''^CUS-([0-9]+)$'')::bigint) '
|| 'from public.skyora_parties'),
('skyora_supplier_seq',
'select max(substring(party_code from ''^SUP-([0-9]+)$'')::bigint) '
|| 'from public.skyora_parties'),
('skyora_employee_seq',
'select max(substring(employee_code from ''^EMP-([0-9]+)$'')::bigint) '
|| 'from public.skyora_employees'),
('skyora_receipt_seq',
'select max(substring(document_no from ''^RCPT-[0-9]{4}-([0-9]+)$'')::bigint) '
|| 'from public.skyora_payments'),
('skyora_payment_doc_seq',
'select max(substring(document_no from ''^PAY-[0-9]{4}-([0-9]+)$'')::bigint) '
|| 'from public.skyora_payments'),
('skyora_expense_doc_seq',
'select greatest('
|| 'coalesce((select max(substring(document_no from '
|| '''^EXP-[0-9]{4}-([0-9]+)$'')::bigint) '
|| 'from public.skyora_expenses), 0), '
|| 'coalesce((select max(substring(document_no from '
|| '''^EXP-[0-9]{4}-([0-9]+)$'')::bigint) '
|| 'from public.skyora_payments), 0))'),
('skyora_journal_seq',
'select max(substring(journal_no from ''^JRN-[0-9]{4}-([0-9]+)$'')::bigint) '
|| 'from public.skyora_journal_entries'),
('skyora_payslip_seq',
'select max(substring(payslip_no from ''^PSL-[0-9]{4}-([0-9]+)$'')::bigint) '
|| 'from public.skyora_payroll_items'),
('skyora_bank_coa_seq',
'select max(coa_code::bigint) - 1020 '
|| 'from public.skyora_financial_accounts '
|| 'where coa_code ~ ''^102[0-9]+$''')
) as t(seq_name, max_sql)
loop
execute r.max_sql into v_max;
execute format('select last_value, is_called from public.%I',
r.seq_name)
into v_last, v_called;
if coalesce(v_max, 0) >
(case when v_called then v_last else v_last - 1 end) then
perform setval('public.' || r.seq_name, v_max, true);
end if;
end loop;
end $$;
do $$
declare r record;
begin
for r in
select id, is_customer, is_supplier from public.skyora_parties
where party_code is null or trim(party_code) = ''
or party_code like 'PTY-%'
order by id
loop
update public.skyora_parties
set party_code = case
when r.is_supplier and not r.is_customer
then 'SUP-' || lpad(nextval('public.skyora_supplier_seq')::text, 4, '0')
else 'CUS-' || lpad(nextval('public.skyora_customer_seq')::text, 4, '0')
end
where id = r.id;
end loop;
end $$;
do $$
declare r record;
begin
for r in
select id from public.skyora_employees
where employee_code is null or trim(employee_code) = ''
or employee_code !~ '^EMP-[0-9]+$'
order by created_at, id
loop
update public.skyora_employees
set employee_code =
'EMP-' || lpad(nextval('public.skyora_employee_seq')::text, 4, '0')
where id = r.id;
end loop;
end $$;
create or replace function public.skyora_parties_sync()
returns trigger
language plpgsql
set search_path = public
as $$
begin
new.display_name := coalesce(nullif(trim(new.display_name), ''), new.name);
new.name := coalesce(nullif(trim(new.name), ''), new.display_name);
new.country_code := coalesce(nullif(trim(new.country_code), ''), new.country, 'PK');
new.country := coalesce(nullif(trim(new.country), ''), new.country_code);
if coalesce(new.is_customer, false) = false
and coalesce(new.is_supplier, false) = false then
new.is_customer := coalesce(new.type, '') ilike '%customer%'
or coalesce(new.type, '') ilike '%client%';
new.is_supplier := coalesce(new.type, '') ilike '%supplier%'
or coalesce(new.type, '') ilike '%vendor%';
if not new.is_customer and not new.is_supplier then
new.is_customer := true;
end if;
end if;
new.type := case
when new.is_customer and new.is_supplier then 'both'
when new.is_supplier then 'supplier'
else 'customer' end;
if new.party_code is null or trim(new.party_code) = ''
or new.party_code like 'PTY-%' then
new.party_code := case
when new.is_supplier and not new.is_customer
then 'SUP-' || lpad(nextval('public.skyora_supplier_seq')::text, 4, '0')
else 'CUS-' || lpad(nextval('public.skyora_customer_seq')::text, 4, '0')
end;
end if;
return new;
end;
$$;
drop trigger if exists skyora_parties_sync on public.skyora_parties;
create trigger skyora_parties_sync
before insert or update on public.skyora_parties
for each row execute function public.skyora_parties_sync();
create or replace function public.skyora_employee_code_fill()
returns trigger
language plpgsql
set search_path = public
as $$
begin
if new.employee_code is null or trim(new.employee_code) = '' then
new.employee_code :=
'EMP-' || lpad(nextval('public.skyora_employee_seq')::text, 4, '0');
end if;
return new;
end;
$$;
drop trigger if exists skyora_employee_code_fill on public.skyora_employees;
create trigger skyora_employee_code_fill
before insert on public.skyora_employees
for each row execute function public.skyora_employee_code_fill();
create or replace function public.skyora_payment_document_no()
returns trigger
language plpgsql
set search_path = public
as $$
begin
if new.document_no is null or trim(new.document_no) = '' then
new.document_no := case new.payment_type
when 'supplier_payment' then
'PAY-' || to_char(coalesce(new.payment_date, current_date), 'YYYY')
|| '-' || lpad(nextval('public.skyora_payment_doc_seq')::text, 4, '0')
when 'expense' then
'EXP-' || to_char(coalesce(new.payment_date, current_date), 'YYYY')
|| '-' || lpad(nextval('public.skyora_expense_doc_seq')::text, 4, '0')
else
'RCPT-' || to_char(coalesce(new.payment_date, current_date), 'YYYY')
|| '-' || lpad(nextval('public.skyora_receipt_seq')::text, 4, '0')
end;
end if;
return new;
end;
$$;
drop trigger if exists skyora_payment_document_no on public.skyora_payments;
create trigger skyora_payment_document_no
before insert on public.skyora_payments
for each row execute function public.skyora_payment_document_no();
create or replace function public.skyora_expense_document_no()
returns trigger
language plpgsql
set search_path = public
as $$
begin
if new.document_no is null or trim(new.document_no) = '' then
new.document_no :=
'EXP-' || to_char(coalesce(new.expense_date, current_date), 'YYYY')
|| '-' || lpad(nextval('public.skyora_expense_doc_seq')::text, 4, '0');
end if;
return new;
end;
$$;
drop trigger if exists skyora_expense_document_no on public.skyora_expenses;
create trigger skyora_expense_document_no
before insert on public.skyora_expenses
for each row execute function public.skyora_expense_document_no();
create or replace function public.skyora_payslip_no_fill()
returns trigger
language plpgsql
set search_path = public
as $$
begin
if new.payslip_no is null or trim(new.payslip_no) = '' then
new.payslip_no :=
'PSL-' || to_char(current_date, 'YYYY')
|| '-' || lpad(nextval('public.skyora_payslip_seq')::text, 4, '0');
end if;
return new;
end;
$$;
drop trigger if exists skyora_payslip_no_fill on public.skyora_payroll_items;
create trigger skyora_payslip_no_fill
before insert on public.skyora_payroll_items
for each row execute function public.skyora_payslip_no_fill();
do $$
declare r record;
begin
for r in
select id, payment_type, payment_date from public.skyora_payments
where document_no is null or trim(document_no) = ''
order by payment_date, created_at, id
loop
update public.skyora_payments set document_no = case r.payment_type
when 'supplier_payment' then
'PAY-' || to_char(r.payment_date, 'YYYY') || '-'
|| lpad(nextval('public.skyora_payment_doc_seq')::text, 4, '0')
when 'expense' then
'EXP-' || to_char(r.payment_date, 'YYYY') || '-'
|| lpad(nextval('public.skyora_expense_doc_seq')::text, 4, '0')
else
'RCPT-' || to_char(r.payment_date, 'YYYY') || '-'
|| lpad(nextval('public.skyora_receipt_seq')::text, 4, '0')
end
where id = r.id;
end loop;
for r in
select id, expense_date from public.skyora_expenses
where document_no is null or trim(document_no) = ''
order by expense_date, created_at, id
loop
update public.skyora_expenses
set document_no = 'EXP-' || to_char(r.expense_date, 'YYYY') || '-'
|| lpad(nextval('public.skyora_expense_doc_seq')::text, 4, '0')
where id = r.id;
end loop;
for r in
select id, entry_date from public.skyora_journal_entries
where journal_no is null or trim(journal_no) = ''
order by entry_date, created_at, id
loop
update public.skyora_journal_entries
set journal_no = 'JRN-' || to_char(r.entry_date, 'YYYY') || '-'
|| lpad(nextval('public.skyora_journal_seq')::text, 4, '0')
where id = r.id;
end loop;
for r in
select id from public.skyora_payroll_items
where payslip_no is null or trim(payslip_no) = ''
order by created_at, id
loop
update public.skyora_payroll_items
set payslip_no = 'PSL-' || to_char(current_date, 'YYYY') || '-'
|| lpad(nextval('public.skyora_payslip_seq')::text, 4, '0')
where id = r.id;
end loop;
end $$;
create unique index if not exists skyora_payments_document_no_uidx
on public.skyora_payments (document_no) where document_no is not null;
create unique index if not exists skyora_expenses_document_no_uidx
on public.skyora_expenses (document_no) where document_no is not null;
create unique index if not exists skyora_journal_no_uidx
on public.skyora_journal_entries (journal_no) where journal_no is not null;
create unique index if not exists skyora_payslip_no_uidx
on public.skyora_payroll_items (payslip_no) where payslip_no is not null;
create index if not exists skyora_bookings_pnr_idx
on public.skyora_bookings (pnr_or_reference)
where pnr_or_reference is not null and status <> 'cancelled';
do $$
begin
if not exists (
select 1 from public.skyora_employees
where cnic is not null and trim(cnic) <> ''
group by trim(cnic) having count(*) > 1
) then
create unique index if not exists skyora_employees_cnic_uidx
on public.skyora_employees (trim(cnic))
where cnic is not null and trim(cnic) <> '';
end if;
if not exists (
select 1 from public.skyora_bookings
where supplier_id is not null
and supplier_invoice_no is not null
and trim(supplier_invoice_no) <> ''
and status <> 'cancelled'
group by supplier_id, trim(supplier_invoice_no)
having count(*) > 1
) then
create unique index if not exists skyora_bookings_supplier_invoice_uidx
on public.skyora_bookings (supplier_id, trim(supplier_invoice_no))
where supplier_id is not null
and supplier_invoice_no is not null
and trim(supplier_invoice_no) <> ''
and status <> 'cancelled';
end if;
end $$;
insert into public.skyora_chart_of_accounts
(account_code, account_name, account_type, normal_balance,
parent_code, is_heading, service_type) values
('1000','ASSETS','heading','debit',null,true,null),
('1010','Cash in Hand','asset','debit','1000',false,null),
('1020','Bank Accounts','heading','debit','1000',true,null),
('1100','Accounts Receivable','heading','debit','1000',true,null),
('1200','Advances / Prepaid','asset','debit','1000',false,null),
('1210','Employee Advances','heading','debit','1200',true,null),
('2000','LIABILITIES','heading','credit',null,true,null),
('2100','Accounts Payable','heading','credit','2000',true,null),
('2200','Customer Advances Received','liability','credit','2000',false,null),
('2300','Salaries Payable','heading','credit','2000',true,null),
('3000','EQUITY','heading','credit',null,true,null),
('3100','Owner Capital','equity','credit','3000',false,null),
('3200','Retained Earnings','equity','credit','3000',false,null),
('4000','INCOME / SALES','heading','credit',null,true,null),
('4010','Sales — Ticket Local','revenue','credit','4000',false,'ticket_local'),
('4020','Sales — Ticket International','revenue','credit','4000',false,'ticket_international'),
('4030','Sales — Umrah Packages','revenue','credit','4000',false,'umrah'),
('4040','Sales — Tour Local','revenue','credit','4000',false,'tour_local'),
('4050','Sales — Tour International','revenue','credit','4000',false,'tour_international'),
('4060','Sales — Visa Assistance','revenue','credit','4000',false,'visa'),
('4070','Sales — Corporate Travel','revenue','credit','4000',false,'corporate'),
('4900','Other Income','revenue','credit','4000',false,null),
('5000','COST OF SALES','heading','debit',null,true,null),
('5010','Cost — Ticket Local','cost','debit','5000',false,'ticket_local'),
('5020','Cost — Ticket International','cost','debit','5000',false,'ticket_international'),
('5030','Cost — Umrah Packages','cost','debit','5000',false,'umrah'),
('5040','Cost — Tour Local','cost','debit','5000',false,'tour_local'),
('5050','Cost — Tour International','cost','debit','5000',false,'tour_international'),
('5060','Cost — Visa Assistance','cost','debit','5000',false,'visa'),
('5070','Cost — Corporate Travel','cost','debit','5000',false,'corporate'),
('6000','EXPENSES','heading','debit',null,true,null),
('6010','Salaries & Wages','expense','debit','6000',false,null),
('6020','Office Rent','expense','debit','6000',false,null),
('6030','Utilities','expense','debit','6000',false,null),
('6040','Marketing & Advertising','expense','debit','6000',false,null),
('6050','Transport & Fuel','expense','debit','6000',false,null),
('6060','Communication','expense','debit','6000',false,null),
('6070','Bank Charges','expense','debit','6000',false,null),
('6900','Miscellaneous Expenses','expense','debit','6000',false,null)
on conflict (account_code) do update
set account_name = excluded.account_name,
account_type = excluded.account_type,
normal_balance = excluded.normal_balance,
parent_code = excluded.parent_code,
is_heading = excluded.is_heading,
service_type = excluded.service_type,
is_active = true;
update public.skyora_chart_of_accounts
set is_active = false
where account_code in ('4100','5100','5200');
create unique index if not exists skyora_coa_party_parent_uidx
on public.skyora_chart_of_accounts (party_id, parent_code)
where party_id is not null;
create unique index if not exists skyora_coa_employee_parent_uidx
on public.skyora_chart_of_accounts (employee_id, parent_code)
where employee_id is not null;
create index if not exists skyora_coa_parent_idx
on public.skyora_chart_of_accounts (parent_code);
create or replace function public.skyora_ensure_party_coa(
p_party_id bigint, p_kind text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
v_parent text := case when p_kind = 'supplier' then '2100' else '1100' end;
v_code text;
v_name text;
v_party_code text;
begin
if p_party_id is null then return v_parent; end if;
select display_name, party_code into v_name, v_party_code
from public.skyora_parties where id = p_party_id;
if not found then return v_parent; end if;
select account_code into v_code
from public.skyora_chart_of_accounts
where party_id = p_party_id and parent_code = v_parent
limit 1;
if v_code is not null then
update public.skyora_chart_of_accounts
set account_name = coalesce(v_name, account_name), is_active = true
where account_code = v_code
and account_name is distinct from coalesce(v_name, account_name);
return v_code;
end if;
v_code := v_parent || '-' || upper(regexp_replace(
coalesce(nullif(trim(v_party_code), ''), 'PTY-' || p_party_id::text),
'[^A-Za-z0-9]+', '-', 'g'));
insert into public.skyora_chart_of_accounts
(account_code, account_name, account_type, normal_balance,
parent_code, is_heading, party_id)
values (
v_code, coalesce(v_name, v_code),
case when p_kind = 'supplier' then 'liability' else 'asset' end,
case when p_kind = 'supplier' then 'credit' else 'debit' end,
v_parent, false, p_party_id)
on conflict (account_code) do update
set account_name = excluded.account_name,
party_id = excluded.party_id,
parent_code = excluded.parent_code,
is_active = true;
return v_code;
end;
$$;
create or replace function public.skyora_ensure_employee_coa(
p_employee_id uuid, p_parent text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
v_code text;
v_name text;
v_emp_code text;
begin
if p_employee_id is null then return p_parent; end if;
select full_name, employee_code into v_name, v_emp_code
from public.skyora_employees where id = p_employee_id;
if not found then return p_parent; end if;
select account_code into v_code
from public.skyora_chart_of_accounts
where employee_id = p_employee_id and parent_code = p_parent
limit 1;
if v_code is not null then
update public.skyora_chart_of_accounts
set account_name = coalesce(v_name, account_name), is_active = true
where account_code = v_code
and account_name is distinct from coalesce(v_name, account_name);
return v_code;
end if;
v_code := p_parent || '-' || upper(regexp_replace(
coalesce(nullif(trim(v_emp_code), ''), 'EMP-' || left(p_employee_id::text, 8)),
'[^A-Za-z0-9]+', '-', 'g'));
insert into public.skyora_chart_of_accounts
(account_code, account_name, account_type, normal_balance,
parent_code, is_heading, employee_id)
values (
v_code, coalesce(v_name, v_code),
case when p_parent = '2300' then 'liability' else 'asset' end,
case when p_parent = '2300' then 'credit' else 'debit' end,
p_parent, false, p_employee_id)
on conflict (account_code) do update
set account_name = excluded.account_name,
employee_id = excluded.employee_id,
parent_code = excluded.parent_code,
is_active = true;
return v_code;
end;
$$;
create or replace function public.skyora_party_coa_trigger()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
if new.is_customer then
perform public.skyora_ensure_party_coa(new.id, 'customer');
end if;
if new.is_supplier then
perform public.skyora_ensure_party_coa(new.id, 'supplier');
end if;
return new;
end;
$$;
drop trigger if exists skyora_party_coa on public.skyora_parties;
create trigger skyora_party_coa
after insert or update of is_customer, is_supplier, display_name, party_code
on public.skyora_parties
for each row execute function public.skyora_party_coa_trigger();
create or replace function public.skyora_employee_coa_trigger()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
perform public.skyora_ensure_employee_coa(new.id, '1210');
perform public.skyora_ensure_employee_coa(new.id, '2300');
return new;
end;
$$;
drop trigger if exists skyora_employee_coa on public.skyora_employees;
create trigger skyora_employee_coa
after insert or update of full_name, employee_code
on public.skyora_employees
for each row execute function public.skyora_employee_coa_trigger();
do $$
declare r record;
begin
for r in select id, is_customer, is_supplier from public.skyora_parties loop
if r.is_customer then
perform public.skyora_ensure_party_coa(r.id, 'customer');
end if;
if r.is_supplier then
perform public.skyora_ensure_party_coa(r.id, 'supplier');
end if;
end loop;
for r in select id from public.skyora_employees loop
perform public.skyora_ensure_employee_coa(r.id, '1210');
perform public.skyora_ensure_employee_coa(r.id, '2300');
end loop;
end $$;
create or replace function public.skyora_financial_coa_trigger()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
if new.coa_code is null or trim(new.coa_code) = '' then
update public.skyora_financial_accounts
set coa_code = case when new.account_kind = 'bank'
then (1020 + nextval('public.skyora_bank_coa_seq'))::text
else '1010' end
where id = new.id;
select coa_code into new.coa_code
from public.skyora_financial_accounts where id = new.id;
end if;
if new.coa_code not in ('1010', '1020') then
insert into public.skyora_chart_of_accounts
(account_code, account_name, account_type, normal_balance,
parent_code, is_heading)
values (new.coa_code, new.account_name, 'asset', 'debit',
case when new.account_kind = 'bank' then '1020' else '1000' end,
false)
on conflict (account_code) do update
set account_name = excluded.account_name,
parent_code = excluded.parent_code,
is_heading = false, is_active = true;
end if;
return new;
end;
$$;
drop trigger if exists skyora_financial_coa
on public.skyora_financial_accounts;
create trigger skyora_financial_coa
after insert or update of account_kind, account_name, coa_code
on public.skyora_financial_accounts
for each row execute function public.skyora_financial_coa_trigger();
do $$
declare r record;
begin
for r in
select id, account_kind, account_name, coa_code
from public.skyora_financial_accounts
order by created_at, id
loop
if r.coa_code is null or trim(r.coa_code) = '' then
r.coa_code := case when r.account_kind = 'bank'
then (1020 + nextval('public.skyora_bank_coa_seq'))::text
else '1010' end;
update public.skyora_financial_accounts
set coa_code = r.coa_code where id = r.id;
end if;
if r.coa_code not in ('1010', '1020') then
insert into public.skyora_chart_of_accounts
(account_code, account_name, account_type, normal_balance,
parent_code, is_heading)
values (r.coa_code, r.account_name, 'asset', 'debit',
case when r.account_kind = 'bank' then '1020' else '1000' end,
false)
on conflict (account_code) do update
set account_name = excluded.account_name,
parent_code = excluded.parent_code,
is_heading = false, is_active = true;
end if;
end loop;
end $$;
create or replace function public.skyora_sales_code(p_service_type text)
returns text language sql immutable set search_path = public as $$
select case p_service_type
when 'ticket_local' then '4010'
when 'ticket_international' then '4020'
when 'umrah' then '4030'
when 'tour_local' then '4040'
when 'tour_international' then '4050'
when 'visa' then '4060'
else '4070' end
$$;
create or replace function public.skyora_cost_code(p_service_type text)
returns text language sql immutable set search_path = public as $$
select case p_service_type
when 'ticket_local' then '5010'
when 'ticket_international' then '5020'
when 'umrah' then '5030'
when 'tour_local' then '5040'
when 'tour_international' then '5050'
when 'visa' then '5060'
else '5070' end
$$;
create or replace function public.skyora_expense_code(
p_account_code text, p_category text)
returns text
language plpgsql stable security definer set search_path = public
as $$
declare v_cat text := lower(coalesce(p_category, ''));
begin
if p_account_code is not null and exists (
select 1 from public.skyora_chart_of_accounts c
where c.account_code = p_account_code
and c.is_active and not c.is_heading) then
return p_account_code;
end if;
return case
when v_cat like '%rent%' then '6020'
when v_cat like '%util%' or v_cat like '%electric%'
or v_cat like '%water%' or v_cat like '%gas%' then '6030'
when v_cat like '%market%' or v_cat like '%advertis%'
or v_cat like '%promotion%' then '6040'
when v_cat like '%transport%' or v_cat like '%fuel%'
or v_cat like '%travel%' then '6050'
when v_cat like '%communic%' or v_cat like '%phone%'
or v_cat like '%internet%' or v_cat like '%mobile%' then '6060'
when v_cat like '%bank%charge%' or v_cat like '%bank%fee%' then '6070'
when v_cat like '%salar%' or v_cat like '%wage%' then '6010'
else '6900' end;
end;
$$;
create or replace function public.skyora_cash_bank(
p_financial_account_id uuid, p_method text,
out o_code text, out o_name text
)
language plpgsql stable security definer set search_path = public
as $$
#variable_conflict use_column
declare v_kind text; v_name text; v_coa text;
begin
if p_financial_account_id is not null then
select fa.account_kind, fa.account_name, fa.coa_code
into v_kind, v_name, v_coa
from public.skyora_financial_accounts fa
where fa.id = p_financial_account_id;
end if;
if v_coa is not null and trim(v_coa) <> '' then
o_code := v_coa;
o_name := coalesce(v_name, v_coa);
elsif v_kind = 'bank'
or (v_kind is null and p_method in ('bank','card','online')) then
o_code := '1020'; o_name := coalesce(v_name, 'Bank Accounts');
else
o_code := '1010'; o_name := coalesce(v_name, 'Cash in Hand');
end if;
end;
$$;
create or replace function public.skyora_audit_trigger()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
v_old jsonb := case when tg_op in ('UPDATE','DELETE')
then to_jsonb(old) end;
v_new jsonb := case when tg_op in ('INSERT','UPDATE')
then to_jsonb(new) end;
begin
if tg_op = 'UPDATE'
and (v_old - 'updated_at') = (v_new - 'updated_at') then
return new;
end if;
insert into public.skyora_audit_log
(table_name, record_id, action, old_data, new_data, changed_by)
values (
tg_table_name,
coalesce(v_new->>'id', v_old->>'id',
v_new->>'account_code', v_old->>'account_code',
v_new->>'key', v_old->>'key',
v_new->>'period_month', v_old->>'period_month'),
lower(tg_op), v_old, v_new, auth.uid());
return coalesce(new, old);
end;
$$;
do $$
declare t text;
begin
foreach t in array array[
'skyora_bookings','skyora_payments','skyora_expenses','skyora_parties',
'skyora_employees','skyora_payroll_runs','skyora_payroll_items',
'skyora_invoices','skyora_financial_accounts','skyora_journal_entries',
'skyora_chart_of_accounts','skyora_user_permissions','skyora_settings',
'skyora_period_locks','skyora_budgets','skyora_attendance',
'skyora_leave_requests','skyora_employee_advances','skyora_approvals']
loop
execute format('drop trigger if exists skyora_audit on public.%I', t);
execute format(
'create trigger skyora_audit after insert or update or delete '
'on public.%I for each row '
'execute function public.skyora_audit_trigger()', t);
end loop;
end $$;
create or replace function public.skyora_period_lock_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
v_dates date[] := '{}';
v_d date;
begin
if auth.uid() is null or public.is_ceo() then
return coalesce(new, old);
end if;
if tg_op in ('INSERT','UPDATE') then
v_dates := v_dates || (case tg_table_name
when 'skyora_bookings' then (to_jsonb(new)->>'created_at')::date
when 'skyora_payments' then (to_jsonb(new)->>'payment_date')::date
when 'skyora_expenses' then (to_jsonb(new)->>'expense_date')::date
when 'skyora_journal_entries' then (to_jsonb(new)->>'entry_date')::date
end);
end if;
if tg_op in ('UPDATE','DELETE') then
v_dates := v_dates || (case tg_table_name
when 'skyora_bookings' then (to_jsonb(old)->>'created_at')::date
when 'skyora_payments' then (to_jsonb(old)->>'payment_date')::date
when 'skyora_expenses' then (to_jsonb(old)->>'expense_date')::date
when 'skyora_journal_entries' then (to_jsonb(old)->>'entry_date')::date
end);
end if;
foreach v_d in array v_dates loop
if v_d is not null and exists (
select 1 from public.skyora_period_locks pl
where pl.period_month = date_trunc('month', v_d)::date) then
raise exception
'Period % locked hai. Entry sirf CEO unlock karke badal sakta hai.',
to_char(v_d, 'YYYY-MM');
end if;
end loop;
return coalesce(new, old);
end;
$$;
do $$
declare t text;
begin
foreach t in array array['skyora_bookings','skyora_payments',
'skyora_expenses','skyora_journal_entries']
loop
execute format(
'drop trigger if exists skyora_period_lock on public.%I', t);
execute format(
'create trigger skyora_period_lock '
'before insert or update or delete on public.%I '
'for each row execute function public.skyora_period_lock_guard()', t);
end loop;
end $$;
create or replace function public.skyora_approval_limit_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
v_limit numeric := 0;
v_entity text;
begin
if auth.uid() is null or public.is_ceo() then
return new;
end if;
if tg_table_name = 'skyora_payments' then
if new.payment_type <> 'supplier_payment' then return new; end if;
v_limit := public.skyora_setting_numeric(
'approval_limit_supplier_payment');
v_entity := 'payment';
else
v_limit := public.skyora_setting_numeric('approval_limit_expense');
v_entity := 'expense';
end if;
if v_limit <= 0 then return new; end if;
if tg_op = 'UPDATE'
and old.approval_status = 'pending_approval'
and new.approval_status = 'approved'
and new.amount > v_limit then
raise exception 'Is amount par CEO approval lazmi hai';
end if;
if new.amount > v_limit then
if not (tg_op = 'UPDATE'
and old.approval_status = 'pending_approval') then
insert into public.skyora_approvals
(entity_type, entity_id, amount, requested_by, status, reason)
values (v_entity, new.id::text, new.amount, auth.uid(), 'pending',
'Over approval limit ' || v_limit::text);
end if;
new.approval_status := 'pending_approval';
elsif tg_op = 'UPDATE' and old.approval_status = 'pending_approval' then
new.approval_status := 'approved';
end if;
return new;
end;
$$;
drop trigger if exists skyora_approval_limit on public.skyora_payments;
create trigger skyora_approval_limit
before insert or update on public.skyora_payments
for each row execute function public.skyora_approval_limit_guard();
drop trigger if exists skyora_approval_limit on public.skyora_expenses;
create trigger skyora_approval_limit
before insert or update on public.skyora_expenses
for each row execute function public.skyora_approval_limit_guard();
create or replace function public.skyora_approvals_before()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
if tg_op = 'INSERT' then
if auth.uid() is not null and not public.is_ceo() then
new.requested_by := auth.uid();
new.status := 'pending';
new.approved_by := null;
new.decided_at := null;
end if;
elsif new.status in ('approved','rejected')
and old.status is distinct from new.status then
new.approved_by := coalesce(auth.uid(), new.approved_by);
new.decided_at := now();
end if;
return new;
end;
$$;
drop trigger if exists skyora_approvals_before on public.skyora_approvals;
create trigger skyora_approvals_before
before insert or update on public.skyora_approvals
for each row execute function public.skyora_approvals_before();
create or replace function public.skyora_approvals_after()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare v_status text;
begin
if new.status not in ('approved','rejected')
or old.status is not distinct from new.status
or new.entity_id !~ '^[0-9a-fA-F-]{36}$' then
return new;
end if;
v_status := case when new.status = 'approved'
then 'approved' else 'rejected' end;
if new.entity_type = 'payment' then
update public.skyora_payments set approval_status = v_status
where id = new.entity_id::uuid;
elsif new.entity_type = 'expense' then
update public.skyora_expenses set approval_status = v_status
where id = new.entity_id::uuid;
elsif new.entity_type = 'booking' then
update public.skyora_bookings set approval_status = v_status
where id = new.entity_id::uuid;
end if;
return new;
end;
$$;
drop trigger if exists skyora_approvals_after on public.skyora_approvals;
create trigger skyora_approvals_after
after update of status on public.skyora_approvals
for each row execute function public.skyora_approvals_after();
do $$
declare t text;
begin
foreach t in array array['skyora_budgets','skyora_attendance',
'skyora_leave_requests',
'skyora_employee_advances']
loop
execute format(
'drop trigger if exists skyora_set_updated_at on public.%I', t);
execute format(
'create trigger skyora_set_updated_at before update on public.%I '
'for each row execute function public.skyora_set_updated_at()', t);
end loop;
end $$;
create or replace function public.skyora_coa_name(p_code text)
returns text
language sql stable security definer set search_path = public
as $$
select coalesce(
(select account_name from public.skyora_chart_of_accounts
where account_code = p_code), p_code)
$$;
create or replace function public.skyora_post_journal(
p_source_key text,
p_source_type text,
p_source_id uuid,
p_entry_date date,
p_reference text,
p_description text,
p_lines jsonb
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
v_entry_id uuid;
v_debit numeric;
v_credit numeric;
v_line jsonb;
v_date date := coalesce(p_entry_date, current_date);
begin
select coalesce(sum((l->>'debit')::numeric), 0),
coalesce(sum((l->>'credit')::numeric), 0)
into v_debit, v_credit
from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) l;
if v_debit <= 0 or v_debit <> v_credit then
delete from public.skyora_journal_entries
where source_key = p_source_key;
return null;
end if;
insert into public.skyora_journal_entries
(entry_date, reference, description, source_type, source_id,
source_key, journal_no, created_by)
values
(v_date, p_reference, p_description, p_source_type, p_source_id,
p_source_key,
'JRN-' || to_char(v_date, 'YYYY') || '-'
|| lpad(nextval('public.skyora_journal_seq')::text, 4, '0'),
coalesce(auth.uid(),
(select id from public.profiles where role = 'ceo' limit 1)))
on conflict (source_key) where source_key is not null
do update set entry_date = excluded.entry_date,
reference = excluded.reference,
description = excluded.description,
source_type = excluded.source_type,
source_id = excluded.source_id,
journal_no = coalesce(
public.skyora_journal_entries.journal_no,
excluded.journal_no),
updated_at = now()
returning id into v_entry_id;
delete from public.skyora_journal_lines where entry_id = v_entry_id;
for v_line in select * from jsonb_array_elements(p_lines) loop
if coalesce((v_line->>'debit')::numeric, 0) = 0
and coalesce((v_line->>'credit')::numeric, 0) = 0 then
continue;
end if;
insert into public.skyora_journal_lines
(entry_id, account_code, account_name, debit, credit,
party_id, booking_id)
values (
v_entry_id,
v_line->>'account_code',
coalesce(v_line->>'account_name',
public.skyora_coa_name(v_line->>'account_code')),
coalesce((v_line->>'debit')::numeric, 0),
coalesce((v_line->>'credit')::numeric, 0),
nullif(v_line->>'party_id', '')::bigint,
nullif(v_line->>'booking_id', '')::uuid
);
end loop;
return v_entry_id;
end;
$$;
create or replace function public.skyora_sync_booking_journal(
p_booking_id uuid)
returns void language plpgsql security definer set search_path = public
as $$
declare
b record;
v_cus text;
v_sup text;
v_sales text;
v_cost text;
begin
select * into b from public.skyora_bookings where id = p_booking_id;
if not found then return; end if;
if b.status in ('draft','cancelled')
or b.deleted_at is not null
or b.approval_status in ('pending_approval','rejected')
or coalesce(b.selling_price, 0) <= 0 then
delete from public.skyora_journal_entries
where source_key in ('booking:' || b.id || ':sale',
'booking:' || b.id || ':cost');
return;
end if;
v_cus := public.skyora_ensure_party_coa(b.customer_id, 'customer');
v_sales := public.skyora_sales_code(b.service_type);
perform public.skyora_post_journal(
'booking:' || b.id || ':sale', 'booking_sale', b.id,
b.created_at::date, b.booking_ref,
'Booking sale — ' || b.service_type
|| coalesce(' — ' || b.passenger_name, ''),
jsonb_build_array(
jsonb_build_object('account_code', v_cus,
'account_name', public.skyora_coa_name(v_cus),
'debit', b.selling_price, 'credit', 0,
'party_id', b.customer_id, 'booking_id', b.id),
jsonb_build_object('account_code', v_sales,
'account_name', public.skyora_coa_name(v_sales),
'debit', 0, 'credit', b.selling_price,
'party_id', null, 'booking_id', b.id)));
if b.supplier_cost is not null and b.supplier_cost > 0 then
v_sup := public.skyora_ensure_party_coa(b.supplier_id, 'supplier');
v_cost := public.skyora_cost_code(b.service_type);
perform public.skyora_post_journal(
'booking:' || b.id || ':cost', 'booking_cost', b.id,
b.created_at::date, b.booking_ref,
'Supplier cost — ' || b.service_type
|| coalesce(' — Inv ' || b.supplier_invoice_no, ''),
jsonb_build_array(
jsonb_build_object('account_code', v_cost,
'account_name', public.skyora_coa_name(v_cost),
'debit', b.supplier_cost, 'credit', 0,
'party_id', null, 'booking_id', b.id),
jsonb_build_object('account_code', v_sup,
'account_name', public.skyora_coa_name(v_sup),
'debit', 0, 'credit', b.supplier_cost,
'party_id', b.supplier_id, 'booking_id', b.id)));
else
delete from public.skyora_journal_entries
where source_key = 'booking:' || b.id || ':cost';
end if;
end;
$$;
create or replace function public.skyora_booking_journal_trigger()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
if tg_op = 'DELETE' then
delete from public.skyora_journal_entries
where source_key in ('booking:' || old.id || ':sale',
'booking:' || old.id || ':cost');
return old;
end if;
perform public.skyora_sync_booking_journal(new.id);
return new;
end;
$$;
drop trigger if exists skyora_bookings_journal on public.skyora_bookings;
create trigger skyora_bookings_journal
after insert or update of selling_price, supplier_cost, status,
customer_id, supplier_id, service_type, passenger_name,
supplier_invoice_no, approval_status, deleted_at
or delete on public.skyora_bookings
for each row execute function public.skyora_booking_journal_trigger();
create or replace function public.skyora_sync_payment_journal(
p_payment_id uuid)
returns void language plpgsql security definer set search_path = public
as $$
declare
p record;
v_code text;
v_name text;
v_party bigint;
v_party_code text;
v_lines jsonb;
begin
select * into p from public.skyora_payments where id = p_payment_id;
if not found then return; end if;
if p.deleted_at is not null
or p.approval_status in ('pending_approval','rejected') then
delete from public.skyora_journal_entries
where source_key = 'payment:' || p.id;
return;
end if;
select o_code, o_name into v_code, v_name
from public.skyora_cash_bank(p.financial_account_id, p.method);
v_party := p.party_id;
if v_party is null and p.booking_id is not null then
select case when p.payment_type = 'supplier_payment'
then bk.supplier_id else bk.customer_id end
into v_party
from public.skyora_bookings bk where bk.id = p.booking_id;
end if;
if p.payment_type = 'customer_receipt' then
v_party_code := public.skyora_ensure_party_coa(v_party, 'customer');
v_lines := jsonb_build_array(
jsonb_build_object('account_code', v_code, 'account_name', v_name,
'debit', p.amount, 'credit', 0,
'party_id', v_party, 'booking_id', p.booking_id),
jsonb_build_object('account_code', v_party_code,
'account_name', public.skyora_coa_name(v_party_code),
'debit', 0, 'credit', p.amount,
'party_id', v_party, 'booking_id', p.booking_id));
elsif p.payment_type = 'supplier_payment' then
v_party_code := public.skyora_ensure_party_coa(v_party, 'supplier');
v_lines := jsonb_build_array(
jsonb_build_object('account_code', v_party_code,
'account_name', public.skyora_coa_name(v_party_code),
'debit', p.amount, 'credit', 0,
'party_id', v_party, 'booking_id', p.booking_id),
jsonb_build_object('account_code', v_code, 'account_name', v_name,
'debit', 0, 'credit', p.amount,
'party_id', v_party, 'booking_id', p.booking_id));
elsif p.payment_type = 'other_income' then
v_lines := jsonb_build_array(
jsonb_build_object('account_code', v_code, 'account_name', v_name,
'debit', p.amount, 'credit', 0,
'party_id', v_party, 'booking_id', p.booking_id),
jsonb_build_object('account_code', '4900',
'account_name', public.skyora_coa_name('4900'),
'debit', 0, 'credit', p.amount,
'party_id', null, 'booking_id', p.booking_id));
else
v_lines := jsonb_build_array(
jsonb_build_object('account_code', '6900',
'account_name', public.skyora_coa_name('6900'),
'debit', p.amount, 'credit', 0,
'party_id', v_party, 'booking_id', p.booking_id),
jsonb_build_object('account_code', v_code, 'account_name', v_name,
'debit', 0, 'credit', p.amount,
'party_id', v_party, 'booking_id', p.booking_id));
end if;
perform public.skyora_post_journal(
'payment:' || p.id, 'payment', p.id, p.payment_date,
coalesce(p.document_no, p.reference, p.payment_type),
'Payment — ' || replace(p.payment_type, '_', ' ')
|| coalesce(' — ' || nullif(trim(p.notes), ''), ''),
v_lines);
end;
$$;
create or replace function public.skyora_payment_journal_trigger()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
if tg_op = 'DELETE' then
delete from public.skyora_journal_entries
where source_key = 'payment:' || old.id;
return old;
end if;
perform public.skyora_sync_payment_journal(new.id);
return new;
end;
$$;
drop trigger if exists skyora_payments_journal on public.skyora_payments;
create trigger skyora_payments_journal
after insert or update or delete on public.skyora_payments
for each row execute function public.skyora_payment_journal_trigger();
create or replace function public.skyora_sync_expense_journal(
p_expense_id uuid)
returns void language plpgsql security definer set search_path = public
as $$
declare
e record;
v_code text;
v_name text;
v_head text;
begin
select * into e from public.skyora_expenses where id = p_expense_id;
if not found then return; end if;
if e.deleted_at is not null
or e.approval_status in ('pending_approval','rejected') then
delete from public.skyora_journal_entries
where source_key = 'expense:' || e.id;
return;
end if;
select o_code, o_name into v_code, v_name
from public.skyora_cash_bank(e.financial_account_id, e.method);
v_head := public.skyora_expense_code(e.account_code, e.category);
perform public.skyora_post_journal(
'expense:' || e.id, 'expense', e.id, e.expense_date,
coalesce(e.document_no, e.reference, e.category),
'Expense — ' || e.category,
jsonb_build_array(
jsonb_build_object('account_code', v_head,
'account_name', public.skyora_coa_name(v_head),
'debit', e.amount, 'credit', 0,
'party_id', e.party_id, 'booking_id', null),
jsonb_build_object('account_code', v_code, 'account_name', v_name,
'debit', 0, 'credit', e.amount,
'party_id', e.party_id, 'booking_id', null)));
end;
$$;
create or replace function public.skyora_expense_journal_trigger()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
if tg_op = 'DELETE' then
delete from public.skyora_journal_entries
where source_key = 'expense:' || old.id;
return old;
end if;
perform public.skyora_sync_expense_journal(new.id);
return new;
end;
$$;
drop trigger if exists skyora_expenses_journal on public.skyora_expenses;
create trigger skyora_expenses_journal
after insert or update or delete on public.skyora_expenses
for each row execute function public.skyora_expense_journal_trigger();
create or replace function public.skyora_sync_payroll_journal(
p_item_id uuid)
returns void language plpgsql security definer set search_path = public
as $$
declare
i record;
v_run_status text;
v_run_month date;
v_code text;
v_name text;
v_emp text;
v_emp_2300 text;
v_emp_1210 text;
v_gross numeric;
begin
select * into i from public.skyora_payroll_items where id = p_item_id;
if not found then return; end if;
select pr.status, pr.payroll_month into v_run_status, v_run_month
from public.skyora_payroll_runs pr where pr.id = i.run_id;
select full_name into v_emp
from public.skyora_employees where id = i.employee_id;
v_gross := coalesce(i.net_pay, 0) + coalesce(i.advance_recovery, 0);
if v_gross <= 0 then
delete from public.skyora_journal_entries
where source_key in ('payroll:' || i.id,
'payroll-accrual:' || i.id);
return;
end if;
v_emp_2300 := public.skyora_ensure_employee_coa(i.employee_id, '2300');
v_emp_1210 := public.skyora_ensure_employee_coa(i.employee_id, '1210');
select o_code, o_name into v_code, v_name
from public.skyora_cash_bank(
i.financial_account_id, coalesce(i.method, 'cash'));
if v_run_status in ('approved','paid') then
perform public.skyora_post_journal(
'payroll-accrual:' || i.id, 'payroll_accrual', i.id,
coalesce(v_run_month, i.paid_date, current_date),
coalesce(i.payslip_no, 'Payroll'),
'Salary accrued — ' || coalesce(v_emp, 'employee'),
jsonb_build_array(
jsonb_build_object('account_code', '6010',
'account_name', public.skyora_coa_name('6010'),
'debit', v_gross, 'credit', 0,
'party_id', null, 'booking_id', null),
jsonb_build_object('account_code', v_emp_2300,
'account_name', public.skyora_coa_name(v_emp_2300),
'debit', 0, 'credit', coalesce(i.net_pay, 0),
'party_id', null, 'booking_id', null),
jsonb_build_object('account_code', v_emp_1210,
'account_name', public.skyora_coa_name(v_emp_1210),
'debit', 0, 'credit', coalesce(i.advance_recovery, 0),
'party_id', null, 'booking_id', null)));
if i.paid_date is not null and coalesce(i.net_pay, 0) > 0 then
perform public.skyora_post_journal(
'payroll:' || i.id, 'payroll', i.id, i.paid_date,
coalesce(i.payslip_no, 'Payroll'),
'Salary paid — ' || coalesce(v_emp, 'employee'),
jsonb_build_array(
jsonb_build_object('account_code', v_emp_2300,
'account_name', public.skyora_coa_name(v_emp_2300),
'debit', i.net_pay, 'credit', 0,
'party_id', null, 'booking_id', null),
jsonb_build_object('account_code', v_code,
'account_name', v_name,
'debit', 0, 'credit', i.net_pay,
'party_id', null, 'booking_id', null)));
else
delete from public.skyora_journal_entries
where source_key = 'payroll:' || i.id;
end if;
else
delete from public.skyora_journal_entries
where source_key = 'payroll-accrual:' || i.id;
if i.paid_date is not null then
perform public.skyora_post_journal(
'payroll:' || i.id, 'payroll', i.id, i.paid_date,
coalesce(i.payslip_no, 'Payroll'),
'Salary paid — ' || coalesce(v_emp, 'employee'),
jsonb_build_array(
jsonb_build_object('account_code', '6010',
'account_name', public.skyora_coa_name('6010'),
'debit', v_gross, 'credit', 0,
'party_id', null, 'booking_id', null),
jsonb_build_object('account_code', v_code,
'account_name', v_name,
'debit', 0, 'credit', coalesce(i.net_pay, 0),
'party_id', null, 'booking_id', null),
jsonb_build_object('account_code', v_emp_1210,
'account_name', public.skyora_coa_name(v_emp_1210),
'debit', 0, 'credit', coalesce(i.advance_recovery, 0),
'party_id', null, 'booking_id', null)));
else
delete from public.skyora_journal_entries
where source_key = 'payroll:' || i.id;
end if;
end if;
end;
$$;
create or replace function public.skyora_payroll_journal_trigger()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
if tg_op = 'DELETE' then
delete from public.skyora_journal_entries
where source_key in ('payroll:' || old.id,
'payroll-accrual:' || old.id);
return old;
end if;
perform public.skyora_sync_payroll_journal(new.id);
return new;
end;
$$;
drop trigger if exists skyora_payroll_journal on public.skyora_payroll_items;
create trigger skyora_payroll_journal
after insert or update or delete on public.skyora_payroll_items
for each row execute function public.skyora_payroll_journal_trigger();
create or replace function public.skyora_payroll_run_before()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
if new.status = 'approved' and old.status is distinct from 'approved' then
new.approved_by := coalesce(auth.uid(), new.approved_by);
end if;
return new;
end;
$$;
drop trigger if exists skyora_payroll_run_before
on public.skyora_payroll_runs;
create trigger skyora_payroll_run_before
before update of status on public.skyora_payroll_runs
for each row execute function public.skyora_payroll_run_before();
create or replace function public.skyora_payroll_run_after()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare r record;
begin
if old.status is distinct from new.status then
for r in
select id from public.skyora_payroll_items where run_id = new.id
loop
perform public.skyora_sync_payroll_journal(r.id);
end loop;
end if;
return new;
end;
$$;
drop trigger if exists skyora_payroll_run_after
on public.skyora_payroll_runs;
create trigger skyora_payroll_run_after
after update of status on public.skyora_payroll_runs
for each row execute function public.skyora_payroll_run_after();
create or replace function public.skyora_sync_advance_journal(
p_advance_id uuid)
returns void language plpgsql security definer set search_path = public
as $$
declare
a record;
v_code text;
v_name text;
v_emp text;
v_emp_1210 text;
begin
select * into a from public.skyora_employee_advances
where id = p_advance_id;
if not found then return; end if;
if a.status = 'cancelled' or coalesce(a.amount, 0) <= 0 then
delete from public.skyora_journal_entries
where source_key = 'advance:' || a.id;
return;
end if;
select full_name into v_emp
from public.skyora_employees where id = a.employee_id;
v_emp_1210 := public.skyora_ensure_employee_coa(a.employee_id, '1210');
select o_code, o_name into v_code, v_name
from public.skyora_cash_bank(a.financial_account_id, 'cash');
perform public.skyora_post_journal(
'advance:' || a.id, 'advance', a.id, a.advance_date,
coalesce(a.reference, 'Advance'),
'Employee advance — ' || coalesce(v_emp, 'employee'),
jsonb_build_array(
jsonb_build_object('account_code', v_emp_1210,
'account_name', public.skyora_coa_name(v_emp_1210),
'debit', a.amount, 'credit', 0,
'party_id', null, 'booking_id', null),
jsonb_build_object('account_code', v_code, 'account_name', v_name,
'debit', 0, 'credit', a.amount,
'party_id', null, 'booking_id', null)));
end;
$$;
create or replace function public.skyora_advance_journal_trigger()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
if tg_op = 'DELETE' then
delete from public.skyora_journal_entries
where source_key = 'advance:' || old.id;
return old;
end if;
perform public.skyora_sync_advance_journal(new.id);
return new;
end;
$$;
drop trigger if exists skyora_advance_journal
on public.skyora_employee_advances;
create trigger skyora_advance_journal
after insert or update or delete on public.skyora_employee_advances
for each row execute function public.skyora_advance_journal_trigger();
create or replace function public.skyora_sync_opening_journal_for(
p_account_id uuid)
returns void language plpgsql security definer set search_path = public
as $$
declare a record; v_code text;
begin
select * into a from public.skyora_financial_accounts
where id = p_account_id;
if not found then return; end if;
v_code := coalesce(nullif(trim(a.coa_code), ''),
case when a.account_kind = 'bank' then '1020' else '1010' end);
if coalesce(a.opening_balance, 0) > 0 and a.is_active then
perform public.skyora_post_journal(
'opening:' || a.id, 'opening', a.id, a.created_at::date,
a.account_code, 'Opening balance — ' || a.account_name,
jsonb_build_array(
jsonb_build_object('account_code', v_code,
'account_name', a.account_name,
'debit', a.opening_balance, 'credit', 0,
'party_id', null, 'booking_id', null),
jsonb_build_object('account_code', '3100',
'account_name', public.skyora_coa_name('3100'),
'debit', 0, 'credit', a.opening_balance,
'party_id', null, 'booking_id', null)));
else
delete from public.skyora_journal_entries
where source_key = 'opening:' || a.id;
end if;
end;
$$;
create or replace function public.skyora_sync_opening_journal()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
if tg_op = 'DELETE' then
delete from public.skyora_journal_entries
where source_key = 'opening:' || old.id;
return old;
end if;
perform public.skyora_sync_opening_journal_for(new.id);
return new;
end;
$$;
drop trigger if exists skyora_opening_journal
on public.skyora_financial_accounts;
create trigger skyora_opening_journal
after insert or update of opening_balance, is_active, account_kind,
account_name, coa_code
or delete on public.skyora_financial_accounts
for each row execute function public.skyora_sync_opening_journal();
do $$
declare r record;
begin
if exists (select 1 from public.skyora_settings
where key = 'coa_v2_migrated') then
return;
end if;
update public.skyora_journal_lines l
set account_code = case l.account_code
when '1000' then '1010'
when '1010' then '1020'
when '1100' then coalesce(
(select c.account_code from public.skyora_chart_of_accounts c
where c.party_id = l.party_id and c.parent_code = '1100'), '1100')
when '2000' then coalesce(
(select c.account_code from public.skyora_chart_of_accounts c
where c.party_id = l.party_id and c.parent_code = '2100'), '2100')
when '2100' then '2300'
when '3000' then '3100'
when '3100' then '3200'
when '4000' then coalesce(
(select public.skyora_sales_code(bk.service_type)
from public.skyora_bookings bk where bk.id = l.booking_id), '4070')
when '4100' then '4900'
when '5000' then coalesce(
(select public.skyora_cost_code(bk.service_type)
from public.skyora_bookings bk where bk.id = l.booking_id), '5070')
when '5100' then '6010'
when '5200' then '6900'
else l.account_code end
where l.account_code in ('1000','1010','1100','2000','2100','3000',
'3100','4000','4100','5000','5100','5200');
update public.skyora_journal_lines l
set account_name = public.skyora_coa_name(l.account_code)
where exists (select 1 from public.skyora_chart_of_accounts c
where c.account_code = l.account_code);
for r in select id from public.skyora_bookings loop
perform public.skyora_sync_booking_journal(r.id);
end loop;
for r in select id from public.skyora_payments loop
perform public.skyora_sync_payment_journal(r.id);
end loop;
for r in select id from public.skyora_expenses loop
perform public.skyora_sync_expense_journal(r.id);
end loop;
for r in select id from public.skyora_payroll_items loop
perform public.skyora_sync_payroll_journal(r.id);
end loop;
for r in select id from public.skyora_employee_advances loop
perform public.skyora_sync_advance_journal(r.id);
end loop;
for r in select id from public.skyora_financial_accounts loop
perform public.skyora_sync_opening_journal_for(r.id);
end loop;
insert into public.skyora_settings (key, value) values
('coa_v2_migrated', now()::text),
('journal_v2_resynced', now()::text)
on conflict (key) do nothing;
end $$;
create or replace function public.create_booking(
p_service_type     text,
p_customer_id      bigint    default null,
p_supplier_id      bigint    default null,
p_title            text    default null,
p_passenger_name   text    default null,
p_route_or_package text    default null,
p_pnr_or_reference text    default null,
p_travel_date      date    default null,
p_return_date      date    default null,
p_status           text    default 'pending',
p_selling_price    numeric default 0,
p_supplier_cost    numeric default null,
p_currency         text    default 'PKR',
p_notes            text    default null,
p_booking_ref      text    default null
)
returns table (
id uuid, booking_ref text, status text,
selling_price numeric, created_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
v_role text := public.current_role();
v_cost numeric;
v_ref  text;
v_id uuid; v_out_ref text; v_out_status text;
v_out_price numeric; v_out_created timestamptz;
v_attempt int;
begin
if v_role not in ('ceo','accounts','sales') then
raise exception 'Your role (%) cannot create bookings',
coalesce(v_role, 'none');
end if;
if coalesce(p_selling_price, 0) <= 0 then
raise exception 'Selling price 0 se zyada hona chahiye';
end if;
if p_customer_id is null or not exists (
select 1 from public.skyora_parties pt
where pt.id = p_customer_id and pt.is_customer and pt.is_active
and pt.deleted_at is null) then
raise exception 'Customer select karein (active customer hona chahiye)';
end if;
if v_role = 'sales' then
p_supplier_id := null;
p_booking_ref := null;
if coalesce(p_status, 'pending') not in ('draft','pending','confirmed') then
p_status := 'pending';
end if;
elsif p_supplier_id is not null and not exists (
select 1 from public.skyora_parties pt
where pt.id = p_supplier_id and pt.is_supplier and pt.is_active
and pt.deleted_at is null) then
raise exception 'Supplier active supplier hona chahiye';
end if;
if p_return_date is not null and p_travel_date is not null
and p_return_date < p_travel_date then
raise exception 'Return date travel date se pehle nahi ho sakti';
end if;
v_cost := case when v_role = 'sales' then null else p_supplier_cost end;
if v_cost is not null and v_cost < 0 then
raise exception 'Supplier cost cannot be negative';
end if;
for v_attempt in 1..5 loop
v_ref := coalesce(
nullif(trim(p_booking_ref), ''),
'SKY-' || to_char(current_date, 'YYYYMMDD') || '-' ||
upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6)));
begin
insert into public.skyora_bookings as b (
booking_ref, service_type, customer_id, supplier_id, title,
passenger_name, route_or_package, pnr_or_reference,
travel_date, return_date, status, selling_price, supplier_cost,
currency, notes, created_by)
values (
v_ref, p_service_type, p_customer_id, p_supplier_id, p_title,
p_passenger_name, p_route_or_package, p_pnr_or_reference,
p_travel_date, p_return_date, coalesce(p_status, 'pending'),
coalesce(p_selling_price, 0), v_cost,
coalesce(nullif(trim(p_currency), ''), 'PKR'), p_notes, auth.uid())
returning b.id, b.booking_ref, b.status, b.selling_price, b.created_at
into v_id, v_out_ref, v_out_status, v_out_price, v_out_created;
return query select v_id, v_out_ref, v_out_status,
v_out_price, v_out_created;
return;
exception when unique_violation then
if nullif(trim(p_booking_ref), '') is not null or v_attempt = 5 then
raise;
end if;
end;
end loop;
end;
$$;
create or replace function public.get_or_create_invoice(p_booking_id uuid)
returns table (invoice_no text, invoice_date date, subtotal numeric, status text)
language plpgsql security definer set search_path = public
as $$
#variable_conflict use_column
declare
v_role text := public.current_role();
b record; inv record;
begin
if v_role not in ('ceo', 'accounts', 'sales') then
raise exception 'Invoice ki access nahi hai';
end if;
select bk.* into b from public.skyora_bookings bk
where bk.id = p_booking_id and bk.deleted_at is null;
if not found then raise exception 'Booking nahi mili'; end if;
if v_role = 'sales' and b.created_by <> auth.uid() then
raise exception 'Ye booking aapki nahi hai';
end if;
select iv.* into inv from public.skyora_invoices iv
where iv.booking_id = p_booking_id and iv.status <> 'cancelled'
order by iv.created_at limit 1;
if found then
if inv.subtotal <> b.selling_price then
update public.skyora_invoices iv
set subtotal = b.selling_price, updated_at = now()
where iv.id = inv.id;
inv.subtotal := b.selling_price;
end if;
return query select inv.invoice_no, inv.invoice_date,
inv.subtotal, inv.status;
return;
end if;
insert into public.skyora_invoices as iv
(invoice_no, booking_id, customer_id, invoice_date, subtotal,
status, created_by)
values
(public.next_invoice_no(), b.id, b.customer_id, current_date,
b.selling_price, 'issued', auth.uid())
returning iv.invoice_no, iv.invoice_date, iv.subtotal, iv.status
into inv.invoice_no, inv.invoice_date, inv.subtotal, inv.status;
return query select inv.invoice_no, inv.invoice_date,
inv.subtotal, inv.status;
end;
$$;
create or replace function public.skyora_dashboard_kpis()
returns table (
cash_balance numeric, bank_balance numeric,
receivables numeric, payables numeric,
month_sales numeric, month_margin numeric,
pending_bookings bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
v_role text := public.current_role();
v_cash numeric; v_bank numeric;
v_receivables numeric; v_payables numeric;
v_month_sales numeric; v_month_margin numeric;
v_pending bigint;
begin
if v_role not in ('ceo','accounts','sales') then
return;
end if;
if v_role = 'sales' then
select coalesce(sum(b.selling_price), 0)
into v_month_sales
from public.skyora_bookings b
where b.created_by = auth.uid()
and b.status <> 'cancelled' and b.currency = 'PKR'
and b.deleted_at is null
and b.created_at >= date_trunc('month', current_date);
select count(*) into v_pending
from public.skyora_bookings b
where b.created_by = auth.uid() and b.status = 'pending'
and b.deleted_at is null;
return query select null::numeric, null::numeric,
null::numeric, null::numeric,
v_month_sales, null::numeric, v_pending;
return;
end if;
select
coalesce(sum(a.opening_balance) filter (where a.account_kind = 'cash'), 0)
+ coalesce((select sum(p.amount) from public.skyora_payments p
join public.skyora_financial_accounts fa
on fa.id = p.financial_account_id
where fa.account_kind = 'cash' and fa.currency = 'PKR'
and p.deleted_at is null
and p.approval_status = 'approved'
and p.payment_type in ('customer_receipt','other_income')), 0)
- coalesce((select sum(p.amount) from public.skyora_payments p
join public.skyora_financial_accounts fa
on fa.id = p.financial_account_id
where fa.account_kind = 'cash' and fa.currency = 'PKR'
and p.deleted_at is null
and p.approval_status = 'approved'
and p.payment_type in ('supplier_payment','expense')), 0)
- coalesce((select sum(e.amount) from public.skyora_expenses e
join public.skyora_financial_accounts fa
on fa.id = e.financial_account_id
where fa.account_kind = 'cash' and fa.currency = 'PKR'
and fa.is_active and e.deleted_at is null
and e.approval_status = 'approved'), 0)
- coalesce((select sum(pi.net_pay) from public.skyora_payroll_items pi
join public.skyora_financial_accounts fa
on fa.id = pi.financial_account_id
where fa.account_kind = 'cash' and fa.currency = 'PKR'
and fa.is_active and pi.paid_date is not null), 0),
coalesce(sum(a.opening_balance) filter (where a.account_kind = 'bank'), 0)
+ coalesce((select sum(p.amount) from public.skyora_payments p
join public.skyora_financial_accounts fa
on fa.id = p.financial_account_id
where fa.account_kind = 'bank' and fa.currency = 'PKR'
and p.deleted_at is null
and p.approval_status = 'approved'
and p.payment_type in ('customer_receipt','other_income')), 0)
- coalesce((select sum(p.amount) from public.skyora_payments p
join public.skyora_financial_accounts fa
on fa.id = p.financial_account_id
where fa.account_kind = 'bank' and fa.currency = 'PKR'
and p.deleted_at is null
and p.approval_status = 'approved'
and p.payment_type in ('supplier_payment','expense')), 0)
- coalesce((select sum(e.amount) from public.skyora_expenses e
join public.skyora_financial_accounts fa
on fa.id = e.financial_account_id
where fa.account_kind = 'bank' and fa.currency = 'PKR'
and fa.is_active and e.deleted_at is null
and e.approval_status = 'approved'), 0)
- coalesce((select sum(pi.net_pay) from public.skyora_payroll_items pi
join public.skyora_financial_accounts fa
on fa.id = pi.financial_account_id
where fa.account_kind = 'bank' and fa.currency = 'PKR'
and fa.is_active and pi.paid_date is not null), 0)
into v_cash, v_bank
from public.skyora_financial_accounts a
where a.currency = 'PKR';
select coalesce(sum(greatest(b.selling_price
- coalesce(r.received, 0), 0)), 0)
into v_receivables
from public.skyora_bookings b
left join (
select p.booking_id, sum(p.amount) as received
from public.skyora_payments p
where p.payment_type = 'customer_receipt' and p.booking_id is not null
and p.deleted_at is null and p.approval_status = 'approved'
group by p.booking_id
) r on r.booking_id = b.id
where b.status <> 'cancelled' and b.currency = 'PKR'
and b.deleted_at is null;
select coalesce(sum(greatest(coalesce(b.supplier_cost, 0)
- coalesce(s.paid, 0), 0)), 0)
into v_payables
from public.skyora_bookings b
left join (
select p.booking_id, sum(p.amount) as paid
from public.skyora_payments p
where p.payment_type = 'supplier_payment' and p.booking_id is not null
and p.deleted_at is null and p.approval_status = 'approved'
group by p.booking_id
) s on s.booking_id = b.id
where b.status <> 'cancelled' and b.currency = 'PKR'
and b.deleted_at is null;
select coalesce(sum(b.selling_price), 0),
coalesce(sum(b.selling_price - coalesce(b.supplier_cost, 0)), 0)
into v_month_sales, v_month_margin
from public.skyora_bookings b
where b.status <> 'cancelled' and b.currency = 'PKR'
and b.deleted_at is null
and b.created_at >= date_trunc('month', current_date);
select count(*) into v_pending
from public.skyora_bookings b
where b.status = 'pending' and b.deleted_at is null;
return query select
v_cash, v_bank, v_receivables, v_payables,
v_month_sales,
case when public.has_permission('margin_report')
then v_month_margin else null end,
v_pending;
end;
$$;
create or replace function public.skyora_monthly_service_report(
p_month date default date_trunc('month', current_date)::date
)
returns table (
service_type text, bookings_count bigint, sales_total numeric,
cost_total numeric, margin_total numeric, receipts_total numeric
)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
v_role text := public.current_role();
v_month date := date_trunc('month',
coalesce(p_month, current_date))::date;
begin
if v_role not in ('ceo','accounts','sales') then
return;
end if;
return query
with services(st) as (
values ('ticket_local'), ('ticket_international'), ('umrah'),
('tour_local'), ('tour_international'), ('visa'), ('corporate')
),
agg as (
select
b.service_type as st,
count(*) as cnt,
coalesce(sum(b.selling_price), 0) as sales,
coalesce(sum(coalesce(b.supplier_cost, 0)), 0) as cost,
coalesce(sum(b.selling_price - coalesce(b.supplier_cost, 0)), 0)
as margin,
coalesce(sum(coalesce(r.received, 0)), 0) as receipts
from public.skyora_bookings b
left join (
select p.booking_id, sum(p.amount) as received
from public.skyora_payments p
where p.payment_type = 'customer_receipt' and p.booking_id is not null
and p.deleted_at is null and p.approval_status = 'approved'
group by p.booking_id
) r on r.booking_id = b.id
where b.status <> 'cancelled'
and b.currency = 'PKR'
and b.deleted_at is null
and b.created_at >= v_month
and b.created_at <  v_month + interval '1 month'
and (v_role <> 'sales' or b.created_by = auth.uid())
group by b.service_type
)
select
s.st,
coalesce(a.cnt, 0),
coalesce(a.sales, 0),
case when public.has_permission('margin_report')
then coalesce(a.cost, 0) end,
case when public.has_permission('margin_report')
then coalesce(a.margin, 0) end,
case when v_role = 'sales' then null else coalesce(a.receipts, 0) end
from services s
left join agg a on a.st = s.st
order by s.st;
end;
$$;
create or replace function public.skyora_profit_loss(
p_month date default date_trunc('month', current_date)::date
) returns table (
account_code text, account_name text, account_type text, amount numeric
)
language plpgsql stable security definer set search_path = public
as $$
#variable_conflict use_column
declare v_month date := date_trunc('month', coalesce(p_month, current_date))::date;
begin
if not public.has_permission('profit_loss') then return; end if;
return query
select c.account_code, c.account_name, c.account_type,
case when c.account_type in ('revenue','income')
then coalesce(sum(l.credit), 0) - coalesce(sum(l.debit), 0)
else coalesce(sum(l.debit), 0) - coalesce(sum(l.credit), 0) end
from public.skyora_chart_of_accounts c
left join public.skyora_journal_lines l
on l.account_code = c.account_code
and exists (select 1 from public.skyora_journal_entries e
where e.id = l.entry_id
and e.entry_date >= v_month
and e.entry_date < v_month + interval '1 month')
where c.account_type in ('revenue','income','cost','expense')
and c.is_active and not c.is_heading
group by c.account_code, c.account_name, c.account_type
order by c.account_type desc, c.account_code;
end;
$$;
create or replace function public.skyora_balance_sheet()
returns table (section text, account_code text, account_name text, amount numeric)
language plpgsql stable security definer set search_path = public
as $$
#variable_conflict use_column
begin
if not public.has_permission('balance_sheet') then return; end if;
return query
select case c.account_type when 'asset' then 'Assets'
when 'liability' then 'Liabilities' else 'Equity' end,
c.account_code, c.account_name,
case when c.normal_balance = 'debit'
then coalesce(sum(l.debit), 0) - coalesce(sum(l.credit), 0)
else coalesce(sum(l.credit), 0) - coalesce(sum(l.debit), 0) end
from public.skyora_chart_of_accounts c
left join public.skyora_journal_lines l on l.account_code = c.account_code
where c.account_type in ('asset','liability','equity')
and c.is_active and not c.is_heading
group by c.account_type, c.account_code, c.account_name, c.normal_balance
union all
select 'Equity', '3999', 'Current Profit / (Loss)',
coalesce((select sum(case when c2.account_type in ('revenue','income')
then l2.credit - l2.debit
else l2.debit - l2.credit end
* case when c2.account_type in ('revenue','income')
then 1 else -1 end)
from public.skyora_journal_lines l2
join public.skyora_chart_of_accounts c2
on c2.account_code = l2.account_code
where c2.account_type in
('revenue','income','cost','expense')), 0)
order by 1, 2;
end;
$$;
create or replace function public.create_manual_journal(
p_entry_date date, p_reference text, p_description text, p_lines jsonb
) returns uuid
language plpgsql security definer set search_path = public
as $$
declare
v_role text := public.current_role();
v_debit numeric; v_credit numeric; v_count int; v_bad int;
v_lines jsonb;
begin
if v_role not in ('ceo', 'accounts') then
raise exception 'Sirf CEO/accounts manual journal entry kar sakte hain';
end if;
select count(*),
coalesce(sum((l->>'debit')::numeric), 0),
coalesce(sum((l->>'credit')::numeric), 0)
into v_count, v_debit, v_credit
from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) l;
if v_count < 2 then raise exception 'Kam az kam 2 lines lazmi hain'; end if;
if v_debit <= 0 or v_debit <> v_credit then
raise exception 'Debit aur credit barabar hona chahiye (debit %, credit %)',
v_debit, v_credit;
end if;
select count(*) into v_bad
from jsonb_array_elements(p_lines) l
left join public.skyora_chart_of_accounts c
on c.account_code = l->>'account_code'
where c.account_code is null
or not c.is_active
or c.is_heading
or coalesce((l->>'debit')::numeric, 0) < 0
or coalesce((l->>'credit')::numeric, 0) < 0
or (coalesce((l->>'debit')::numeric, 0) > 0
and coalesce((l->>'credit')::numeric, 0) > 0)
or (v_role = 'accounts'
and c.account_type in ('revenue','income','cost','equity'));
if v_bad > 0 then
raise exception 'Koi line ghalat hai (account ya amount check karein). Heading account par entry nahi hoti, aur accounts revenue/cost/capital accounts mein manual entry nahi kar sakta.';
end if;
select jsonb_agg(jsonb_build_object(
'account_code', l->>'account_code',
'account_name', (select c.account_name
from public.skyora_chart_of_accounts c
where c.account_code = l->>'account_code'),
'debit', coalesce((l->>'debit')::numeric, 0),
'credit', coalesce((l->>'credit')::numeric, 0),
'party_id', nullif(l->>'party_id', '')::bigint,
'booking_id', null))
into v_lines
from jsonb_array_elements(p_lines) l;
return public.skyora_post_journal(
'manual:' || gen_random_uuid(), 'manual', null,
coalesce(p_entry_date, current_date),
coalesce(nullif(trim(p_reference), ''), 'Manual'),
coalesce(nullif(trim(p_description), ''), 'Manual journal entry'),
v_lines);
end;
$$;
drop view if exists public.skyora_general_ledger;
create view public.skyora_general_ledger
with (security_invoker = false, security_barrier = true) as
select e.id as entry_id, e.entry_date, e.reference, e.description,
e.source_type, l.id as line_id, l.account_code, l.account_name,
l.debit, l.credit, l.party_id, l.booking_id,
p.display_name as party_name, e.journal_no
from public.skyora_journal_entries e
join public.skyora_journal_lines l on l.entry_id = e.id
left join public.skyora_parties p on p.id = l.party_id
where public.has_permission('general_ledger');
drop view if exists public.skyora_trial_balance;
create view public.skyora_trial_balance
with (security_invoker = false, security_barrier = true) as
select c.account_code, c.account_name, c.account_type, c.normal_balance,
coalesce(sum(l.debit), 0) as total_debit,
coalesce(sum(l.credit), 0) as total_credit,
coalesce(sum(l.debit), 0) - coalesce(sum(l.credit), 0) as balance,
c.parent_code, c.is_heading
from public.skyora_chart_of_accounts c
left join public.skyora_journal_lines l on l.account_code = c.account_code
where c.is_active and public.has_permission('trial_balance')
group by c.account_code, c.account_name, c.account_type, c.normal_balance,
c.parent_code, c.is_heading;
drop view if exists public.skyora_party_ledger;
create view public.skyora_party_ledger
with (security_invoker = false, security_barrier = true) as
select l.party_id, p.display_name as party_name,
p.is_customer, p.is_supplier,
e.entry_date, e.reference, e.description, e.source_type,
l.account_code, l.account_name, l.debit, l.credit, l.booking_id
from public.skyora_journal_lines l
join public.skyora_journal_entries e on e.id = l.entry_id
join public.skyora_parties p on p.id = l.party_id
where (public.is_ceo() or public.is_accounts()
or public.has_permission('party_ledger'))
and (l.account_code in ('1100','2100')
or l.account_code like '1100-%'
or l.account_code like '2100-%');
drop view if exists public.skyora_ceo_profit;
create view public.skyora_ceo_profit
with (security_invoker = false, security_barrier = true) as
select
date_trunc('month', current_date)::date as month_start,
count(*) filter (
where b.created_at >= date_trunc('month', current_date)
) as month_bookings,
count(*) filter (
where b.created_at >= date_trunc('month', current_date)
and b.supplier_cost is null
) as month_bookings_missing_cost,
coalesce(sum(b.selling_price) filter (
where b.created_at >= date_trunc('month', current_date)), 0)
as month_sales,
coalesce(sum(coalesce(b.supplier_cost, 0)) filter (
where b.created_at >= date_trunc('month', current_date)), 0)
as month_cost,
coalesce(sum(b.selling_price - coalesce(b.supplier_cost, 0)) filter (
where b.created_at >= date_trunc('month', current_date)), 0)
as month_margin,
coalesce((
select sum(greatest(b2.selling_price - coalesce(r.received, 0), 0))
from public.skyora_bookings b2
left join (
select p.booking_id, sum(p.amount) as received
from public.skyora_payments p
where p.payment_type = 'customer_receipt' and p.booking_id is not null
and p.deleted_at is null and p.approval_status = 'approved'
group by p.booking_id
) r on r.booking_id = b2.id
where b2.status <> 'cancelled' and b2.currency = 'PKR'
and b2.deleted_at is null
), 0) as receivables,
coalesce((
select sum(greatest(coalesce(b3.supplier_cost, 0)
- coalesce(s.paid, 0), 0))
from public.skyora_bookings b3
left join (
select p.booking_id, sum(p.amount) as paid
from public.skyora_payments p
where p.payment_type = 'supplier_payment' and p.booking_id is not null
and p.deleted_at is null and p.approval_status = 'approved'
group by p.booking_id
) s on s.booking_id = b3.id
where b3.status <> 'cancelled' and b3.currency = 'PKR'
and b3.deleted_at is null
), 0) as payables
from public.skyora_bookings b
where b.status <> 'cancelled' and b.currency = 'PKR'
and b.deleted_at is null
having public.has_permission('margin_report');
create or replace function public.skyora_trial_balance_range(
p_from date, p_to date)
returns table (
account_code text, account_name text, account_type text,
parent_code text, is_heading boolean,
opening_balance numeric, total_debit numeric, total_credit numeric,
closing_balance numeric
)
language plpgsql stable security definer set search_path = public
as $$
#variable_conflict use_column
declare
v_from date := coalesce(p_from, date_trunc('month', current_date)::date);
v_to date := coalesce(p_to, current_date);
begin
if not public.has_permission('trial_balance') then return; end if;
return query
select c.account_code, c.account_name, c.account_type,
c.parent_code, c.is_heading,
coalesce(sum(l.debit - l.credit) filter (
where e.entry_date < v_from), 0),
coalesce(sum(l.debit) filter (
where e.entry_date between v_from and v_to), 0),
coalesce(sum(l.credit) filter (
where e.entry_date between v_from and v_to), 0),
coalesce(sum(l.debit - l.credit) filter (
where e.entry_date <= v_to), 0)
from public.skyora_chart_of_accounts c
left join public.skyora_journal_lines l
on l.account_code = c.account_code
left join public.skyora_journal_entries e on e.id = l.entry_id
where c.is_active
group by c.account_code, c.account_name, c.account_type,
c.parent_code, c.is_heading
order by c.account_code;
end;
$$;
create or replace function public.skyora_general_ledger_range(
p_from date, p_to date, p_code text default null)
returns table (
entry_id uuid, journal_no text, entry_date date, reference text,
description text, source_type text, line_id uuid,
account_code text, account_name text, debit numeric, credit numeric,
party_id bigint, party_name text, booking_id uuid,
running_balance numeric
)
language plpgsql stable security definer set search_path = public
as $$
#variable_conflict use_column
declare
v_from date := coalesce(p_from, date_trunc('month', current_date)::date);
v_to date := coalesce(p_to, current_date);
begin
if not public.has_permission('general_ledger') then return; end if;
return query
select e.id, e.journal_no, e.entry_date, e.reference, e.description,
e.source_type, l.id, l.account_code, l.account_name,
l.debit, l.credit, l.party_id, p.display_name, l.booking_id,
sum(l.debit - l.credit) over (
partition by l.account_code
order by e.entry_date, e.created_at, l.id)
from public.skyora_journal_entries e
join public.skyora_journal_lines l on l.entry_id = e.id
left join public.skyora_parties p on p.id = l.party_id
where e.entry_date between v_from and v_to
and (p_code is null or trim(p_code) = ''
or l.account_code = p_code
or l.account_code like p_code || '-%')
order by l.account_code, e.entry_date, e.created_at, l.id;
end;
$$;
create or replace function public.skyora_profit_loss_range(
p_from date, p_to date)
returns table (
account_code text, account_name text, account_type text, amount numeric
)
language plpgsql stable security definer set search_path = public
as $$
#variable_conflict use_column
declare
v_from date := coalesce(p_from, date_trunc('month', current_date)::date);
v_to date := coalesce(p_to, current_date);
begin
if not public.has_permission('profit_loss') then return; end if;
return query
select c.account_code, c.account_name, c.account_type,
case when c.account_type in ('revenue','income')
then coalesce(sum(l.credit), 0) - coalesce(sum(l.debit), 0)
else coalesce(sum(l.debit), 0) - coalesce(sum(l.credit), 0) end
from public.skyora_chart_of_accounts c
left join public.skyora_journal_lines l
on l.account_code = c.account_code
and exists (select 1 from public.skyora_journal_entries e
where e.id = l.entry_id
and e.entry_date between v_from and v_to)
where c.account_type in ('revenue','income','cost','expense')
and c.is_active and not c.is_heading
group by c.account_code, c.account_name, c.account_type
order by c.account_type desc, c.account_code;
end;
$$;
create or replace function public.skyora_balance_sheet_asof(p_asof date)
returns table (
section text, account_code text, account_name text, amount numeric
)
language plpgsql stable security definer set search_path = public
as $$
#variable_conflict use_column
declare v_asof date := coalesce(p_asof, current_date);
begin
if not public.has_permission('balance_sheet') then return; end if;
return query
select case c.account_type when 'asset' then 'Assets'
when 'liability' then 'Liabilities' else 'Equity' end,
c.account_code, c.account_name,
case when c.normal_balance = 'debit'
then coalesce(sum(l.debit), 0) - coalesce(sum(l.credit), 0)
else coalesce(sum(l.credit), 0) - coalesce(sum(l.debit), 0) end
from public.skyora_chart_of_accounts c
left join public.skyora_journal_lines l
on l.account_code = c.account_code
and exists (select 1 from public.skyora_journal_entries e
where e.id = l.entry_id and e.entry_date <= v_asof)
where c.account_type in ('asset','liability','equity')
and c.is_active and not c.is_heading
group by c.account_type, c.account_code, c.account_name, c.normal_balance
union all
select 'Equity', '3999', 'Current Profit / (Loss)',
coalesce((select sum(case when c2.account_type in ('revenue','income')
then l2.credit - l2.debit
else l2.debit - l2.credit end
* case when c2.account_type in ('revenue','income')
then 1 else -1 end)
from public.skyora_journal_lines l2
join public.skyora_chart_of_accounts c2
on c2.account_code = l2.account_code
join public.skyora_journal_entries e2
on e2.id = l2.entry_id
where c2.account_type in
('revenue','income','cost','expense')
and e2.entry_date <= v_asof), 0)
order by 1, 2;
end;
$$;
create or replace function public.skyora_service_report_range(
p_from date, p_to date)
returns table (
service_type text, bookings_count bigint, sales_total numeric,
cost_total numeric, margin_total numeric, receipts_total numeric
)
language plpgsql stable security definer set search_path = public
as $$
#variable_conflict use_column
declare
v_role text := public.current_role();
v_from date := coalesce(p_from, date_trunc('month', current_date)::date);
v_to date := coalesce(p_to, current_date);
begin
if v_role not in ('ceo','accounts','sales') then return; end if;
return query
with services(st) as (
values ('ticket_local'), ('ticket_international'), ('umrah'),
('tour_local'), ('tour_international'), ('visa'), ('corporate')
),
agg as (
select
b.service_type as st,
count(*) as cnt,
coalesce(sum(b.selling_price), 0) as sales,
coalesce(sum(coalesce(b.supplier_cost, 0)), 0) as cost,
coalesce(sum(b.selling_price - coalesce(b.supplier_cost, 0)), 0)
as margin,
coalesce(sum(coalesce(r.received, 0)), 0) as receipts
from public.skyora_bookings b
left join (
select p.booking_id, sum(p.amount) as received
from public.skyora_payments p
where p.payment_type = 'customer_receipt' and p.booking_id is not null
and p.deleted_at is null and p.approval_status = 'approved'
group by p.booking_id
) r on r.booking_id = b.id
where b.status <> 'cancelled'
and b.currency = 'PKR'
and b.deleted_at is null
and b.created_at::date between v_from and v_to
and (v_role <> 'sales' or b.created_by = auth.uid())
group by b.service_type
)
select
s.st,
coalesce(a.cnt, 0),
coalesce(a.sales, 0),
case when public.has_permission('margin_report')
then coalesce(a.cost, 0) end,
case when public.has_permission('margin_report')
then coalesce(a.margin, 0) end,
case when v_role = 'sales' then null else coalesce(a.receipts, 0) end
from services s
left join agg a on a.st = s.st
order by s.st;
end;
$$;
create or replace function public.skyora_aging()
returns table (
customer_id bigint, customer_name text, party_code text,
bucket_0_30 numeric, bucket_31_60 numeric, bucket_61_90 numeric,
bucket_over_90 numeric, total_due numeric, oldest_due_date date
)
language plpgsql stable security definer set search_path = public
as $$
#variable_conflict use_column
begin
if not (public.is_ceo() or public.is_accounts()
or public.has_permission('aging')) then
return;
end if;
return query
with due as (
select b.customer_id,
coalesce(iv.due_date, b.created_at::date) as due_date,
greatest(b.selling_price - coalesce(r.received, 0), 0) as balance
from public.skyora_bookings b
left join public.skyora_invoices iv
on iv.booking_id = b.id and iv.status <> 'cancelled'
left join (
select p.booking_id, sum(p.amount) as received
from public.skyora_payments p
where p.payment_type = 'customer_receipt' and p.booking_id is not null
and p.deleted_at is null and p.approval_status = 'approved'
group by p.booking_id
) r on r.booking_id = b.id
where b.status <> 'cancelled' and b.currency = 'PKR'
and b.deleted_at is null and b.customer_id is not null
)
select d.customer_id, pt.display_name, pt.party_code,
coalesce(sum(d.balance) filter (
where current_date - d.due_date <= 30), 0),
coalesce(sum(d.balance) filter (
where current_date - d.due_date between 31 and 60), 0),
coalesce(sum(d.balance) filter (
where current_date - d.due_date between 61 and 90), 0),
coalesce(sum(d.balance) filter (
where current_date - d.due_date > 90), 0),
coalesce(sum(d.balance), 0),
min(d.due_date) filter (where d.balance > 0)
from due d
join public.skyora_parties pt on pt.id = d.customer_id
where d.balance > 0
group by d.customer_id, pt.display_name, pt.party_code
order by 8 desc;
end;
$$;
create or replace function public.skyora_payables_due()
returns table (
supplier_id bigint, supplier_name text, party_code text,
booking_id uuid, booking_ref text, supplier_invoice_no text,
due_date date, cost_amount numeric, paid_amount numeric,
balance numeric, days_overdue int, due_status text
)
language plpgsql stable security definer set search_path = public
as $$
#variable_conflict use_column
begin
if not (public.is_ceo() or public.is_accounts()
or public.has_permission('aging')) then
return;
end if;
return query
select b.supplier_id, pt.display_name, pt.party_code,
b.id, b.booking_ref, b.supplier_invoice_no,
coalesce(b.supplier_due_date, b.created_at::date),
coalesce(b.supplier_cost, 0),
coalesce(s.paid, 0),
greatest(coalesce(b.supplier_cost, 0) - coalesce(s.paid, 0), 0),
greatest(current_date
- coalesce(b.supplier_due_date, b.created_at::date), 0),
case
when coalesce(b.supplier_due_date, b.created_at::date)
< current_date then 'overdue'
when coalesce(b.supplier_due_date, b.created_at::date)
<= current_date + 7 then 'due_soon'
else 'upcoming' end
from public.skyora_bookings b
join public.skyora_parties pt on pt.id = b.supplier_id
left join (
select p.booking_id, sum(p.amount) as paid
from public.skyora_payments p
where p.payment_type = 'supplier_payment' and p.booking_id is not null
and p.deleted_at is null and p.approval_status = 'approved'
group by p.booking_id
) s on s.booking_id = b.id
where b.status <> 'cancelled' and b.currency = 'PKR'
and b.deleted_at is null and b.supplier_id is not null
and coalesce(b.supplier_cost, 0) - coalesce(s.paid, 0) > 0
order by 7, 11 desc;
end;
$$;
create or replace function public.skyora_cashflow_forecast()
returns table (
horizon_days int, expected_receipts numeric,
expected_payables numeric, net_flow numeric,
current_cash_bank numeric, projected_balance numeric
)
language plpgsql stable security definer set search_path = public
as $$
#variable_conflict use_column
declare v_cash numeric;
begin
if not (public.is_ceo() or public.is_accounts()
or public.has_permission('cashflow')) then
return;
end if;
select coalesce(sum(l.debit - l.credit), 0) into v_cash
from public.skyora_journal_lines l
where l.account_code like '101%'
or l.account_code like '102%';
return query
with horizons(h) as (values (30), (60), (90)),
recv as (
select coalesce(iv.due_date, b.created_at::date) as due_date,
greatest(b.selling_price - coalesce(r.received, 0), 0) as balance
from public.skyora_bookings b
left join public.skyora_invoices iv
on iv.booking_id = b.id and iv.status <> 'cancelled'
left join (
select p.booking_id, sum(p.amount) as received
from public.skyora_payments p
where p.payment_type = 'customer_receipt' and p.booking_id is not null
and p.deleted_at is null and p.approval_status = 'approved'
group by p.booking_id
) r on r.booking_id = b.id
where b.status <> 'cancelled' and b.currency = 'PKR'
and b.deleted_at is null
),
pay as (
select coalesce(b.supplier_due_date, b.created_at::date) as due_date,
greatest(coalesce(b.supplier_cost, 0)
- coalesce(s.paid, 0), 0) as balance
from public.skyora_bookings b
left join (
select p.booking_id, sum(p.amount) as paid
from public.skyora_payments p
where p.payment_type = 'supplier_payment' and p.booking_id is not null
and p.deleted_at is null and p.approval_status = 'approved'
group by p.booking_id
) s on s.booking_id = b.id
where b.status <> 'cancelled' and b.currency = 'PKR'
and b.deleted_at is null and b.supplier_cost is not null
)
select hz.h,
coalesce((select sum(rv.balance) from recv rv
where rv.due_date <= current_date + hz.h), 0),
coalesce((select sum(py.balance) from pay py
where py.due_date <= current_date + hz.h), 0),
coalesce((select sum(rv.balance) from recv rv
where rv.due_date <= current_date + hz.h), 0)
- coalesce((select sum(py.balance) from pay py
where py.due_date <= current_date + hz.h), 0),
v_cash,
v_cash
+ coalesce((select sum(rv.balance) from recv rv
where rv.due_date <= current_date + hz.h), 0)
- coalesce((select sum(py.balance) from pay py
where py.due_date <= current_date + hz.h), 0)
from horizons hz
order by hz.h;
end;
$$;
create or replace function public.skyora_budget_vs_actual(p_month date)
returns table (
account_code text, account_name text, account_type text,
budget_amount numeric, actual_amount numeric, variance numeric
)
language plpgsql stable security definer set search_path = public
as $$
#variable_conflict use_column
declare
v_month date := date_trunc('month',
coalesce(p_month, current_date))::date;
begin
if not public.has_permission('budget') then return; end if;
return query
select c.account_code, c.account_name, c.account_type,
coalesce(bg.amount, 0),
case when c.account_type in ('revenue','income')
then coalesce(sum(l.credit), 0) - coalesce(sum(l.debit), 0)
else coalesce(sum(l.debit), 0) - coalesce(sum(l.credit), 0) end,
case when c.account_type in ('revenue','income')
then coalesce(sum(l.credit), 0) - coalesce(sum(l.debit), 0)
else coalesce(sum(l.debit), 0) - coalesce(sum(l.credit), 0) end
- coalesce(bg.amount, 0)
from public.skyora_chart_of_accounts c
left join public.skyora_budgets bg
on bg.account_code = c.account_code and bg.month = v_month
left join public.skyora_journal_lines l
on l.account_code = c.account_code
and exists (select 1 from public.skyora_journal_entries e
where e.id = l.entry_id
and e.entry_date >= v_month
and e.entry_date < v_month + interval '1 month')
where c.is_active and not c.is_heading
and (bg.id is not null
or c.account_type in ('revenue','income','cost','expense'))
group by c.account_code, c.account_name, c.account_type, bg.amount
order by c.account_code;
end;
$$;
alter table public.skyora_settings enable row level security;
alter table public.skyora_user_permissions enable row level security;
alter table public.skyora_audit_log enable row level security;
alter table public.skyora_period_locks enable row level security;
alter table public.skyora_budgets enable row level security;
alter table public.skyora_attendance enable row level security;
alter table public.skyora_leave_requests enable row level security;
alter table public.skyora_employee_advances enable row level security;
alter table public.skyora_approvals enable row level security;
do $$
declare p record;
begin
for p in
select tablename, policyname from pg_policies
where schemaname = 'public'
and tablename in ('skyora_settings','skyora_user_permissions',
'skyora_audit_log','skyora_period_locks','skyora_budgets',
'skyora_attendance','skyora_leave_requests',
'skyora_employee_advances','skyora_approvals',
'skyora_journal_entries','skyora_journal_lines',
'skyora_chart_of_accounts')
loop
execute format('drop policy %I on public.%I',
p.policyname, p.tablename);
end loop;
end $$;
create policy "settings read ceo accounts"
on public.skyora_settings for select to authenticated
using (public.is_ceo() or public.is_accounts());
create policy "settings ceo insert"
on public.skyora_settings for insert to authenticated
with check (public.is_ceo());
create policy "settings ceo update"
on public.skyora_settings for update to authenticated
using (public.is_ceo()) with check (public.is_ceo());
create policy "settings ceo delete"
on public.skyora_settings for delete to authenticated
using (public.is_ceo());
create policy "permissions read ceo or own"
on public.skyora_user_permissions for select to authenticated
using (public.is_ceo() or user_id = auth.uid());
create policy "permissions ceo insert"
on public.skyora_user_permissions for insert to authenticated
with check (public.is_ceo());
create policy "permissions ceo update"
on public.skyora_user_permissions for update to authenticated
using (public.is_ceo()) with check (public.is_ceo());
create policy "permissions ceo delete"
on public.skyora_user_permissions for delete to authenticated
using (public.is_ceo());
create policy "audit ceo read"
on public.skyora_audit_log for select to authenticated
using (public.is_ceo());
create policy "period locks read ceo accounts"
on public.skyora_period_locks for select to authenticated
using (public.is_ceo() or public.is_accounts());
create policy "period locks ceo insert"
on public.skyora_period_locks for insert to authenticated
with check (public.is_ceo());
create policy "period locks ceo update"
on public.skyora_period_locks for update to authenticated
using (public.is_ceo()) with check (public.is_ceo());
create policy "period locks ceo delete"
on public.skyora_period_locks for delete to authenticated
using (public.is_ceo());
create policy "budgets ceo all"
on public.skyora_budgets for all to authenticated
using (public.is_ceo()) with check (public.is_ceo());
create policy "attendance ceo all"
on public.skyora_attendance for all to authenticated
using (public.is_ceo()) with check (public.is_ceo());
create policy "attendance accounts select"
on public.skyora_attendance for select to authenticated
using (public.is_accounts());
create policy "attendance accounts insert"
on public.skyora_attendance for insert to authenticated
with check (public.is_accounts());
create policy "attendance accounts update"
on public.skyora_attendance for update to authenticated
using (public.is_accounts()) with check (public.is_accounts());
create policy "leave ceo all"
on public.skyora_leave_requests for all to authenticated
using (public.is_ceo()) with check (public.is_ceo());
create policy "leave accounts select"
on public.skyora_leave_requests for select to authenticated
using (public.is_accounts());
create policy "leave accounts insert"
on public.skyora_leave_requests for insert to authenticated
with check (public.is_accounts() and status = 'pending');
create policy "leave accounts update pending"
on public.skyora_leave_requests for update to authenticated
using (public.is_accounts() and status = 'pending')
with check (public.is_accounts() and status = 'pending');
create policy "advances ceo all"
on public.skyora_employee_advances for all to authenticated
using (public.is_ceo()) with check (public.is_ceo());
create policy "advances accounts select"
on public.skyora_employee_advances for select to authenticated
using (public.is_accounts());
create policy "advances accounts insert"
on public.skyora_employee_advances for insert to authenticated
with check (public.is_accounts());
create policy "advances accounts update"
on public.skyora_employee_advances for update to authenticated
using (public.is_accounts()) with check (public.is_accounts());
create policy "approvals ceo all"
on public.skyora_approvals for all to authenticated
using (public.is_ceo()) with check (public.is_ceo());
create policy "approvals read own"
on public.skyora_approvals for select to authenticated
using ((public.is_accounts() or public.is_sales())
and requested_by = auth.uid());
create policy "approvals insert own"
on public.skyora_approvals for insert to authenticated
with check ((public.is_accounts() or public.is_sales())
and requested_by = auth.uid() and status = 'pending');
create policy "journal entries read permitted"
on public.skyora_journal_entries for select to authenticated
using (public.has_permission('general_ledger')
or public.has_permission('trial_balance'));
create policy "journal lines read permitted"
on public.skyora_journal_lines for select to authenticated
using (public.has_permission('general_ledger')
or public.has_permission('trial_balance'));
revoke insert, update, delete
on public.skyora_journal_entries, public.skyora_journal_lines
from public, anon, authenticated;
create policy "coa ceo all"
on public.skyora_chart_of_accounts for all to authenticated
using (public.is_ceo()) with check (public.is_ceo());
create policy "coa accounts select"
on public.skyora_chart_of_accounts for select to authenticated
using (public.is_accounts()
or public.has_permission('general_ledger')
or public.has_permission('trial_balance'));
drop policy if exists "employees ceo all" on public.skyora_employees;
drop policy if exists "employees accounts select" on public.skyora_employees;
drop policy if exists "employees accounts insert" on public.skyora_employees;
drop policy if exists "employees accounts update" on public.skyora_employees;
create policy "employees ceo all"
on public.skyora_employees for all to authenticated
using (public.is_ceo()) with check (public.is_ceo());
create policy "employees accounts select"
on public.skyora_employees for select to authenticated
using (public.is_accounts());
create policy "employees accounts insert"
on public.skyora_employees for insert to authenticated
with check (public.is_accounts());
create policy "employees accounts update"
on public.skyora_employees for update to authenticated
using (public.is_accounts()) with check (public.is_accounts());
revoke all on public.skyora_settings, public.skyora_user_permissions,
public.skyora_audit_log, public.skyora_period_locks,
public.skyora_budgets, public.skyora_attendance,
public.skyora_leave_requests, public.skyora_employee_advances,
public.skyora_approvals
from public, anon;
grant select, insert, update, delete on public.skyora_settings,
public.skyora_user_permissions, public.skyora_period_locks,
public.skyora_budgets, public.skyora_attendance,
public.skyora_leave_requests, public.skyora_employee_advances,
public.skyora_approvals
to authenticated;
grant select on public.skyora_audit_log to authenticated;
revoke insert, update, delete on public.skyora_audit_log
from public, anon, authenticated;
revoke all on public.skyora_general_ledger, public.skyora_trial_balance,
public.skyora_party_ledger, public.skyora_ceo_profit
from public, anon, authenticated;
grant select on public.skyora_general_ledger, public.skyora_trial_balance,
public.skyora_party_ledger, public.skyora_ceo_profit
to authenticated;
revoke execute on function
public.has_permission(text),
public.create_booking(text, bigint, bigint, text, text, text, text,
date, date, text, numeric, numeric, text, text, text),
public.get_or_create_invoice(uuid),
public.skyora_dashboard_kpis(),
public.skyora_monthly_service_report(date),
public.skyora_profit_loss(date),
public.skyora_balance_sheet(),
public.create_manual_journal(date, text, text, jsonb),
public.skyora_trial_balance_range(date, date),
public.skyora_general_ledger_range(date, date, text),
public.skyora_profit_loss_range(date, date),
public.skyora_balance_sheet_asof(date),
public.skyora_service_report_range(date, date),
public.skyora_aging(),
public.skyora_payables_due(),
public.skyora_cashflow_forecast(),
public.skyora_budget_vs_actual(date)
from public, anon;
grant execute on function
public.has_permission(text),
public.create_booking(text, bigint, bigint, text, text, text, text,
date, date, text, numeric, numeric, text, text, text),
public.get_or_create_invoice(uuid),
public.skyora_dashboard_kpis(),
public.skyora_monthly_service_report(date),
public.skyora_profit_loss(date),
public.skyora_balance_sheet(),
public.create_manual_journal(date, text, text, jsonb),
public.skyora_trial_balance_range(date, date),
public.skyora_general_ledger_range(date, date, text),
public.skyora_profit_loss_range(date, date),
public.skyora_balance_sheet_asof(date),
public.skyora_service_report_range(date, date),
public.skyora_aging(),
public.skyora_payables_due(),
public.skyora_cashflow_forecast(),
public.skyora_budget_vs_actual(date)
to authenticated;
revoke execute on function
public.skyora_setting_numeric(text),
public.skyora_ensure_party_coa(bigint, text),
public.skyora_ensure_employee_coa(uuid, text),
public.skyora_sales_code(text),
public.skyora_cost_code(text),
public.skyora_expense_code(text, text),
public.skyora_cash_bank(uuid, text),
public.skyora_coa_name(text),
public.skyora_post_journal(text, text, uuid, date, text, text, jsonb),
public.skyora_sync_booking_journal(uuid),
public.skyora_sync_payment_journal(uuid),
public.skyora_sync_expense_journal(uuid),
public.skyora_sync_payroll_journal(uuid),
public.skyora_sync_advance_journal(uuid),
public.skyora_sync_opening_journal_for(uuid)
from public, anon, authenticated;
grant usage, select on sequence
public.skyora_customer_seq, public.skyora_supplier_seq,
public.skyora_employee_seq, public.skyora_receipt_seq,
public.skyora_payment_doc_seq, public.skyora_expense_doc_seq,
public.skyora_journal_seq, public.skyora_payslip_seq,
public.skyora_bank_coa_seq
to authenticated;
commit;
notify pgrst, 'reload schema';
select key, value from public.skyora_settings order by key;
select count(*) as coa_seed_accounts
from public.skyora_chart_of_accounts
where account_code in ('1000','1010','1020','1100','1200','1210','2000',
'2100','2200','2300','3000','3100','3200','4000','4010','4020','4030',
'4040','4050','4060','4070','4900','5000','5010','5020','5030','5040',
'5050','5060','5070','6000','6010','6020','6030','6040','6050','6060',
'6070','6900');
select account_code, account_name, account_type, parent_code, is_heading
from public.skyora_chart_of_accounts
where party_id is null and employee_id is null and is_active
order by account_code;
select
(select count(*) from public.skyora_chart_of_accounts
where party_id is not null) as party_sub_accounts,
(select count(*) from public.skyora_chart_of_accounts
where employee_id is not null) as employee_sub_accounts,
(select count(*) from public.skyora_parties
where party_code like 'CUS-%') as customers_coded,
(select count(*) from public.skyora_parties
where party_code like 'SUP-%') as suppliers_coded,
(select count(*) from public.skyora_employees
where employee_code like 'EMP-%') as employees_coded;
select tablename, rowsecurity from pg_tables
where schemaname = 'public'
and tablename in ('skyora_settings','skyora_user_permissions',
'skyora_audit_log','skyora_period_locks','skyora_budgets',
'skyora_attendance','skyora_leave_requests',
'skyora_employee_advances','skyora_approvals',
'skyora_journal_entries','skyora_journal_lines',
'skyora_chart_of_accounts','skyora_employees')
order by tablename;
select tablename, policyname, cmd from pg_policies
where schemaname = 'public'
and tablename in ('skyora_settings','skyora_user_permissions',
'skyora_audit_log','skyora_period_locks','skyora_budgets',
'skyora_attendance','skyora_leave_requests',
'skyora_employee_advances','skyora_approvals',
'skyora_journal_entries','skyora_journal_lines',
'skyora_chart_of_accounts')
order by tablename, policyname;
select routine_name as function_name
from information_schema.routines
where routine_schema = 'public'
and routine_name in ('has_permission','create_booking',
'get_or_create_invoice','skyora_dashboard_kpis',
'skyora_monthly_service_report','skyora_profit_loss',
'skyora_balance_sheet','create_manual_journal',
'skyora_trial_balance_range','skyora_general_ledger_range',
'skyora_profit_loss_range','skyora_balance_sheet_asof',
'skyora_service_report_range','skyora_aging','skyora_payables_due',
'skyora_cashflow_forecast','skyora_budget_vs_actual')
order by routine_name;
select coalesce(sum(debit), 0) as total_debit,
coalesce(sum(credit), 0) as total_credit,
coalesce(sum(debit), 0) - coalesce(sum(credit), 0) as difference
from public.skyora_journal_lines;
select count(*) as unbalanced_entries
from (
select entry_id from public.skyora_journal_lines
group by entry_id
having sum(debit) <> sum(credit)
) x;
select l.account_code, count(*) as lines_on_heading
from public.skyora_journal_lines l
join public.skyora_chart_of_accounts c
on c.account_code = l.account_code and c.is_heading
group by l.account_code
order by l.account_code;
select
(select count(*) from public.skyora_payments
where document_no is null) as payments_without_document_no,
(select count(*) from public.skyora_expenses
where document_no is null) as expenses_without_document_no,
(select count(*) from public.skyora_journal_entries
where journal_no is null) as journal_without_no,
(select count(*) from public.skyora_payroll_items
where payslip_no is null) as payroll_without_payslip_no,
(select count(*) from public.skyora_audit_log) as audit_rows;
