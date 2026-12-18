-- OrderBook · Tanggal Selesai (done_date)
-- Tanggal selesai yang DIAKUI untuk laporan (pendapatan, Dashboard, MoneyOut), bisa diatur pengguna
-- saat mencatat order lama. completed_at tetap mencatat waktu asli status diubah ke "Sudah Selesai"
-- dan tetap dipakai untuk batas waktu pemulihan dari Riwayat (tidak bisa diakali dengan mundur tanggal).
-- Jalankan sekali di Supabase → SQL Editor project OrderBook. Aman dijalankan ulang.

alter table public.orders
  add column if not exists done_date date;

-- Penjaga: hanya order "Sudah Selesai" yang boleh punya done_date, dan tidak boleh di masa depan.
-- Nama trigger diawali "orders_zz" supaya berjalan SETELAH orders_bi / orders_bu (urutan abjad).
create or replace function public.orders_done_date_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.status <> 'selesai' then
    new.done_date := null;
  elsif new.done_date is not null
        and new.done_date > (now() at time zone 'Asia/Jakarta')::date then
    raise exception 'DONE_DATE_FUTURE: tanggal selesai tidak boleh setelah hari ini'
      using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists orders_zz_done_date on public.orders;
create trigger orders_zz_done_date before insert or update on public.orders
  for each row execute function public.orders_done_date_guard();

create index if not exists orders_user_done_date_idx on public.orders (user_id, done_date desc) where done_date is not null;

notify pgrst, 'reload schema';
