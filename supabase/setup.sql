-- Christmas tree: drawings travel from the phones to the big screen through this table.
create table if not exists public.baubles (
  id bigint generated always as identity primary key,
  key uuid not null unique,
  topic text not null check (topic ~ '^riyo-[a-z0-9]{6,24}$'),
  img text not null check (length(img) <= 600000 and img ~ '^data:image/png;base64,[A-Za-z0-9+/]+=*$'),
  name text not null default '' check (length(name) <= 24),
  color text not null check (color in ('orange', 'white', 'black', 'grey')),
  guest text not null default '' check (length(guest) <= 24),
  created_at timestamptz not null default now()
);
create index if not exists baubles_topic_time on public.baubles (topic, created_at);

-- Nobody reads or writes the table directly; only the three functions below.
alter table public.baubles enable row level security;
revoke all on public.baubles from anon, authenticated;

-- Phone: hang a drawing. Sending the same one twice (retry) stores it once.
create or replace function public.send_bauble(p_key uuid, p_topic text, p_img text, p_name text, p_color text, p_guest text)
returns void language sql security definer set search_path = '' as $$
  insert into public.baubles (key, topic, img, name, color, guest)
  values (p_key, p_topic, p_img, left(coalesce(p_name, ''), 24), p_color, left(coalesce(p_guest, ''), 24))
  on conflict (key) do nothing;
$$;

-- Big screen: which drawings arrived for my QR code in the last 12 hours?
create or replace function public.list_baubles(p_topic text)
returns setof bigint language sql stable security definer set search_path = '' as $$
  select id from public.baubles
  where topic = p_topic and created_at > now() - interval '12 hours'
  order by id limit 1000;
$$;

-- Big screen: fetch one of them.
create or replace function public.get_bauble(p_topic text, p_id bigint)
returns table (img text, name text, color text, guest text) language sql stable security definer set search_path = '' as $$
  select b.img, b.name, b.color, b.guest from public.baubles b where b.id = p_id and b.topic = p_topic;
$$;

revoke all on function public.send_bauble(uuid, text, text, text, text, text), public.list_baubles(text), public.get_bauble(text, bigint) from public;
grant execute on function public.send_bauble(uuid, text, text, text, text, text), public.list_baubles(text), public.get_bauble(text, bigint) to anon;
notify pgrst, 'reload schema';
