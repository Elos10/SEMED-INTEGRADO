-- The API's trusted service client must resolve the private pre-request hook.
-- This grants no table privileges and no additional function EXECUTE rights.
grant usage on schema private to service_role;
