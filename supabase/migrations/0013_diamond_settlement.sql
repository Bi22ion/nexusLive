-- NexusLive diamond purchase + settlement plumbing
-- Idempotent migration: safe to re-run. Targets the live schema where
-- earnings_ledger / diamond_topups / creator_bookings already exist.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. Platform settlement destination (server/DB only, never client bundles)
-- ---------------------------------------------------------------------------
create table if not exists public.platform_settlement_accounts (
  id uuid primary key default gen_random_uuid(),
  provider text not null default 'mtn_momo',
  phone text not null,
  label text not null default 'NexusLive platform settlement',
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists platform_settlement_accounts_provider_phone_key
  on public.platform_settlement_accounts (provider, phone);
create unique index if not exists platform_settlement_accounts_single_default_idx
  on public.platform_settlement_accounts (is_default) where is_default;

alter table public.platform_settlement_accounts enable row level security;

insert into public.platform_settlement_accounts (provider, phone, label, is_default)
select
  'mtn_momo',
  '+256708109280',
  'NexusLive platform settlement',
  not exists (select 1 from public.platform_settlement_accounts where is_default = true)
where not exists (
  select 1 from public.platform_settlement_accounts
  where provider = 'mtn_momo' and phone = '+256708109280'
);

update public.platform_settlement_accounts
set is_default = true, updated_at = now()
where provider = 'mtn_momo'
  and phone = '+256708109280'
  and not exists (
    select 1 from public.platform_settlement_accounts
    where is_default = true and phone <> '+256708109280'
  );

-- Mirror the destination + split configuration into key/value platform_config
-- when that table uses the key/value shape from the live database.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'platform_config' and column_name = 'key'
  ) then
    insert into public.platform_config (key, value, updated_at)
    select v.key, v.value, now()
    from (
      values
        ('platform_settlement_phone', '+256708109280'),
        ('platform_settlement_provider', 'mtn_momo'),
        ('creator_share_bps', '7000'),
        ('platform_share_bps', '3000')
    ) as v(key, value)
    where not exists (
      select 1 from public.platform_config pc where pc.key = v.key
    );
  end if;
exception when others then
  raise notice 'platform_config seed skipped: %', sqlerrm;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Ledger upgrades: idempotency, payout batches, destination snapshot
-- ---------------------------------------------------------------------------
alter table public.earnings_ledger add column if not exists idempotency_key text;
alter table public.earnings_ledger add column if not exists payout_batch_id uuid;
alter table public.earnings_ledger add column if not exists platform_settlement_phone text;
alter table public.earnings_ledger add column if not exists settled_at timestamptz;
alter table public.earnings_ledger add column if not exists updated_at timestamptz not null default now();
alter table public.earnings_ledger add column if not exists metadata jsonb not null default '{}'::jsonb;

update public.earnings_ledger
set payout_status = 'pending'
where payout_status is null;

create unique index if not exists earnings_ledger_idempotency_key_idx
  on public.earnings_ledger (idempotency_key)
  where idempotency_key is not null;

create index if not exists earnings_ledger_payout_status_idx
  on public.earnings_ledger (payout_status, created_at);

create index if not exists earnings_ledger_creator_idx
  on public.earnings_ledger (creator_id, created_at desc);

create table if not exists public.payout_batches (
  id uuid primary key default gen_random_uuid(),
  provider text not null default 'mtn_momo',
  settlement_phone text not null,
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'paid', 'failed', 'cancelled')),
  entry_count integer not null default 0,
  total_gross_diamonds bigint not null default 0,
  total_creator_diamonds bigint not null default 0,
  total_platform_diamonds bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  paid_at timestamptz,
  metadata jsonb not null default '{}'::jsonb
);

alter table public.payout_batches enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'earnings_ledger_payout_batch_id_fkey'
  ) then
    alter table public.earnings_ledger
      add constraint earnings_ledger_payout_batch_id_fkey
      foreign key (payout_batch_id)
      references public.payout_batches (id)
      on delete set null;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 3. Top-up verification fields + booking payments + webhook events
