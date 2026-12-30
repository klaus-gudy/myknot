-- "Manage the budget" did nothing until now. It becomes four permissions, and
-- whoever had it, by role or personally, gets all four.
UPDATE "Role"
SET "permissions" = ARRAY(SELECT DISTINCT unnest("permissions" || ARRAY['see_budget', 'record_spending', 'void_spending']))
WHERE 'manage_budget' = ANY("permissions");

UPDATE "Membership"
SET "extraPermissions" = ARRAY(SELECT DISTINCT unnest("extraPermissions" || ARRAY['see_budget', 'record_spending', 'void_spending']))
WHERE 'manage_budget' = ANY("extraPermissions");
