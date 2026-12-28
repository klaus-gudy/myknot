-- The Treasurer sees everyone's people and payments, and records everyone's
-- payments. Only roles that are still exactly the default change: a Treasurer
-- role the owner changed stays as it is.
WITH old AS (
  SELECT ARRAY['view_event',
    'see_own_totals', 'see_own_leads', 'add_leads', 'edit_own_leads', 'delete_own_leads',
    'see_own_contributors', 'add_contributors', 'edit_own_contributors', 'delete_own_contributors',
    'share_pledge_link', 'see_own_payments', 'import_people', 'record_own_payments', 'void_own_payments',
    'manage_budget'] AS permissions
)
UPDATE "Role" AS r
SET "permissions" = r."permissions" || ARRAY['see_all_leads', 'see_all_contributors', 'see_all_payments', 'record_all_payments']
FROM old
WHERE r."name" = 'Treasurer' AND r."permissions" @> old.permissions AND r."permissions" <@ old.permissions;
