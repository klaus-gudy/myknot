-- Permissions become smaller, one set for each module, and every default role
-- starts with its own data only.
--
-- Roles that are still exactly the old default get the new default. Changed
-- roles and permissions given to one person keep what they allowed. A name that
-- isn't in the list stops the migration.
CREATE FUNCTION pg_temp.smaller(old TEXT) RETURNS TEXT[] LANGUAGE plpgsql AS $$
DECLARE
  own TEXT[] := ARRAY['see_own_totals', 'see_own_leads', 'see_own_contributors', 'see_own_payments'];
  own_people TEXT[] := own || ARRAY[
    'add_leads', 'edit_own_leads', 'delete_own_leads',
    'add_contributors', 'edit_own_contributors', 'delete_own_contributors', 'import_people'];
  everyone TEXT[] := own || ARRAY[
    'see_all_totals', 'see_member_totals', 'see_all_leads', 'see_all_contributors', 'see_all_payments'];
  tags TEXT[] := CASE old
    -- Every member could see the others, with their phone numbers.
    WHEN 'view_event' THEN ARRAY['view_event', 'see_members', 'see_member_phones']
    WHEN 'manage_event' THEN ARRAY['manage_event']
    WHEN 'invite_members' THEN ARRAY['invite_members', 'see_all_invitations', 'cancel_all_invitations']
    WHEN 'manage_member_roles' THEN ARRAY['manage_member_roles', 'see_members']
    WHEN 'view_roles' THEN ARRAY['view_roles']
    WHEN 'manage_permission' THEN ARRAY[
      'manage_permission', 'give_extra_permissions', 'create_roles', 'rename_roles', 'delete_roles',
      'view_roles', 'see_members']
    WHEN 'manage_tasks' THEN ARRAY['manage_tasks']
    WHEN 'manage_budget' THEN ARRAY['manage_budget']
    WHEN 'collect_contributions' THEN own_people || ARRAY['share_pledge_link']
    WHEN 'see_all_contributions' THEN everyone
    WHEN 'handle_contribution' THEN everyone || own_people || ARRAY[
      'edit_all_leads', 'delete_all_leads', 'move_leads',
      'edit_all_contributors', 'delete_all_contributors', 'move_contributors',
      'record_own_payments', 'record_all_payments', 'void_own_payments', 'void_all_payments']
  END;
BEGIN
  IF tags IS NULL THEN
    RAISE EXCEPTION 'Unknown permission: %', old;
  END IF;
  RETURN tags;
END $$;

CREATE FUNCTION pg_temp.all_smaller(old TEXT[]) RETURNS TEXT[] LANGUAGE sql AS $$
  SELECT COALESCE(array_agg(DISTINCT tag ORDER BY tag), '{}')
  FROM unnest(old) AS name, unnest(pg_temp.smaller(name)) AS tag
$$;

CREATE TEMP TABLE default_role (name TEXT, before TEXT[], after TEXT[]);
INSERT INTO default_role VALUES
  ('Chairperson',
    ARRAY['view_event', 'manage_event', 'invite_members', 'manage_member_roles', 'view_roles', 'manage_permission',
      'manage_tasks', 'collect_contributions', 'see_all_contributions', 'handle_contribution', 'manage_budget'],
    ARRAY['view_event', 'manage_event',
      'see_own_totals', 'see_own_leads', 'add_leads', 'edit_own_leads', 'delete_own_leads',
      'see_own_contributors', 'add_contributors', 'edit_own_contributors', 'delete_own_contributors',
      'share_pledge_link', 'see_own_payments', 'import_people', 'record_own_payments', 'void_own_payments',
      'see_members', 'manage_member_roles', 'invite_members', 'view_roles', 'create_roles', 'rename_roles',
      'delete_roles', 'manage_permission', 'give_extra_permissions', 'manage_tasks', 'manage_budget']),
  ('Secretary',
    ARRAY['view_event', 'invite_members', 'manage_member_roles', 'manage_tasks'],
    ARRAY['view_event', 'see_members', 'manage_member_roles', 'invite_members', 'manage_tasks']),
  ('Treasurer',
    ARRAY['view_event', 'collect_contributions', 'see_all_contributions', 'handle_contribution', 'manage_budget'],
    ARRAY['view_event',
      'see_own_totals', 'see_own_leads', 'add_leads', 'edit_own_leads', 'delete_own_leads',
      'see_own_contributors', 'add_contributors', 'edit_own_contributors', 'delete_own_contributors',
      'share_pledge_link', 'see_own_payments', 'import_people', 'record_own_payments', 'void_own_payments',
      'manage_budget']),
  ('Committee',
    ARRAY['view_event', 'manage_tasks', 'collect_contributions'],
    ARRAY['view_event',
      'see_own_totals', 'see_own_leads', 'add_leads', 'edit_own_leads', 'delete_own_leads',
      'see_own_contributors', 'add_contributors', 'edit_own_contributors', 'delete_own_contributors',
      'share_pledge_link', 'see_own_payments', 'import_people', 'manage_tasks']),
  ('Member', ARRAY['view_event'], ARRAY['view_event']);

-- One statement, so that no role is changed twice.
UPDATE "Role" AS r SET "permissions" = COALESCE(
  (SELECT d.after FROM default_role d
   WHERE d.name = r."name" AND d.before @> r."permissions" AND d.before <@ r."permissions"),
  pg_temp.all_smaller(r."permissions")
);

UPDATE "Membership" SET "extraPermissions" = pg_temp.all_smaller("extraPermissions")
WHERE cardinality("extraPermissions") > 0;

DROP TABLE default_role;
DROP FUNCTION pg_temp.all_smaller(TEXT[]);
DROP FUNCTION pg_temp.smaller(TEXT);
