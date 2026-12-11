import type { Profile, RoleSlug } from "@/types/database";

export type PermissionAction =
  | "manage_organization"
  | "invite_members"
  | "remove_members"
  | "create_project"
  | "edit_project"
  | "delete_project"
  | "create_task"
  | "assign_task"
  | "delete_task"
  | "approve_task"
  | "view_all_workspace"
  | "view_team_reports"
  | "export_reports"
  | "manage_department_requests"
  | "submit_department_request"
  | "manage_settings";

export function getRoleSlug(profile?: Profile | null): RoleSlug | null {
  return (profile?.role?.slug as RoleSlug | undefined) ?? null;
}

export function can(profile: Profile | null | undefined, action: PermissionAction): boolean {
  if (!profile || profile.status !== "active") return false;
  const role = getRoleSlug(profile);
  if (!role) return false;

  if (role === "owner_admin") return true;

  switch (action) {
    case "manage_organization":
    case "invite_members":
    case "remove_members":
    case "delete_project":
    case "delete_task":
    case "manage_settings":
      return false;

    case "create_project":
      return role === "manager" || (role === "social_media_executive" && profile.can_create_projects);

    case "edit_project":
    case "approve_task":
    case "view_all_workspace":
    case "view_team_reports":
    case "export_reports":
    case "manage_department_requests":
      return role === "manager";

    case "create_task":
    case "assign_task":
      return (
        role === "manager" ||
        role === "social_media_executive" ||
        profile.can_assign_tasks
      );

    case "submit_department_request":
      return role !== "designer" && role !== "video_editor";

    default:
      return false;
  }
}

export function isManagerOrAdmin(profile?: Profile | null): boolean {
  const role = getRoleSlug(profile);
  return role === "owner_admin" || role === "manager";
}

export function isDepartmentUser(profile?: Profile | null): boolean {
  return getRoleSlug(profile) === "department_user";
}
