-- Run only after verifying RLS is enabled and the users UPDATE policies restrict
-- ordinary authenticated users to their own row. Does not change any records.
grant update (full_name, contact_number, address)
on public.users
to authenticated;
