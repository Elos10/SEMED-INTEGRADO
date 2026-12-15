-- User-approved password-only access. Preserve corporate permissions, unit RLS and registered MFA factors.
DO $$ BEGIN
 UPDATE private.portal_security_settings SET mfa_required = false WHERE singleton = true;
 IF NOT FOUND THEN RAISE EXCEPTION 'Missing portal security configuration'; END IF;
END $$;
