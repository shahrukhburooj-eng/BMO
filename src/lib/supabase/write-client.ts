import { createAdminClient } from "@/lib/supabase/admin";
import { hasServiceRoleKey } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

/**
 * Returns the service-role client for authenticated, server-validated mutations
 * (after getCurrentProfile() + RBAC + organization_id checks have passed).
 * Falls back to the cookie-scoped client if service role key is not set.
 */
export async function getWriteClient() {
  if (hasServiceRoleKey()) {
    return createAdminClient();
  }
  return createClient();
}
