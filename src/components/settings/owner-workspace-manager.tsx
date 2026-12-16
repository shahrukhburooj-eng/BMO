"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Building2,
  Check,
  FolderKanban,
  ListChecks,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Shield,
  Sliders,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import type { Department, ProjectCategory, TaskStatusRecord } from "@/types/database";
import {
  DEFAULT_FORM_CONFIG,
  type FormFieldConfig,
  type WorkspaceFormConfig,
} from "@/lib/forms/form-config";
import { Badge, Button, Card, Input } from "@/components/ui/primitives";

type ManagerTab = "departments" | "categories" | "statuses" | "forms";
type FormTabKey = keyof WorkspaceFormConfig;

interface OwnerWorkspaceManagerProps {
  initialDepartments: Department[];
  initialCategories: ProjectCategory[];
  initialStatuses: TaskStatusRecord[];
  initialFormConfig: WorkspaceFormConfig;
}

export function OwnerWorkspaceManager({
  initialDepartments,
  initialCategories,
  initialStatuses,
  initialFormConfig,
}: OwnerWorkspaceManagerProps) {
  const router = useRouter();
  const [tab, setTab] = useState<ManagerTab>("departments");
  const [departments, setDepartments] = useState(initialDepartments);
  const [categories, setCategories] = useState(initialCategories);
  const [statuses, setStatuses] = useState(initialStatuses);
  const [formConfig, setFormConfig] = useState<WorkspaceFormConfig>(initialFormConfig);
  const [activeFormTab, setActiveFormTab] = useState<FormTabKey>("projectForm");

  const [newName, setNewName] = useState("");
  const [newColor, setNewColor] = useState("#6366f1");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [editingColor, setEditingColor] = useState("#6366f1");
  const [busy, setBusy] = useState(false);

  async function callApi(payload: Record<string, unknown>) {
    const res = await fetch("/api/settings/workspace", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      toast.error(data.error ?? "Action failed");
      return null;
    }
    return data;
  }

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    setBusy(true);
    try {
      if (tab === "departments") {
        const res = await callApi({ action: "add_department", name: newName.trim() });
        if (res?.item) {
          setDepartments((prev) => [...prev, res.item]);
          setNewName("");
          toast.success(`Added department "${res.item.name}"`);
          router.refresh();
        }
      } else if (tab === "categories") {
        const res = await callApi({
          action: "add_category",
          name: newName.trim(),
          color: newColor,
        });
        if (res?.item) {
          setCategories((prev) => [...prev, res.item]);
          setNewName("");
          toast.success(`Added category "${res.item.name}"`);
          router.refresh();
        }
      } else if (tab === "statuses") {
        const res = await callApi({
          action: "add_status",
          name: newName.trim(),
          color: newColor,
        });
        if (res?.item) {
          setStatuses((prev) => [...prev, res.item]);
          setNewName("");
          toast.success(`Added status "${res.item.name}"`);
          router.refresh();
        }
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveEdit(id: string) {
    if (!editingName.trim()) return;
    setBusy(true);
    try {
      if (tab === "departments") {
        const res = await callApi({
          action: "update_department",
          id,
          name: editingName.trim(),
        });
        if (res?.item) {
          setDepartments((prev) => prev.map((d) => (d.id === id ? res.item : d)));
          setEditingId(null);
          toast.success("Department updated");
          router.refresh();
        }
      } else if (tab === "categories") {
        const res = await callApi({
          action: "update_category",
          id,
          name: editingName.trim(),
          color: editingColor,
        });
        if (res?.item) {
          setCategories((prev) => prev.map((c) => (c.id === id ? res.item : c)));
          setEditingId(null);
          toast.success("Category updated");
          router.refresh();
        }
      } else if (tab === "statuses") {
        const res = await callApi({
          action: "update_status",
          id,
          name: editingName.trim(),
          color: editingColor,
        });
        if (res?.item) {
          setStatuses((prev) => prev.map((s) => (s.id === id ? res.item : s)));
          setEditingId(null);
          toast.success("Status updated");
          router.refresh();
        }
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(id: string, name: string) {
    if (!confirm(`Remove "${name}" from dropdowns? Existing records will stay safe.`)) return;
    setBusy(true);
    try {
      if (tab === "departments") {
        const res = await callApi({ action: "delete_department", id });
        if (res?.ok) {
          setDepartments((prev) => prev.filter((d) => d.id !== id));
          toast.success(`Removed "${name}"`);
          router.refresh();
        }
      } else if (tab === "categories") {
        const res = await callApi({ action: "delete_category", id });
        if (res?.ok) {
          setCategories((prev) => prev.filter((c) => c.id !== id));
          toast.success(`Removed "${name}"`);
          router.refresh();
        }
      } else if (tab === "statuses") {
        const res = await callApi({ action: "delete_status", id });
        if (res?.ok) {
          setStatuses((prev) => prev.filter((s) => s.id !== id));
          toast.success(`Removed "${name}"`);
          router.refresh();
        }
      }
    } finally {
      setBusy(false);
    }
  }

  function updateFormField(
    formKey: FormTabKey,
    fieldKey: string,
    patch: Partial<FormFieldConfig>
  ) {
    setFormConfig((prev) => ({
      ...prev,
      [formKey]: prev[formKey].map((f) =>
        f.key === fieldKey
          ? {
              ...f,
              ...patch,
              // If hidden, it cannot be required
              ...(patch.visible === false ? { required: false } : {}),
              // If marked required, ensure visible
              ...(patch.required === true ? { visible: true } : {}),
            }
          : f
      ),
    }));
  }

  async function handleSaveFormConfig() {
    setBusy(true);
    try {
      const res = await callApi({ action: "save_form_config", formConfig });
      if (res?.ok) {
        toast.success("Form fields & requirements saved!");
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  const currentItems =
    tab === "departments"
      ? departments.map((d) => ({ id: d.id, name: d.name, color: null as string | null, locked: false }))
      : tab === "categories"
      ? categories.map((c) => ({ id: c.id, name: c.name, color: c.color ?? "#6366f1", locked: false }))
      : statuses.map((s) => ({
          id: s.id,
          name: s.name,
          color: s.color ?? "#6366f1",
          locked: Boolean(s.is_default || s.is_terminal),
        }));

  return (
    <Card className="p-6 space-y-5 border-indigo-200/80 dark:border-indigo-900/60">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-indigo-600" />
            <h2 className="text-base font-semibold">
              Workspace Forms &amp; Dropdowns Manager
            </h2>
            <Badge className="bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
              Owner Only
            </Badge>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Add, edit, or delete Departments, Project Categories, Task Statuses, and customize every form&apos;s fields and requirements.
          </p>
        </div>
      </div>

      {/* Clean 4-Tab Bar */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-3 dark:border-slate-800">
        {[
          { key: "departments" as const, label: `Departments (${departments.length})`, icon: Building2 },
          { key: "categories" as const, label: `Project Categories (${categories.length})`, icon: FolderKanban },
          { key: "statuses" as const, label: `Task Statuses (${statuses.length})`, icon: ListChecks },
          { key: "forms" as const, label: "Form Fields & Requirements", icon: Sliders },
        ].map((t) => {
          const Icon = t.icon;
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => {
                setTab(t.key);
                setEditingId(null);
                setNewName("");
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                active
                  ? "bg-indigo-600 text-white shadow-xs"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Tabs 1-3: Departments / Categories / Statuses */}
      {tab !== "forms" && (
        <div className="space-y-4">
          <form onSubmit={handleAdd} className="flex flex-wrap items-center gap-2">
            <Input
              className="flex-1 min-w-[200px]"
              placeholder={
                tab === "departments"
                  ? "Add new department (e.g. Female Wing, HR, Finance)..."
                  : tab === "categories"
                  ? "Add new project category (e.g. Ramadan Campaign, Podcast)..."
                  : "Add new task status (e.g. Ready to Post, Client Approval)..."
              }
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
            {tab !== "departments" && (
              <input
                type="color"
                value={newColor}
                onChange={(e) => setNewColor(e.target.value)}
                title="Pick badge color"
                className="h-9 w-11 cursor-pointer rounded-lg border border-slate-200 bg-white p-1 dark:border-slate-700 dark:bg-slate-900"
              />
            )}
            <Button type="submit" size="sm" disabled={busy || !newName.trim()}>
              <Plus className="h-4 w-4" /> Add
            </Button>
          </form>

          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
            {currentItems.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm"
              >
                {editingId === item.id ? (
                  <div className="flex flex-1 items-center gap-2">
                    <Input
                      value={editingName}
                      onChange={(e) => setEditingName(e.target.value)}
                      className="h-8 flex-1 text-sm"
                      autoFocus
                    />
                    {item.color && (
                      <input
                        type="color"
                        value={editingColor}
                        onChange={(e) => setEditingColor(e.target.value)}
                        className="h-8 w-10 cursor-pointer rounded border border-slate-200 p-0.5"
                      />
                    )}
                    <Button
                      size="sm"
                      disabled={busy}
                      onClick={() => handleSaveEdit(item.id)}
                    >
                      <Check className="h-3.5 w-3.5" /> Save
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setEditingId(null)}
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center gap-2.5">
                      {item.color && (
                        <span
                          className="h-3 w-3 rounded-full shrink-0"
                          style={{ backgroundColor: item.color }}
                        />
                      )}
                      <span className="font-medium text-slate-800 dark:text-slate-100">
                        {item.name}
                      </span>
                      {item.locked && (
                        <Badge className="bg-slate-100 text-slate-500 text-[10px]">
                          Core
                        </Badge>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(item.id);
                          setEditingName(item.name);
                          setEditingColor(item.color ?? "#6366f1");
                        }}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-indigo-600 dark:hover:bg-slate-800"
                        title="Edit"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      {!item.locked && (
                        <button
                          type="button"
                          onClick={() => handleDelete(item.id, item.name)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                          title="Delete"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 4: Form Fields & Requirements Editor */}
      {tab === "forms" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {[
                { key: "projectForm" as const, label: "Create Project Form" },
                { key: "taskForm" as const, label: "Create Task Form" },
                { key: "requestForm" as const, label: "Department Request Form" },
              ].map((ft) => (
                <button
                  key={ft.key}
                  type="button"
                  onClick={() => setActiveFormTab(ft.key)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                    activeFormTab === ft.key
                      ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900"
                      : "border border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                  }`}
                >
                  {ft.label}
                </button>
              ))}
            </div>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setFormConfig(DEFAULT_FORM_CONFIG)}
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset Defaults
            </Button>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500 dark:bg-slate-900">
                <tr>
                  <th className="px-3.5 py-2.5">Field Label (Editable)</th>
                  <th className="px-3.5 py-2.5 text-center">Visible</th>
                  <th className="px-3.5 py-2.5 text-center">Required</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {formConfig[activeFormTab].map((field) => (
                  <tr key={field.key} className="bg-white dark:bg-slate-950/40">
                    <td className="px-3.5 py-2">
                      <Input
                        value={field.label}
                        onChange={(e) =>
                          updateFormField(activeFormTab, field.key, {
                            label: e.target.value,
                          })
                        }
                        className="h-8 text-xs"
                      />
                    </td>
                    <td className="px-3.5 py-2 text-center">
                      <input
                        type="checkbox"
                        checked={field.visible}
                        disabled={Boolean(field.lockedRequired)}
                        onChange={(e) =>
                          updateFormField(activeFormTab, field.key, {
                            visible: e.target.checked,
                          })
                        }
                        className="h-4 w-4 rounded border-slate-300 text-indigo-600 disabled:opacity-50"
                      />
                    </td>
                    <td className="px-3.5 py-2 text-center">
                      <input
                        type="checkbox"
                        checked={field.required}
                        disabled={Boolean(field.lockedRequired) || !field.visible}
                        onChange={(e) =>
                          updateFormField(activeFormTab, field.key, {
                            required: e.target.checked,
                          })
                        }
                        className="h-4 w-4 rounded border-slate-300 text-indigo-600 disabled:opacity-50"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex justify-end">
            <Button type="button" disabled={busy} onClick={handleSaveFormConfig}>
              <Save className="h-4 w-4" />
              {busy ? "Saving..." : "Save Form Requirements"}
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}
