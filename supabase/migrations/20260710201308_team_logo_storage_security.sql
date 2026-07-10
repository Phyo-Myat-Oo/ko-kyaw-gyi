-- Public buckets serve object URLs without a broad storage.objects SELECT
-- policy. Keeping the list private prevents object enumeration.
drop policy if exists team_logos_public_read on storage.objects;
