"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Link2,
  MessageCircle,
  MessageSquare,
  Paperclip,
  Pencil,
  Play,
  Plus,
  Save,
  Send,
  Square,
  Trash2,
  Upload,
  UserPlus,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type { Profile, Project, TaskStatusRecord } from "@/types/database";
import { can, isManagerOrAdmin } from "@/lib/permissions/rbac";
import {
  Avatar,
  Badge,
  Button,
  Input,
  Select,
  Textarea,
} from "@/components/ui/primitives";
import {
  PRIORITY_STYLES,
  formatDate,
  formatDateTime,
  formatFileSize,
} from "@/lib/utils";
import {
  formatElapsed,
  getActiveTimer,
  setActiveTimer,
  subscribeActiveTimer,
  type ActiveTimer,
} from "@/lib/timer";

interface TaskDetailDrawerProps {
  taskId: string | null;
  onClose: () => void;
  onUpdated: () => void;
  currentUser: Profile;
  statuses: TaskStatusRecord[];
  teamMembers: Profile[];
  projects?: Project[];
}

// Instant client-side cache so reopening tasks feels 0ms while refreshing silently
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const taskDetailCache = new Map<string, any>();

export function TaskDetailDrawer({
  taskId,
  onClose,
  onUpdated,
  currentUser,
  statuses,
  teamMembers,
  projects = [],
}: TaskDetailDrawerProps) {
  const [loading, setLoading] = useState(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [detail, setDetail] = useState<any>(() =>
    taskId ? taskDetailCache.get(taskId) ?? null : null
  );
  const [commentText, setCommentText] = useState("");
  const [newSubtask, setNewSubtask] = useState("");
  const [manualHours, setManualHours] = useState("");
  const [manualNotes, setManualNotes] = useState("");
  const [globalTimer, setGlobalTimer] = useState<ActiveTimer | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [addingLink, setAddingLink] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkLabel, setLinkLabel] = useState("");
  const [savingLink, setSavingLink] = useState(false);
  const [editingAssignees, setEditingAssignees] = useState(false);
  const [draftAssigneeIds, setDraftAssigneeIds] = useState<string[]>([]);
  const [editingTask, setEditingTask] = useState(false);
  const [editForm, setEditForm] = useState({
    title: "",
    description: "",
    category: "",
    start_date: "",
    due_date: "",
    estimated_hours: "0",
  });

  const fetchDetail = useCallback(async () => {
    if (!taskId) return;
    try {
      const res = await fetch(`/api/tasks/${taskId}`, { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        taskDetailCache.set(taskId, json);
        setDetail(json);
      }
    } finally {
      setLoading(false);
    }
  }, [taskId]);

  useEffect(() => {
    if (!taskId) return;
    let active = true;
    const cached = taskDetailCache.get(taskId);
    if (cached) {
      setDetail(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    fetch(`/api/tasks/${taskId}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (active && json) {
          taskDetailCache.set(taskId, json);
          setDetail(json);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [taskId]);

  // Supabase Realtime subscription for live comments on this task
  useEffect(() => {
    if (!taskId) return;
    const supabase = createClient();
    const channel = supabase
      .channel(`task-comments-${taskId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "task_comments",
          filter: `task_id=eq.${taskId}`,
        },
        () => {
          fetchDetail();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [taskId, fetchDetail]);

  useEffect(() => {
    const sync = (t: ActiveTimer | null) => {
      setGlobalTimer(t);
      setElapsedSec(
        t && t.taskId === taskId
          ? Math.max(0, Math.floor((Date.now() - t.startedAt) / 1000))
          : 0
      );
    };
    sync(getActiveTimer());
    return subscribeActiveTimer(sync);
  }, [taskId]);

  useEffect(() => {
    if (!globalTimer || globalTimer.taskId !== taskId) return;
    const interval = setInterval(() => {
      setElapsedSec(Math.max(0, Math.floor((Date.now() - globalTimer.startedAt) / 1000)));
    }, 1000);
    return () => clearInterval(interval);
  }, [globalTimer, taskId]);

  if (!taskId) return null;

  const isCurrentTask = detail?.task?.id === taskId;
  const task = isCurrentTask ? detail.task : null;
  const activeDetail = isCurrentTask ? detail : null;
  const isLoadingTask = !task || loading;
  const canManageTask = isManagerOrAdmin(currentUser);
  const isCreator = Boolean(task && task.created_by === currentUser.id);
  const isAssignedToTask = Boolean(
    task &&
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (task.assignees ?? []).some((a: any) => a.user_id === currentUser.id)
  );
  const canEditTask = Boolean(task && (canManageTask || isCreator));
  const canChangeStatus = Boolean(task && (canManageTask || isCreator || isAssignedToTask));
  const hasSocialMediaAssignee = Boolean(
    task &&
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (task.assignees ?? []).some((a: any) => {
        const member = teamMembers.find((m) => m.id === a.user_id);
        return member?.role?.slug === "social_media_executive";
      })
  );
  const canMarkCompleted =
    canManageTask ||
    currentUser.role?.slug === "social_media_executive" ||
    !hasSocialMediaAssignee;

  function startEditingTask() {
    if (!task) return;
    setEditForm({
      title: task.title ?? "",
      description: task.description ?? "",
      category: task.category ?? "",
      start_date: task.start_date ?? "",
      due_date: task.due_date ?? "",
      estimated_hours: String(task.estimated_hours ?? 0),
    });
    setEditingTask(true);
  }

  async function handleSaveTaskEdits(e: React.FormEvent) {
    e.preventDefault();
    if (!editForm.title.trim()) {
      toast.error("Task title cannot be empty");
      return;
    }
    await patchTask(
      {
        title: editForm.title.trim(),
        description: editForm.description.trim() || null,
        category: editForm.category.trim() || null,
        start_date: editForm.start_date || null,
        due_date: editForm.due_date || null,
        estimated_hours: Number(editForm.estimated_hours || 0),
      },
      "Task details updated"
    );
    setEditingTask(false);
  }

  async function patchTask(payload: Record<string, unknown>, successMsg?: string) {
    // Optimistically update local drawer state immediately so dropdowns & edits feel instant
    const previousDetail = detail;
    if (detail?.task && !payload.action) {
      setDetail((prev: typeof detail) =>
        prev?.task ? { ...prev, task: { ...prev.task, ...payload } } : prev
      );
    }
    if (successMsg) toast.success(successMsg);

    const res = await fetch(`/api/tasks/${taskId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      setDetail(previousDetail);
      toast.error(data.error ?? "Update failed");
      return;
    }

    // Refresh background list and full drawer data without blocking the user
    onUpdated();
    if (payload.action) {
      await fetchDetail();
    } else {
      fetchDetail();
    }
  }

  async function handleAddComment(e: React.FormEvent) {
    e.preventDefault();
    if (!commentText.trim()) return;
    // Detect @mentions by matching member first/full names
    const mentionedIds = teamMembers
      .filter((m) =>
        commentText.toLowerCase().includes(`@${m.full_name.split(" ")[0].toLowerCase()}`)
      )
      .map((m) => m.id);

    const res = await fetch(`/api/tasks/${taskId}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body: commentText, mentions: mentionedIds }),
    });
    if (!res.ok) {
      toast.error("Failed to post comment");
      return;
    }
    setCommentText("");
    toast.success("Comment posted");
    await fetchDetail();
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !taskId) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.set("file", file);
      fd.set("entityType", "task");
      fd.set("entityId", taskId);
      const res = await fetch("/api/files", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Upload failed");
        return;
      }
      toast.success(`Uploaded ${file.name}`);
      await fetchDetail();
      onUpdated();
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  async function handleAttachLink(e: React.FormEvent) {
    e.preventDefault();
    if (!taskId || !linkUrl.trim()) return;
    setSavingLink(true);
    try {
      const res = await fetch("/api/files", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entityType: "task",
          entityId: taskId,
          url: linkUrl.trim(),
          label: linkLabel.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Could not attach link");
        return;
      }
      toast.success("Link attached");
      setLinkUrl("");
      setLinkLabel("");
      setAddingLink(false);
      await fetchDetail();
      onUpdated();
    } finally {
      setSavingLink(false);
    }
  }

  async function handleDeleteAttachment(attId: string, fileName: string) {
    if (!confirm(`Delete "${fileName}"?`)) return;
    const prev = detail;
    setDetail((cur: typeof detail) =>
      cur
        ? {
            ...cur,
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            attachments: (cur.attachments ?? []).filter((a: any) => a.id !== attId),
          }
        : cur
    );
    const res = await fetch(
      `/api/files?id=${encodeURIComponent(attId)}&entityType=task`,
      { method: "DELETE" }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setDetail(prev);
      toast.error(data.error ?? "Could not delete attachment");
      return;
    }
    toast.success(`Deleted "${fileName}"`);
    onUpdated();
  }

  async function openSignedFile(path: string, downloadFileName?: string) {
    if (path.startsWith("http://") || path.startsWith("https://")) {
      window.open(path, "_blank", "noopener,noreferrer");
      return;
    }
    const qs = downloadFileName
      ? `path=${encodeURIComponent(path)}&download=${encodeURIComponent(downloadFileName)}`
      : `path=${encodeURIComponent(path)}`;
    const res = await fetch(`/api/files?${qs}`);
    const data = await res.json();
    if (!res.ok || !data.url) {
      toast.error(downloadFileName ? "Unable to download file" : "Unable to open file");
      return;
    }
    if (downloadFileName) {
      const a = document.createElement("a");
      a.href = data.url;
      a.download = downloadFileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } else {
      window.open(data.url, "_blank", "noopener,noreferrer");
    }
  }

  async function handleLogManualTime(e: React.FormEvent) {
    e.preventDefault();
    const hours = Number(manualHours);
    if (!hours || hours <= 0) {
      toast.error("Enter valid hours");
      return;
    }
    const res = await fetch("/api/time-entries", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        taskId,
        durationMinutes: Math.max(1, Math.round(hours * 60)),
        entryType: "manual",
        notes: manualNotes,
      }),
    });
    if (!res.ok) {
      toast.error("Could not log time");
      return;
    }
    setManualHours("");
    setManualNotes("");
    toast.success("Time logged");
    await fetchDetail();
    onUpdated();
  }

  function handleStartTimer() {
    if (!task) return;
    const existing = getActiveTimer();
    if (existing && existing.taskId !== task.id) {
      toast.error(
        `A timer is already running on ${existing.taskNumber}. Stop it from the top bar first.`
      );
      return;
    }
    setActiveTimer({
      taskId: task.id,
      taskNumber: task.task_number,
      taskTitle: task.title,
      startedAt: Date.now(),
    });
    toast.success(`Timer started on ${task.task_number} (stays active in top bar)`);
  }

  async function handleStopTimer() {
    if (!globalTimer || globalTimer.taskId !== taskId) return;
    const mins = Math.max(1, Math.round((Date.now() - globalTimer.startedAt) / 60000));
    const startedIso = new Date(globalTimer.startedAt).toISOString();
    setActiveTimer(null);
    setElapsedSec(0);

    const res = await fetch("/api/time-entries", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        taskId,
        durationMinutes: mins,
        entryType: "timer",
        startedAt: startedIso,
        endedAt: new Date().toISOString(),
        notes: "Timer session",
      }),
    });
    if (!res.ok) {
      toast.error("Could not save timer session");
      return;
    }
    toast.success(`Saved ${mins} min timer session`);
    await fetchDetail();
    onUpdated();
  }

  async function handleArchiveTask() {
    if (!confirm("Archive this task? History will remain preserved.")) return;
    const res = await fetch(`/api/tasks/${taskId}`, { method: "DELETE" });
    if (res.ok) {
      toast.success("Task archived");
      onUpdated();
      onClose();
    } else {
      toast.error("Only Admins can archive tasks");
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/40 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {task?.task_number ?? "TASK"}
            </span>
            {task?.project && (
              <span className="text-xs text-slate-500">{task.project.name}</span>
            )}
          </div>
          <div className="flex items-center gap-1">
            {task && (
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  title="Copy direct task link"
                  onClick={() => {
                    const url = `${window.location.origin}/tasks?taskId=${task.id}`;
                    navigator.clipboard.writeText(url);
                    toast.success("Task link copied!");
                  }}
                >
                  <Copy className="h-3.5 w-3.5" /> Copy Link
                </Button>
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(
                    `*Task (${task.task_number})*: ${task.title}${
                      task.due_date ? `\nDue: ${task.due_date}` : ""
                    }\n\nOpen Task:\n${
                      typeof window !== "undefined" ? window.location.origin : "https://bmo-psi.vercel.app"
                    }/tasks?taskId=${task.id}`
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  title="Share task on WhatsApp"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                >
                  <MessageCircle className="h-4 w-4" />
                </a>
              </>
            )}
            {canEditTask && !editingTask && (
              <Button variant="outline" size="sm" onClick={startEditingTask}>
                <Pencil className="h-3.5 w-3.5" /> Edit Task
              </Button>
            )}
            {can(currentUser, "delete_task") && (
              <Button variant="ghost" size="icon" onClick={handleArchiveTask} title="Archive task">
                <Trash2 className="h-4 w-4 text-rose-500" />
              </Button>
            )}
            <Button variant="ghost" size="icon" onClick={onClose}>
              <X className="h-5 w-5" />
            </Button>
          </div>
        </div>

        {/* Body */}
        {isLoadingTask && !task ? (
          <div className="flex flex-1 items-center justify-center text-sm text-slate-500">
            Loading task details...
          </div>
        ) : task ? (
          <div className="flex-1 space-y-6 overflow-y-auto p-6">
            {editingTask && canEditTask ? (
              <form
                onSubmit={handleSaveTaskEdits}
                className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 dark:border-indigo-900 dark:bg-indigo-950/20"
              >
                <div>
                  <div className="mb-1 text-[11px] font-semibold uppercase text-slate-500">
                    Task Title *
                  </div>
                  <Input
                    required
                    value={editForm.title}
                    onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                  />
                </div>
                <div>
                  <div className="mb-1 text-[11px] font-semibold uppercase text-slate-500">
                    Brief / Description
                  </div>
                  <Textarea
                    className="min-h-[140px]"
                    value={editForm.description}
                    onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                  />
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <div className="mb-1 text-[11px] font-semibold uppercase text-slate-500">
                      Category
                    </div>
                    <Input
                      value={editForm.category}
                      onChange={(e) => setEditForm({ ...editForm, category: e.target.value })}
                    />
                  </div>
                  <div>
                    <div className="mb-1 text-[11px] font-semibold uppercase text-slate-500">
                      Estimated Hours
                    </div>
                    <Input
                      type="number"
                      step="0.5"
                      min="0"
                      value={editForm.estimated_hours}
                      onChange={(e) =>
                        setEditForm({ ...editForm, estimated_hours: e.target.value })
                      }
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <div className="mb-1 text-[11px] font-semibold uppercase text-slate-500">
                      Start Date
                    </div>
                    <Input
                      type="date"
                      value={editForm.start_date}
                      onChange={(e) => setEditForm({ ...editForm, start_date: e.target.value })}
                    />
                  </div>
                  <div>
                    <div className="mb-1 text-[11px] font-semibold uppercase text-slate-500">
                      Due Date
                    </div>
                    <Input
                      type="date"
                      value={editForm.due_date}
                      onChange={(e) => setEditForm({ ...editForm, due_date: e.target.value })}
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setEditingTask(false)}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" size="sm">
                    <Save className="h-3.5 w-3.5" /> Save Changes
                  </Button>
                </div>
              </form>
            ) : (
              <div>
                <h2 className="text-xl font-semibold text-slate-900 dark:text-white">
                  {task.title}
                </h2>
                {task.description && (
                  <p className="mt-2 whitespace-pre-wrap text-sm text-slate-600 dark:text-slate-300">
                    {task.description}
                  </p>
                )}
              </div>
            )}

            {/* Metadata Controls */}
            <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/40 sm:grid-cols-2">
              <div>
                <div className="mb-1 text-[11px] font-semibold uppercase text-slate-500">
                  Status
                </div>
                <Select
                  value={task.status_id}
                  disabled={!canChangeStatus}
                  onChange={(e) => patchTask({ status_id: e.target.value }, "Status updated")}
                >
                  {statuses.map((s) => {
                    const lockedForRole =
                      (s.is_terminal || s.slug === "completed") && !canMarkCompleted;
                    return (
                      <option key={s.id} value={s.id} disabled={lockedForRole}>
                        {s.name}
                        {lockedForRole ? " (Publisher / Manager only)" : ""}
                      </option>
                    );
                  })}
                </Select>
              </div>
              <div>
                <div className="mb-1 text-[11px] font-semibold uppercase text-slate-500">
                  Project
                </div>
                <Select
                  value={task.project_id ?? ""}
                  disabled={!canEditTask || projects.length === 0}
                  onChange={(e) =>
                    patchTask(
                      { project_id: e.target.value || null },
                      e.target.value ? "Task moved to project" : "Task unlinked from project"
                    )
                  }
                >
                  <option value="">Standalone (No project)</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} — {p.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <div className="mb-1 text-[11px] font-semibold uppercase text-slate-500">
                  Division
                </div>
                <Select
                  value={task.division ?? "marketing"}
                  disabled={!canEditTask}
                  onChange={(e) =>
                    patchTask(
                      { division: e.target.value },
                      `Moved to ${e.target.value === "media" ? "Media" : "Marketing"}`
                    )
                  }
                >
                  <option value="marketing">Marketing</option>
                  <option value="media">Media</option>
                </Select>
              </div>
              <div>
                <div className="mb-1 text-[11px] font-semibold uppercase text-slate-500">
                  Priority
                </div>
                <Select
                  value={task.priority}
                  disabled={!canEditTask}
                  onChange={(e) => patchTask({ priority: e.target.value }, "Priority updated")}
                >
                  {Object.entries(PRIORITY_STYLES).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <div className="mb-1 text-[11px] font-semibold uppercase text-slate-500">
                  Due Date
                </div>
                <Input
                  type="date"
                  disabled={!canEditTask}
                  value={task.due_date ?? ""}
                  onChange={(e) => patchTask({ due_date: e.target.value || null }, "Due date updated")}
                />
              </div>
            </div>

            {/* Multi-Assignee Completion Tracking */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Assigned Team Members ({task.assignees?.length ?? 0})
                </h3>
                {canManageTask && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      if (!editingAssignees) {
                        setDraftAssigneeIds(
                          // eslint-disable-next-line @typescript-eslint/no-explicit-any
                          (task.assignees ?? []).map((a: any) => a.user_id)
                        );
                      }
                      setEditingAssignees((v) => !v);
                    }}
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    {editingAssignees ? "Cancel" : "Assign / Change"}
                  </Button>
                )}
              </div>

              {editingAssignees && canManageTask && (
                <div className="mb-3 rounded-xl border border-indigo-200 bg-indigo-50/40 p-3 dark:border-indigo-900 dark:bg-indigo-950/20">
                  <div className="mb-2 text-xs font-medium text-slate-600 dark:text-slate-300">
                    Select one or more team members:
                  </div>
                  <div className="grid max-h-44 grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2">
                    {teamMembers.map((m) => (
                      <label
                        key={m.id}
                        className="flex cursor-pointer items-center gap-2 rounded-lg bg-white px-2.5 py-1.5 text-xs shadow-2xs hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800"
                      >
                        <input
                          type="checkbox"
                          checked={draftAssigneeIds.includes(m.id)}
                          onChange={() =>
                            setDraftAssigneeIds((prev) =>
                              prev.includes(m.id)
                                ? prev.filter((id) => id !== m.id)
                                : [...prev, m.id]
                            )
                          }
                          className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600"
                        />
                        <Avatar name={m.full_name} src={m.avatar_url} size="xs" />
                        <div className="min-w-0">
                          <div className="truncate font-medium">{m.full_name}</div>
                          <div className="truncate text-[10px] text-slate-400">
                            {m.designation ?? m.role?.name}
                          </div>
                        </div>
                      </label>
                    ))}
                  </div>
                  <div className="mt-3 flex justify-end gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setEditingAssignees(false)}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      onClick={async () => {
                        await patchTask(
                          { action: "update_assignees", assigneeIds: draftAssigneeIds },
                          "Assignees updated & notified"
                        );
                        setEditingAssignees(false);
                      }}
                    >
                      Save Assignees
                    </Button>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                {(task.assignees ?? []).map(
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  (a: any) => (
                    <div
                      key={a.id}
                      className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800"
                    >
                      <div className="flex items-center gap-2.5">
                        <Avatar name={a.profile?.full_name} src={a.profile?.avatar_url} size="sm" />
                        <div>
                          <div className="text-sm font-medium">{a.profile?.full_name}</div>
                          <div className="text-xs text-slate-500">{a.profile?.designation ?? a.profile?.email}</div>
                        </div>
                      </div>
                      <label className="flex cursor-pointer items-center gap-2 text-xs font-medium">
                        <input
                          type="checkbox"
                          checked={Boolean(a.is_completed)}
                          disabled={a.user_id !== currentUser.id && !canManageTask}
                          onChange={(e) =>
                            patchTask(
                              {
                                action: "toggle_assignee_complete",
                                userId: a.user_id,
                                isCompleted: e.target.checked,
                              },
                              "Assignee progress updated"
                            )
                          }
                          className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                        />
                        <span className={a.is_completed ? "text-emerald-600" : "text-slate-500"}>
                          {a.is_completed ? "Part Done" : "In Progress"}
                        </span>
                      </label>
                    </div>
                  )
                )}
                {(task.assignees ?? []).length === 0 && !editingAssignees && (
                  <p className="text-xs text-slate-400">
                    No team members assigned yet.
                  </p>
                )}
              </div>
            </div>

            {/* Checklists / Subtasks */}
            <div>
              <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <CheckCircle2 className="h-3.5 w-3.5" /> Checklist / Subtasks
              </h3>
              <div className="space-y-1.5">
                {(task.checklists ?? []).map(
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  (c: any) => (
                    <label
                      key={c.id}
                      className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-100 px-3 py-2 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50"
                    >
                      <input
                        type="checkbox"
                        checked={Boolean(c.is_completed)}
                        onChange={(e) =>
                          patchTask({
                            action: "toggle_checklist",
                            checklistId: c.id,
                            isCompleted: e.target.checked,
                          })
                        }
                        className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                      />
                      <span
                        className={
                          c.is_completed
                            ? "text-sm text-slate-400 line-through"
                            : "text-sm text-slate-800 dark:text-slate-200"
                        }
                      >
                        {c.title}
                      </span>
                    </label>
                  )
                )}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newSubtask.trim()) return;
                  patchTask({ action: "add_checklist", title: newSubtask });
                  setNewSubtask("");
                }}
                className="mt-2 flex gap-2"
              >
                <Input
                  placeholder="Add subtask or checklist item..."
                  value={newSubtask}
                  onChange={(e) => setNewSubtask(e.target.value)}
                />
                <Button type="submit" variant="outline" size="md">
                  <Plus className="h-4 w-4" /> Add
                </Button>
              </form>
            </div>

            {/* Time Tracking */}
            <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <Clock className="h-3.5 w-3.5" /> Time Tracking
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Estimated: <strong>{task.estimated_hours}h</strong> · Actual logged:{" "}
                    <strong>{task.actual_hours}h</strong>
                  </p>
                </div>
                {globalTimer?.taskId === task.id ? (
                  <Button variant="danger" size="sm" onClick={handleStopTimer}>
                    <Square className="h-3.5 w-3.5" />
                    Stop ({formatElapsed(elapsedSec)})
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleStartTimer}
                  >
                    <Play className="h-3.5 w-3.5" /> Start Timer
                  </Button>
                )}
              </div>

              <form onSubmit={handleLogManualTime} className="mt-3 flex flex-wrap gap-2">
                <Input
                  type="number"
                  step="0.25"
                  min="0.25"
                  placeholder="Hours (e.g. 1.5)"
                  className="w-32"
                  value={manualHours}
                  onChange={(e) => setManualHours(e.target.value)}
                />
                <Input
                  placeholder="Work note (optional)"
                  className="flex-1"
                  value={manualNotes}
                  onChange={(e) => setManualNotes(e.target.value)}
                />
                <Button type="submit" size="md" variant="secondary">
                  Log Time
                </Button>
              </form>

              {(activeDetail?.timeEntries ?? []).length > 0 && (
                <div className="mt-3 space-y-1.5 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <div className="text-[11px] font-semibold uppercase text-slate-400">
                    Logged Sessions ({activeDetail.timeEntries.length})
                  </div>
                  {(activeDetail.timeEntries ?? []).slice(0, 8).map(
                    // eslint-disable-next-line @typescript-eslint/no-explicit-any
                    (entry: any) => (
                      <div
                        key={entry.id}
                        className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300"
                      >
                        <span>
                          <strong>{entry.user?.full_name ?? "Member"}</strong> ·{" "}
                          {(entry.duration_minutes / 60).toFixed(2)}h
                          {entry.notes ? ` — ${entry.notes}` : ""}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {formatDate(entry.work_date)}
                        </span>
                      </div>
                    )
                  )}
                </div>
              )}
            </div>

            {/* Private File & Link Attachments */}
            <div>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <Paperclip className="h-3.5 w-3.5" /> Attachments ({activeDetail?.attachments?.length ?? 0})
                </h3>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAddingLink((v) => !v)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Link2 className="h-3.5 w-3.5 text-indigo-600" />
                    Attach Link
                  </button>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
                    <Upload className="h-3.5 w-3.5" />
                    {uploading ? "Uploading..." : "Upload File"}
                    <input type="file" className="hidden" onChange={handleFileUpload} disabled={uploading} />
                  </label>
                </div>
              </div>

              {addingLink && (
                <form
                  onSubmit={handleAttachLink}
                  className="mb-3 space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/40 p-3 dark:border-indigo-900 dark:bg-indigo-950/20"
                >
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <Input
                      type="url"
                      required
                      placeholder="Paste Google Drive / Canva / Frame.io link (https://...)"
                      value={linkUrl}
                      onChange={(e) => setLinkUrl(e.target.value)}
                    />
                    <Input
                      placeholder="Link title (optional, e.g. Final Video Drive)"
                      value={linkLabel}
                      onChange={(e) => setLinkLabel(e.target.value)}
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setAddingLink(false);
                        setLinkUrl("");
                        setLinkLabel("");
                      }}
                    >
                      Cancel
                    </Button>
                    <Button type="submit" size="sm" disabled={savingLink || !linkUrl.trim()}>
                      {savingLink ? "Attaching..." : "Save Link"}
                    </Button>
                  </div>
                </form>
              )}

              <div className="space-y-2">
                {[...(activeDetail?.attachments ?? [])]
                  .sort(
                    // eslint-disable-next-line @typescript-eslint/no-explicit-any
                    (a: any, b: any) =>
                      new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
                  )
                  .map(
                    // eslint-disable-next-line @typescript-eslint/no-explicit-any
                    (file: any) => {
                      const isLink =
                        file.mime_type === "text/uri-list" ||
                        String(file.storage_path ?? "").startsWith("http");
                      return (
                        <div
                          key={file.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-800"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 truncate font-medium">
                              {isLink && <Link2 className="h-3.5 w-3.5 shrink-0 text-indigo-600" />}
                              <span className="truncate">{file.file_name}</span>
                            </div>
                            <div className="text-xs text-slate-500">
                              {isLink ? "External Link" : formatFileSize(file.file_size_bytes)} ·{" "}
                              {isLink ? "Attached" : "Uploaded"} by{" "}
                              {file.uploader?.full_name ?? "Member"} ·{" "}
                              {formatDateTime(file.created_at)}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => openSignedFile(file.storage_path)}
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                              Open
                            </Button>
                            {!isLink && (
                              <Button
                                variant="outline"
                                size="sm"
                                title={`Download ${file.file_name}`}
                                onClick={() => openSignedFile(file.storage_path, file.file_name)}
                              >
                                <Download className="h-3.5 w-3.5" />
                                Download
                              </Button>
                            )}
                            {canManageTask && (
                              <button
                                type="button"
                                onClick={() => handleDeleteAttachment(file.id, file.file_name)}
                                title="Delete attachment (Owner / Manager only)"
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    }
                  )}
              </div>
            </div>

            {/* Comments & @Mentions */}
            <div>
              <h3 className="mb-3 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <MessageSquare className="h-3.5 w-3.5" /> Discussion ({detail?.comments?.length ?? 0})
              </h3>
              <div className="space-y-3">
                {(detail?.comments ?? []).map(
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  (c: any) => (
                    <div
                      key={c.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 dark:border-slate-800 dark:bg-slate-800/40"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Avatar name={c.author?.full_name} src={c.author?.avatar_url} size="xs" />
                          <span className="text-xs font-semibold">{c.author?.full_name}</span>
                        </div>
                        <span className="text-[11px] text-slate-400">
                          {formatDateTime(c.created_at)}
                        </span>
                      </div>
                      <p className="mt-1.5 whitespace-pre-wrap text-sm text-slate-700 dark:text-slate-200">
                        {c.body}
                      </p>
                    </div>
                  )
                )}
              </div>
              <form onSubmit={handleAddComment} className="mt-3 space-y-2">
                <Textarea
                  placeholder="Write a comment... Use @Name to mention a teammate"
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                />
                <div className="flex justify-end">
                  <Button type="submit" size="sm">
                    <Send className="h-3.5 w-3.5" /> Post Comment
                  </Button>
                </div>
              </form>
            </div>

            {/* Activity Timeline */}
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                Activity History
              </h3>
              <div className="space-y-2 text-xs text-slate-500">
                {(detail?.activity ?? []).map(
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  (act: any) => (
                    <div key={act.id} className="flex items-center justify-between border-l-2 border-indigo-200 pl-3 py-0.5 dark:border-indigo-900">
                      <span>
                        <strong className="text-slate-700 dark:text-slate-300">
                          {act.actor?.full_name ?? "System"}
                        </strong>{" "}
                        {act.summary}
                      </span>
                      <Badge className="bg-slate-100 text-[10px] text-slate-500 dark:bg-slate-800">
                        {formatDateTime(act.created_at)}
                      </Badge>
                    </div>
                  )
                )}
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
