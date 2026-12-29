-- People who haven't pledged are called guests now, so the permissions for them
-- are too: see_own_leads becomes see_own_guests, and so on. Nobody's access changes.
CREATE FUNCTION pg_temp.for_guests(old TEXT[]) RETURNS TEXT[] LANGUAGE sql AS $$
  SELECT COALESCE(array_agg(regexp_replace(tag, '_leads$', '_guests') ORDER BY place), '{}')
  FROM unnest(old) WITH ORDINALITY AS list(tag, place)
$$;

UPDATE "Role" SET "permissions" = pg_temp.for_guests("permissions")
WHERE array_to_string("permissions", ' ') LIKE '%\_leads%';

UPDATE "Membership" SET "extraPermissions" = pg_temp.for_guests("extraPermissions")
WHERE array_to_string("extraPermissions", ' ') LIKE '%\_leads%';

DROP FUNCTION pg_temp.for_guests(TEXT[]);
