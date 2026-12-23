-- Creator economy RLS hardening.
-- Apply this migration so locked replay media URLs, booking notes, payout
-- numbers and top-up records cannot be read directly with the public anon key.
-- The app's creator APIs use the service role after explicit server-side
-- authorization, so no client write policies are needed here.
--
-- Wallet and earnings tables are intentionally left for a separate review:
-- spend_diamonds_with_split() writes to them and should be inspected before
-- row level security is enabled there.

alter table public.creators enable row level security;
alter table public.creator_replays enable row level security;
alter table public.creator_bookings enable row level security;
alter table public.payout_requests enable row level security;
alter table public.diamond_topups enable row level security;

drop policy if exists "creators: read own" on public.creators;
create policy "creators: read own"
on public.creators for select
to authenticated
using (user_id = auth.uid() or id = auth.uid());

drop policy if exists "creators: update own" on public.creators;
create policy "creators: update own"
on public.creators for update
to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

drop policy if exists "creator_replays: read own" on public.creator_replays;
create policy "creator_replays: read own"
on public.creator_replays for select
to authenticated
using (
  creator_id in (
    select id from public.creators
    where user_id = auth.uid() or id = auth.uid()
  )
);

drop policy if exists "creator_bookings: read own" on public.creator_bookings;
create policy "creator_bookings: read own"
on public.creator_bookings for select
to authenticated
using (
  requester_id = auth.uid()
  or creator_id in (
    select id from public.creators
    where user_id = auth.uid() or id = auth.uid()
  )
);

drop policy if exists "payout_requests: read own" on public.payout_requests;
create policy "payout_requests: read own"
on public.payout_requests for select
to authenticated
using (host_id = auth.uid());

drop policy if exists "diamond_topups: read own" on public.diamond_topups;
create policy "diamond_topups: read own"
on public.diamond_topups for select
to authenticated
using (user_id = auth.uid());