-- ---------------------------------------------------------------------------
alter table public.diamond_topups add column if not exists provider text;
alter table public.diamond_topups add column if not exists provider_transaction_id text;
alter table public.diamond_topups add column if not exists idempotency_key text;
alter table public.diamond_topups add column if not exists verified_at timestamptz;
alter table public.diamond_topups add column if not exists updated_at timestamptz not null default now();
alter table public.diamond_topups add column if not exists metadata jsonb not null default '{}'::jsonb;

create unique index if not exists diamond_topups_provider_ref_idx
  on public.diamond_topups (provider_ref)
  where provider_ref is not null;

create unique index if not exists diamond_topups_provider_txn_idx
  on public.diamond_topups (provider, provider_transaction_id)
  where provider_transaction_id is not null;

create unique index if not exists diamond_topups_idempotency_key_idx
  on public.diamond_topups (idempotency_key)
  where idempotency_key is not null;

create table if not exists public.booking_payments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null unique
    references public.creator_bookings (id) on delete cascade,
  payer_id uuid not null,
  creator_id uuid not null,
  ledger_id uuid references public.earnings_ledger (id) on delete set null,
  gross_diamonds integer not null check (gross_diamonds >= 0),
  creator_diamonds integer not null check (creator_diamonds >= 0),
  platform_diamonds integer not null check (platform_diamonds >= 0),
  status text not null default 'paid'
    check (status in ('pending', 'paid', 'failed', 'refunded')),
  idempotency_key text not null unique,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.booking_payments enable row level security;

create table if not exists public.payment_webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  provider_event_id text not null,
  transaction_id text,
  topup_id uuid references public.diamond_topups (id) on delete set null,
  status text not null default 'received'
    check (status in ('received', 'verified', 'processed', 'failed', 'rejected')),
  payload_hash text not null,
  error text,
  created_at timestamptz not null default now(),
  processed_at timestamptz,
  unique (provider, provider_event_id)
);

alter table public.payment_webhook_events enable row level security;

create index if not exists payment_webhook_events_topup_idx
  on public.payment_webhook_events (topup_id);
create index if not exists payment_webhook_events_transaction_idx
  on public.payment_webhook_events (transaction_id);

-- Legacy token callback idempotency
create unique index if not exists payment_logs_transaction_id_idx
  on public.payment_logs (transaction_id)
  where transaction_id is not null;

-- ---------------------------------------------------------------------------
-- 4. Audit logs, rate limiting, error/audit trail
-- ---------------------------------------------------------------------------
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  actor_user_id uuid,
  action text not null,
  entity_type text,
  entity_id text,
  severity text not null default 'info'
    check (severity in ('info', 'warn', 'error', 'critical')),
  request_id text,
  ip_hash text,
  metadata jsonb not null default '{}'::jsonb
);

alter table public.audit_logs enable row level security;

create index if not exists audit_logs_created_at_idx on public.audit_logs (created_at desc);
create index if not exists audit_logs_actor_idx on public.audit_logs (actor_user_id, created_at desc);
create index if not exists audit_logs_entity_idx on public.audit_logs (entity_type, entity_id);

create table if not exists public.rate_limit_counters (
  bucket_key text not null,
  window_start timestamptz not null,
  counter integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (bucket_key, window_start)
);

alter table public.rate_limit_counters enable row level security;

-- ---------------------------------------------------------------------------
-- 5. RPCs
-- ---------------------------------------------------------------------------

