-- Each permission gets one name, the same in the code, on screen and here.
-- Nobody gains or loses one. A name that isn't in the list stops the migration.
CREATE FUNCTION pg_temp.permission_tag(old TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
DECLARE
  tag TEXT := CASE old
    WHEN 'event.view' THEN 'view_event'
    WHEN 'event.settings' THEN 'manage_event'
    WHEN 'members.invite' THEN 'invite_members'
    WHEN 'members.manage' THEN 'manage_member_roles'
    WHEN 'roles.view' THEN 'view_roles'
    WHEN 'roles.manage' THEN 'manage_permission'
    WHEN 'tasks.manage' THEN 'manage_tasks'
    WHEN 'contributions.collect' THEN 'collect_contributions'
    WHEN 'contributions.view' THEN 'see_all_contributions'
    WHEN 'contributions.record' THEN 'handle_contribution'
    WHEN 'budget.manage' THEN 'manage_budget'
  END;
BEGIN
  IF tag IS NULL THEN
    RAISE EXCEPTION 'Unknown permission: %', old;
  END IF;
  RETURN tag;
END $$;

UPDATE "Role" SET "permissions" = ARRAY(
  SELECT pg_temp.permission_tag(p.name) FROM unnest("permissions") WITH ORDINALITY AS p(name, place) ORDER BY p.place
) WHERE cardinality("permissions") > 0;

UPDATE "Membership" SET "extraPermissions" = ARRAY(
  SELECT pg_temp.permission_tag(p.name) FROM unnest("extraPermissions") WITH ORDINALITY AS p(name, place) ORDER BY p.place
) WHERE cardinality("extraPermissions") > 0;

DROP FUNCTION pg_temp.permission_tag(TEXT);
