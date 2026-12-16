export type RoleSlug =
  | "owner_admin"
  | "manager"
  | "social_media_executive"
  | "designer"
  | "video_editor"
  | "department_user";

export type Division = "media" | "marketing";

export type PriorityLevel = "low" | "normal" | "high" | "urgent";

export type ProjectStatus =
  | "planning"
  | "not_started"
  | "active"
  | "on_hold"
  | "completed"
  | "cancelled";

export type DepartmentRequestStatus =
  | "submitted"
  | "received"
  | "reviewing"
  | "approved"
  | "in_production"
  | "under_review"
  | "revision_required"
  | "delivered"
  | "rejected";

export interface Organization {
  id: string;
  name: string;
  slug: string;
  logo_url: string | null;
  timezone: string;
  settings: Record<string, unknown>;
}

export interface Role {
  id: string;
  organization_id: string;
  slug: RoleSlug;
  name: string;
  description: string | null;
  permissions: Record<string, boolean>;
}

export interface Department {
  id: string;
  organization_id: string;
  name: string;
  description: string | null;
  head_name: string | null;
  is_active: boolean;
}

export interface Profile {
  id: string;
  organization_id: string;
  role_id: string;
  department_id: string | null;
  full_name: string;
  email: string;
  avatar_url: string | null;
  phone: string | null;
  whatsapp_number: string | null;
  callmebot_apikey?: string | null;
  designation: string | null;
  weekly_capacity_hours: number;
  can_create_projects: boolean;
  can_assign_tasks: boolean;
  status: "invited" | "active" | "inactive";
  created_at: string;
  updated_at: string;
  role?: Role;
  department?: Department | null;
}

export interface TaskStatusRecord {
  id: string;
  organization_id: string;
  slug: string;
  name: string;
  color: string;
  sort_order: number;
  is_terminal: boolean;
  is_default: boolean;
  is_active: boolean;
}

export interface ProjectCategory {
  id: string;
  organization_id: string;
  name: string;
  color: string;
  sort_order: number;
  is_active: boolean;
}

export interface Project {
  id: string;
  organization_id: string;
  code: string;
  name: string;
  description: string | null;
  category_id: string | null;
  cover_image_path: string | null;
  owner_id: string | null;
  department_id: string | null;
  start_date: string | null;
  deadline: string | null;
  priority: PriorityLevel;
  status: ProjectStatus;
  division?: Division;
  source_request_id: string | null;
  archived_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  category?: ProjectCategory | null;
  owner?: Profile | null;
  department?: Department | null;
}

export interface TaskAssignee {
  id: string;
  task_id: string;
  user_id: string;
  is_watcher: boolean;
  is_completed: boolean;
  completed_at: string | null;
  assigned_by: string | null;
  assigned_at: string;
  profile?: Profile;
}

export interface Task {
  id: string;
  organization_id: string;
  task_number: string;
  project_id: string | null;
  title: string;
  description: string | null;
  category: string | null;
  division?: Division;
  priority: PriorityLevel;
  status_id: string;
  created_by: string | null;
  owner_id: string | null;
  start_date: string | null;
  due_date: string | null;
  estimated_hours: number;
  actual_hours: number;
  position: number;
  source_request_id: string | null;
  completed_at: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
  status?: TaskStatusRecord;
  project?: Project | null;
  owner?: Profile | null;
  assignees?: TaskAssignee[];
}

export interface DepartmentRequest {
  id: string;
  organization_id: string;
  request_number: string;
  title: string;
  department_id: string | null;
  department_name: string | null;
  requester_user_id: string | null;
  requester_name: string;
  requester_email: string;
  requester_phone: string | null;
  category: string;
  brief: string;
  required_content: string | null;
  reference_files: Array<{
    name: string;
    path: string;
    size: number;
    mime: string;
  }>;
  delivery_date: string;
  priority: PriorityLevel;
  additional_instructions: string | null;
  status: DepartmentRequestStatus;
  reviewed_by: string | null;
  review_notes: string | null;
  converted_project_id: string | null;
  converted_task_id: string | null;
  delivered_at: string | null;
  created_at: string;
  updated_at: string;
}

export type MediaVideoStage =
  | "recording"
  | "long_editing"
  | "censor_review"
  | "clipping_briefs"
  | "reel_production"
  | "ready_for_posting"
  | "published";

export type MediaClipStatus =
  | "brief_ready"
  | "editing"
  | "manager_review"
  | "revision_required"
  | "approved"
  | "ready_for_posting"
  | "published";

export interface MediaVideoClip {
  id: string;
  organization_id: string;
  video_id: string;
  clip_number: number;
  title: string;
  start_timestamp: string | null;
  end_timestamp: string | null;
  brief_notes: string | null;
  thumbnail_text: string | null;
  created_by: string | null;
  editor_id: string | null;
  designer_id: string | null;
  publisher_id: string | null;
  editor_task_id: string | null;
  designer_task_id: string | null;
  publisher_task_id: string | null;
  clip_status: MediaClipStatus;
  thumbnail_status: "pending" | "in_progress" | "approved";
  edited_reel_url: string | null;
  thumbnail_url: string | null;
  manager_approved_by: string | null;
  manager_approved_at: string | null;
  manager_feedback: string | null;
  posted_platform: string | null;
  posted_url: string | null;
  posted_at: string | null;
  post_caption?: string | null;
  created_at: string;
  updated_at: string;
}

export interface MediaVideo {
  id: string;
  organization_id: string;
  video_code: string;
  project_id: string | null;
  title: string;
  video_type: string;
  speaker_name: string | null;
  recording_date: string | null;
  stage: MediaVideoStage;
  cameraman_id: string | null;
  video_quality: string | null;
  audio_quality: string | null;
  footage_location: string | null;
  footage_editor_id: string | null;
  handover_date?: string | null;
  recording_notes: string | null;
  long_editor_id: string | null;
  edited_video_url: string | null;
  long_edit_completed_at: string | null;
  long_edit_brief?: string | null;
  long_edit_due_date?: string | null;
  long_thumbnail_designer_id?: string | null;
  long_thumbnail_url?: string | null;
  long_thumbnail_status?: "pending" | "in_progress" | "approved";
  long_thumbnail_text?: string | null;
  long_thumbnail_brief?: string | null;
  long_thumbnail_due_date?: string | null;
  censor_required: boolean;
  censor_reviewer_id: string | null;
  censor_status: "not_needed" | "pending" | "approved" | "revision_required";
  censor_notes: string | null;
  censored_at: string | null;
  clipper_id: string | null;
  publisher_id: string | null;
  long_publisher_task_id?: string | null;
  post_caption?: string | null;
  final_published_url: string | null;
  published_at: string | null;
  created_by: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
  clips?: MediaVideoClip[];
}