-- Fixed-window rate limiter; called by server routes with service role.
create or replace function public.consume_rate_limit(
  p_key text,
  p_limit integer,
  p_window_seconds integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_window timestamptz;
  v_count integer;
  v_retry integer;
begin
  if p_key is null or length(p_key) = 0 or p_limit is null or p_limit <= 0
     or p_window_seconds is null or p_window_seconds <= 0 then
    raise exception 'invalid_rate_limit_arguments';
  end if;

  v_window := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);

  insert into public.rate_limit_counters (bucket_key, window_start, counter, updated_at)
  values (p_key, v_window, 1, now())
  on conflict (bucket_key, window_start)
  do update set counter = public.rate_limit_counters.counter + 1, updated_at = now()
  returning counter into v_count;

  v_retry := greatest(
    0,
    ceil(extract(epoch from (v_window + make_interval(secs => p_window_seconds) - now())))::integer
  );

  return jsonb_build_object(
    'allowed', v_count <= p_limit,
    'count', v_count,
    'limit', p_limit,
    'remaining', greatest(0, p_limit - v_count),
    'retry_after_seconds', case when v_count <= p_limit then 0 else v_retry end
  );
end;
$$;

-- Atomically charge a payer, split 70/30, write the earnings ledger row, and
-- (for bookings) mark the booking paid in the same transaction. Idempotent on
-- p_idempotency_key: replaying the same call returns the original ledger row
-- without moving diamonds again.
create or replace function public.settle_diamond_charge(
  p_payer_id uuid,
  p_creator_id uuid,
  p_source_type text,
  p_source_id uuid,
  p_gross_diamonds integer,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing public.earnings_ledger%rowtype;
  v_ledger public.earnings_ledger%rowtype;
  v_payer_balance integer;
  v_remaining integer;
  v_creator_user_id uuid;
  v_creator_diamonds integer;
  v_platform_diamonds integer;
  v_settlement_phone text;
  v_booking public.creator_bookings%rowtype;
begin
  if p_payer_id is null or p_creator_id is null or p_source_id is null then
    raise exception 'invalid_settlement_arguments';
  end if;
  if p_source_type is null
     or p_source_type not in ('tip', 'replay_unlock', 'vod_unlock', 'booking') then
    raise exception 'invalid_source_type';
  end if;
  if p_gross_diamonds is null or p_gross_diamonds <= 0 or p_gross_diamonds > 100000000 then
    raise exception 'invalid_gross_diamonds';
  end if;
  if p_idempotency_key is null
     or length(trim(p_idempotency_key)) = 0
     or length(p_idempotency_key) > 200 then
    raise exception 'invalid_idempotency_key';
  end if;

  perform pg_advisory_xact_lock(hashtext('settle_diamond_charge:' || p_idempotency_key));

  select * into v_existing
  from public.earnings_ledger
  where idempotency_key = p_idempotency_key
  limit 1;
  if found then
    select balance into v_remaining
    from public.diamond_wallets where user_id = p_payer_id;
    return jsonb_build_object(
      'ok', true,
      'already_processed', true,
      'ledger_id', v_existing.id,
      'gross_diamonds', v_existing.gross_diamonds,
      'creator_diamonds', v_existing.creator_diamonds,
      'platform_diamonds', v_existing.platform_diamonds,
      'payout_status', v_existing.payout_status,
      'payout_batch_id', v_existing.payout_batch_id,
      'remaining_balance', coalesce(v_remaining, 0)
    );
  end if;

  select c.user_id into v_creator_user_id
  from public.creators c
  where c.id = p_creator_id;
  if v_creator_user_id is null then
    v_creator_user_id := p_creator_id;
  end if;

  if p_source_type = 'booking' then
    select * into v_booking
    from public.creator_bookings
    where id = p_source_id
    for update;
    if not found then
      raise exception 'booking_not_found';
    end if;
    if v_booking.requester_id <> p_payer_id then
      raise exception 'booking_not_owned';
    end if;
    if v_booking.creator_id <> p_creator_id then
      raise exception 'booking_creator_mismatch';
    end if;
    if v_booking.status in ('declined', 'cancelled') then
      raise exception 'booking_not_payable';
    end if;
    if v_booking.status <> 'accepted' then
      raise exception 'booking_not_accepted';
    end if;
    if exists (
      select 1 from public.booking_payments bp
      where bp.booking_id = p_source_id and bp.status = 'paid'
    ) then
      raise exception 'booking_already_paid';
    end if;
  end if;

  select balance into v_payer_balance
  from public.diamond_wallets
  where user_id = p_payer_id
  for update;
  if not found or coalesce(v_payer_balance, 0) < p_gross_diamonds then
    raise exception 'insufficient_diamonds';
  end if;

  v_creator_diamonds := floor((p_gross_diamonds * 7000) / 10000)::integer;
  v_platform_diamonds := p_gross_diamonds - v_creator_diamonds;

  select phone into v_settlement_phone
  from public.platform_settlement_accounts
  where is_default = true
  order by created_at
  limit 1;
  v_settlement_phone := coalesce(v_settlement_phone, '+256708109280');

  update public.diamond_wallets
  set balance = balance - p_gross_diamonds, updated_at = now()
  where user_id = p_payer_id
  returning balance into v_remaining;

  if v_creator_user_id is not null and v_creator_diamonds > 0 then
    insert into public.diamond_wallets (user_id, balance, updated_at)
    values (v_creator_user_id, v_creator_diamonds, now())
    on conflict (user_id)
    do update set
      balance = public.diamond_wallets.balance + excluded.balance,
      updated_at = now();
  end if;

  insert into public.earnings_ledger (
    creator_id,
    payer_id,
    source_type,
    source_id,
    gross_diamonds,
    creator_diamonds,
    platform_diamonds,
    payout_status,
    idempotency_key,
    platform_settlement_phone,
    settled_at,
    metadata
  ) values (
    p_creator_id,
    p_payer_id,
    p_source_type,
    p_source_id,
    p_gross_diamonds,
    v_creator_diamonds,
    v_platform_diamonds,
    'pending',
    p_idempotency_key,
    v_settlement_phone,
    now(),
    jsonb_build_object('creator_share_bps', 7000, 'platform_share_bps', 3000)
  )
  returning * into v_ledger;

  if p_source_type = 'booking' then
    insert into public.booking_payments (
      booking_id,
      payer_id,
      creator_id,
      ledger_id,
      gross_diamonds,
      creator_diamonds,
      platform_diamonds,
      status,
      idempotency_key,
      paid_at
    ) values (
      p_source_id,
      p_payer_id,
      p_creator_id,
      v_ledger.id,
      p_gross_diamonds,
      v_creator_diamonds,
      v_platform_diamonds,
      'paid',
      p_idempotency_key,
      now()
    )
    on conflict (booking_id)
    do update set
      payer_id = excluded.payer_id,
      creator_id = excluded.creator_id,
      ledger_id = excluded.ledger_id,
      gross_diamonds = excluded.gross_diamonds,
      creator_diamonds = excluded.creator_diamonds,
      platform_diamonds = excluded.platform_diamonds,
      status = 'paid',
      idempotency_key = excluded.idempotency_key,
      paid_at = now(),
      updated_at = now();
  end if;

  insert into public.audit_logs (
    actor_user_id,
    action,
    entity_type,
    entity_id,
    severity,
    metadata
  ) values (
    p_payer_id,
    'diamond_charge_settled',
    'earnings_ledger',
    v_ledger.id::text,
    'info',
    jsonb_build_object(
      'source_type', p_source_type,
      'source_id', p_source_id,
      'gross_diamonds', p_gross_diamonds,
      'creator_diamonds', v_creator_diamonds,
      'platform_diamonds', v_platform_diamonds,
      'payout_status', 'pending'
    )
  );

  return jsonb_build_object(
    'ok', true,
    'already_processed', false,
    'ledger_id', v_ledger.id,
    'gross_diamonds', p_gross_diamonds,
    'creator_diamonds', v_creator_diamonds,
    'platform_diamonds', v_platform_diamonds,
    'payout_status', 'pending',
    'payout_batch_id', null,
    'remaining_balance', coalesce(v_remaining, 0)
  );
end;
$$;

-- Credit a verified diamond top-up exactly once. Uses only server-side top-up
-- amounts/diamonds; callback values are validated against the stored intent.
create or replace function public.credit_diamond_topup(
  p_provider text,
  p_provider_transaction_id text,
  p_provider_ref text,
  p_paid_amount_ugx numeric,
  p_diamonds_credited integer,
  p_payload_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_topup public.diamond_topups%rowtype;
  v_balance integer;
begin
  if p_provider is null or length(trim(p_provider)) = 0
     or p_provider_transaction_id is null or length(trim(p_provider_transaction_id)) = 0
     or p_provider_ref is null or length(trim(p_provider_ref)) = 0 then
    raise exception 'invalid_topup_verification_arguments';
  end if;

  perform pg_advisory_xact_lock(hashtext('credit_diamond_topup:' || p_provider_ref));

  select * into v_topup
  from public.diamond_topups
  where provider_ref = p_provider_ref
  for update;
  if not found then
    raise exception 'topup_not_found';
  end if;

  if v_topup.status in ('completed', 'credited', 'success') then
    return jsonb_build_object(
      'ok', true,
      'already_processed', true,
      'topup_id', v_topup.id,
      'status', v_topup.status,
      'diamonds_credited', v_topup.diamonds_credited
    );
  end if;

  if v_topup.status in ('failed', 'cancelled', 'rejected') then
    raise exception 'topup_not_payable';
  end if;

  if p_paid_amount_ugx is null or p_paid_amount_ugx < v_topup.amount_ugx then
    update public.diamond_topups
    set status = 'failed',
        updated_at = now(),
        metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object(
          'failure_reason', 'amount_mismatch',
          'paid_amount_ugx', p_paid_amount_ugx,
          'payload_hash', p_payload_hash
        )
    where id = v_topup.id;

    insert into public.audit_logs (
      actor_user_id, action, entity_type, entity_id, severity, metadata
    ) values (
      v_topup.user_id,
      'diamond_topup_amount_mismatch',
      'diamond_topups',
      v_topup.id::text,
      'warn',
      jsonb_build_object(
        'expected_ugx', v_topup.amount_ugx,
        'paid_ugx', p_paid_amount_ugx,
        'provider', p_provider,
        'provider_transaction_id', p_provider_transaction_id
      )
    );

    return jsonb_build_object('ok', false, 'error', 'amount_mismatch');
  end if;

  if p_diamonds_credited is not null and p_diamonds_credited <> v_topup.diamonds_credited then
    return jsonb_build_object('ok', false, 'error', 'diamonds_mismatch');
  end if;

  if exists (
    select 1 from public.diamond_topups dt
    where dt.provider = p_provider
      and dt.provider_transaction_id = p_provider_transaction_id
      and dt.id <> v_topup.id
  ) then
    raise exception 'provider_transaction_reused';
  end if;

  insert into public.diamond_wallets (user_id, balance, updated_at)
  values (v_topup.user_id, v_topup.diamonds_credited, now())
  on conflict (user_id)
  do update set
    balance = public.diamond_wallets.balance + excluded.balance,
    updated_at = now()
  returning balance into v_balance;

  update public.diamond_topups
  set status = 'completed',
      provider = coalesce(provider, p_provider),
      provider_transaction_id = p_provider_transaction_id,
      verified_at = now(),
      updated_at = now(),
      metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object(
        'payload_hash', p_payload_hash,
        'verified_amount_ugx', p_paid_amount_ugx
      )
  where id = v_topup.id
  returning * into v_topup;

  insert into public.audit_logs (
    actor_user_id, action, entity_type, entity_id, severity, metadata
  ) values (
    v_topup.user_id,
    'diamond_topup_credited',
    'diamond_topups',
    v_topup.id::text,
    'info',
    jsonb_build_object(
      'provider', p_provider,
      'provider_transaction_id', p_provider_transaction_id,
      'amount_ugx', v_topup.amount_ugx,
      'diamonds_credited', v_topup.diamonds_credited,
      'balance', v_balance
    )
  );

  return jsonb_build_object(
    'ok', true,
    'already_processed', false,
    'topup_id', v_topup.id,
    'status', v_topup.status,
    'diamonds_credited', v_topup.diamonds_credited,
    'balance', v_balance
  );
end;
$$;

-- Atomically verify + credit a legacy token purchase exactly once.
create or replace function public.credit_token_payment(
  p_transaction_id text,
  p_user_id uuid,
  p_amount numeric,
  p_tokens integer,
  p_phone_number text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing public.payment_logs%rowtype;
  v_balance bigint;
begin
  if p_transaction_id is null or length(trim(p_transaction_id)) = 0
     or p_user_id is null or p_amount is null or p_amount <= 0
     or p_tokens is null or p_tokens <= 0 then
    raise exception 'invalid_token_payment_arguments';
  end if;

  perform pg_advisory_xact_lock(hashtext('credit_token_payment:' || p_transaction_id));

  select * into v_existing
  from public.payment_logs
  where transaction_id = p_transaction_id
  limit 1;
  if found then
    return jsonb_build_object(
      'ok', true,
      'already_processed', true,
      'transaction_id', p_transaction_id
    );
  end if;

  update public.wallets
  set balance = balance + p_tokens, updated_at = now()
  where user_id = p_user_id and wallet_type = 'tokens'
  returning balance into v_balance;

  if not found then
    insert into public.wallets (user_id, wallet_type, balance, updated_at)
    values (p_user_id, 'tokens', p_tokens, now())
    on conflict (user_id, wallet_type)
    do update set
      balance = public.wallets.balance + excluded.balance,
      updated_at = now()
    returning balance into v_balance;
  end if;

  insert into public.payment_logs (
    transaction_id, user_id, amount, status, phone_number
  ) values (
    p_transaction_id, p_user_id, p_amount, 'Success', p_phone_number
  );

  insert into public.audit_logs (
    actor_user_id, action, entity_type, entity_id, severity, metadata
  ) values (
    p_user_id,
    'token_payment_credited',
    'payment_logs',
    p_transaction_id,
    'info',
    jsonb_build_object('amount_ugx', p_amount, 'tokens_credited', p_tokens, 'balance', v_balance)
  );

  return jsonb_build_object(
    'ok', true,
    'already_processed', false,
    'transaction_id', p_transaction_id,
    'tokens_credited', p_tokens,
    'balance', v_balance
  );
end;
$$;

-- Group pending creator earnings into a payout batch assigned to the platform
-- settlement destination. Admin/backend use only.
create or replace function public.create_payout_batch(
  p_provider text default 'mtn_momo',
  p_entry_ids uuid[] default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_phone text;
  v_batch public.payout_batches%rowtype;
  v_count integer;
  v_gross bigint;
  v_creator bigint;
  v_platform bigint;
begin
  select phone into v_phone
  from public.platform_settlement_accounts
  where is_default = true
  order by created_at
  limit 1;
  if v_phone is null then
    raise exception 'settlement_destination_missing';
  end if;

  perform pg_advisory_xact_lock(hashtext('payout_batch'));

  insert into public.payout_batches (provider, settlement_phone, status)
  values (coalesce(nullif(trim(p_provider), ''), 'mtn_momo'), v_phone, 'pending')
  returning * into v_batch;

  with picked as (
    update public.earnings_ledger el
    set payout_status = 'batched',
        payout_batch_id = v_batch.id,
        updated_at = now()
    where el.payout_status = 'pending'
      and (p_entry_ids is null or el.id = any(p_entry_ids))
    returning el.gross_diamonds, el.creator_diamonds, el.platform_diamonds
  )
  select count(*), coalesce(sum(gross_diamonds), 0),
         coalesce(sum(creator_diamonds), 0), coalesce(sum(platform_diamonds), 0)
  into v_count, v_gross, v_creator, v_platform
  from picked;

  if coalesce(v_count, 0) = 0 then
    delete from public.payout_batches where id = v_batch.id;
    return jsonb_build_object('ok', true, 'batch_id', null, 'entry_count', 0);
  end if;

  update public.payout_batches
  set entry_count = v_count,
      total_gross_diamonds = v_gross,
      total_creator_diamonds = v_creator,
      total_platform_diamonds = v_platform,
      updated_at = now()
  where id = v_batch.id
  returning * into v_batch;

  insert into public.audit_logs (
    action, entity_type, entity_id, severity, metadata
  ) values (
    'payout_batch_created',
    'payout_batches',
    v_batch.id::text,
    'info',
    jsonb_build_object(
      'provider', v_batch.provider,
      'entry_count', v_count,
      'total_gross_diamonds', v_gross,
      'total_creator_diamonds', v_creator,
      'total_platform_diamonds', v_platform
    )
  );

  return jsonb_build_object(
    'ok', true,
    'batch_id', v_batch.id,
    'status', v_batch.status,
    'entry_count', v_count,
    'total_gross_diamonds', v_gross,
    'total_creator_diamonds', v_creator,
    'total_platform_diamonds', v_platform
  );
end;
$$;

create or replace function public.update_payout_batch_status(
  p_batch_id uuid,
  p_status text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_batch public.payout_batches%rowtype;
begin
  if p_batch_id is null or p_status is null
     or p_status not in ('processing', 'paid', 'failed', 'cancelled') then
    raise exception 'invalid_payout_batch_update';
  end if;

  select * into v_batch
  from public.payout_batches
  where id = p_batch_id
  for update;
  if not found then
    raise exception 'payout_batch_not_found';
  end if;

  if v_batch.status = 'paid' and p_status <> 'paid' then
    raise exception 'payout_batch_already_paid';
  end if;

  update public.payout_batches
  set status = p_status,
      paid_at = case when p_status = 'paid' then coalesce(paid_at, now()) else paid_at end,
      updated_at = now()
  where id = p_batch_id
  returning * into v_batch;

  if p_status = 'paid' then
    update public.earnings_ledger
    set payout_status = 'paid', updated_at = now()
    where payout_batch_id = p_batch_id;
  elsif p_status in ('failed', 'cancelled') then
    update public.earnings_ledger
    set payout_status = 'pending',
        payout_batch_id = null,
        updated_at = now()
    where payout_batch_id = p_batch_id;
  end if;

  insert into public.audit_logs (
    action, entity_type, entity_id, severity, metadata
  ) values (
    'payout_batch_status_updated',
    'payout_batches',
    v_batch.id::text,
    case when p_status in ('failed', 'cancelled') then 'warn' else 'info' end,
    jsonb_build_object('status', p_status)
  );

  return jsonb_build_object(
    'ok', true,
    'batch_id', v_batch.id,
    'status', v_batch.status,
    'entry_count', v_batch.entry_count,
    'total_creator_diamonds', v_batch.total_creator_diamonds,
    'total_platform_diamonds', v_batch.total_platform_diamonds
  );
end;
$$;

revoke all on function public.consume_rate_limit(text, integer, integer) from public;
revoke all on function public.settle_diamond_charge(uuid, uuid, text, uuid, integer, text) from public;
revoke all on function public.credit_diamond_topup(text, text, text, numeric, integer, text) from public;
revoke all on function public.credit_token_payment(text, uuid, numeric, integer, text) from public;
revoke all on function public.create_payout_batch(text, uuid[]) from public;
revoke all on function public.update_payout_batch_status(uuid, text) from public;
