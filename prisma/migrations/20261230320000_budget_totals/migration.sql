-- The budget's totals move to the dashboard, with their own permission. Whoever
-- saw them on the Budget page, by role or personally, keeps seeing them.
UPDATE "Role"
SET "permissions" = "permissions" || ARRAY['see_budget_totals']
WHERE 'see_budget' = ANY("permissions") AND NOT 'see_budget_totals' = ANY("permissions");

UPDATE "Membership"
SET "extraPermissions" = "extraPermissions" || ARRAY['see_budget_totals']
WHERE 'see_budget' = ANY("extraPermissions") AND NOT 'see_budget_totals' = ANY("extraPermissions");
