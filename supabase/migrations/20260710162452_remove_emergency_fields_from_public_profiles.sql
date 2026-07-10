alter table public.profiles
  drop column if exists emergency_contact_name,
  drop column if exists emergency_contact_phone;
