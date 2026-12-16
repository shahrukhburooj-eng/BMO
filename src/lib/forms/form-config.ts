export interface FormFieldConfig {
  key: string;
  label: string;
  visible: boolean;
  required: boolean;
  lockedRequired?: boolean; // e.g. Project Name / Task Title always required
}

export interface WorkspaceFormConfig {
  projectForm: FormFieldConfig[];
  taskForm: FormFieldConfig[];
  requestForm: FormFieldConfig[];
}

export const DEFAULT_FORM_CONFIG: WorkspaceFormConfig = {
  projectForm: [
    { key: "name", label: "Project Name", visible: true, required: true, lockedRequired: true },
    { key: "description", label: "Description", visible: true, required: false },
    { key: "division", label: "Division", visible: true, required: true },
    { key: "category", label: "Category", visible: true, required: false },
    { key: "department", label: "Requesting Department", visible: true, required: false },
    { key: "owner", label: "Project Owner", visible: true, required: false },
    { key: "priority", label: "Priority", visible: true, required: false },
    { key: "status", label: "Status", visible: true, required: false },
    { key: "startDate", label: "Start Date", visible: true, required: false },
    { key: "deadline", label: "Deadline", visible: true, required: false },
    { key: "members", label: "Project Members", visible: true, required: false },
  ],
  taskForm: [
    { key: "title", label: "Task Title", visible: true, required: true, lockedRequired: true },
    { key: "description", label: "Description", visible: true, required: false },
    { key: "division", label: "Division", visible: true, required: true },
    { key: "project", label: "Project", visible: true, required: false },
    { key: "category", label: "Category", visible: true, required: false },
    { key: "priority", label: "Priority", visible: true, required: false },
    { key: "startDate", label: "Start Date", visible: true, required: false },
    { key: "dueDate", label: "Due Date", visible: true, required: false },
    { key: "estimatedHours", label: "Estimated Hours", visible: true, required: false },
    { key: "assignees", label: "Assignees", visible: true, required: false },
  ],
  requestForm: [
    { key: "title", label: "Request Title", visible: true, required: true, lockedRequired: true },
    { key: "department", label: "Requesting Department", visible: true, required: true },
    { key: "category", label: "Request Category", visible: true, required: true },
    { key: "priority", label: "Priority", visible: true, required: false },
    { key: "deliveryDate", label: "Required Delivery Date", visible: true, required: true },
    { key: "brief", label: "Detailed Brief", visible: true, required: true },
    { key: "requiredContent", label: "Required Content / Text", visible: true, required: false },
    { key: "additionalInstructions", label: "Additional Instructions", visible: true, required: false },
  ],
};

function mergeFields(
  defaults: FormFieldConfig[],
  saved?: FormFieldConfig[]
): FormFieldConfig[] {
  if (!Array.isArray(saved) || saved.length === 0) return defaults;
  return defaults.map((def) => {
    const match = saved.find((s) => s.key === def.key);
    if (!match) return def;
    return {
      ...def,
      label: match.label?.trim() || def.label,
      visible: def.lockedRequired ? true : Boolean(match.visible),
      required: def.lockedRequired ? true : Boolean(match.required),
    };
  });
}

export function resolveFormConfig(
  orgSettings?: Record<string, unknown> | null
): WorkspaceFormConfig {
  const saved = (orgSettings?.formConfig ?? null) as Partial<WorkspaceFormConfig> | null;
  return {
    projectForm: mergeFields(DEFAULT_FORM_CONFIG.projectForm, saved?.projectForm),
    taskForm: mergeFields(DEFAULT_FORM_CONFIG.taskForm, saved?.taskForm),
    requestForm: mergeFields(DEFAULT_FORM_CONFIG.requestForm, saved?.requestForm),
  };
}

export function getFieldRule(
  fields: FormFieldConfig[] | undefined,
  key: string,
  fallbackLabel: string
): { label: string; visible: boolean; required: boolean } {
  const found = fields?.find((f) => f.key === key);
  if (!found) return { label: fallbackLabel, visible: true, required: false };
  return { label: found.label, visible: found.visible, required: found.required };
}
