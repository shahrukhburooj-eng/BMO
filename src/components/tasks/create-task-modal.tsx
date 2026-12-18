"use client";

import { useState } from "react";
import { Check, CheckCircle2, Copy, MessageCircle, Plus } from "lucide-react";
import { toast } from "sonner";
import type { Profile, Project, TaskStatusRecord } from "@/types/database";
import {
  Button,
  Input,
  Label,
  Modal,
  Select,
  Textarea,
} from "@/components/ui/primitives";

interface CreateTaskModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
  projects: Project[];
  statuses: TaskStatusRecord[];
  teamMembers: Profile[];
  defaultProjectId?: string;
  defaultDivision?: "media" | "marketing";
}

export function CreateTaskModal({
  open,
  onClose,
  onCreated,
  projects,
  statuses,
  teamMembers,
  defaultProjectId,
  defaultDivision = "marketing",
}: CreateTaskModalProps) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [projectId, setProjectId] = useState(defaultProjectId ?? "");
  const [division, setDivision] = useState<"media" | "marketing">(defaultDivision);
  const [category, setCategory] = useState("Graphic Design");
  const [priority, setPriority] = useState("normal");
  const [statusId, setStatusId] = useState(
    statuses.find((s) => s.is_default)?.id ?? statuses[0]?.id ?? ""
  );
  const [startDate, setStartDate] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [estimatedHours, setEstimatedHours] = useState("2");
  const [assigneeIds, setAssigneeIds] = useState<string[]>([]);
  const [checklistText, setChecklistText] = useState("");
  const [saving, setSaving] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [createdTask, setCreatedTask] = useState<{
    id: string;
    task_number: string;
    title: string;
    priority: string;
    due_date: string | null;
    assigneeNames: string[];
  } | null>(null);

  function buildTaskUrl(id: string) {
    if (typeof window === "undefined") return `/tasks?taskId=${id}`;
    return `${window.location.origin}/tasks?taskId=${id}`;
  }

  function buildWhatsAppText(t: NonNullable<typeof createdTask>) {
    const url = buildTaskUrl(t.id);
    const assigned = t.assigneeNames.length ? `\nAssigned to: ${t.assigneeNames.join(", ")}` : "";
    const due = t.due_date ? `\nDue Date: ${t.due_date}` : "";
    return `*New Task Assigned (${t.task_number})*\n${t.title}${assigned}\nPriority: ${t.priority.toUpperCase()}${due}\n\nOpen Task:\n${url}`;
  }

  function handleCloseModal() {
    setCreatedTask(null);
    setCopiedLink(false);
    onClose();
  }

  function toggleAssignee(uid: string) {
    setAssigneeIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const checklistItems = checklistText
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);

      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          description,
          projectId: projectId || null,
          division,
          category,
          priority,
          statusId: statusId || undefined,
          startDate: startDate || null,
          dueDate: dueDate || null,
          estimatedHours: Number(estimatedHours || 0),
          assigneeIds,
          checklistItems,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Could not create task");
        return;
      }
      toast.success(`Task ${data.task.task_number} created`);
      const assigneeNames = teamMembers
        .filter((m) => assigneeIds.includes(m.id))
        .map((m) => m.full_name);
      setCreatedTask({
        id: data.task.id,
        task_number: data.task.task_number,
        title: data.task.title,
        priority: data.task.priority ?? priority,
        due_date: data.task.due_date ?? null,
        assigneeNames,
      });
      setTitle("");
      setDescription("");
      setStartDate("");
      setDueDate("");
      setPriority("normal");
      setEstimatedHours("2");
      setAssigneeIds([]);
      setChecklistText("");
      onCreated();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={handleCloseModal}
      title={createdTask ? `Task ${createdTask.task_number} Created!` : "Create New Task"}
      description={
        createdTask
          ? "Copy the direct link or share it directly on WhatsApp to tag the assignee."
          : "Assign one or multiple team members. Assignees receive instant notifications."
      }
      maxWidth="max-w-2xl"
    >
      {createdTask ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 dark:border-emerald-900 dark:bg-emerald-950/30">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-slate-900 dark:text-white">
                  {createdTask.task_number} — {createdTask.title}
                </div>
                <div className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  {createdTask.assigneeNames.length > 0 && (
                    <span>Assigned to: <strong>{createdTask.assigneeNames.join(", ")}</strong> · </span>
                  )}
                  Priority: <strong className="uppercase">{createdTask.priority}</strong>
                  {createdTask.due_date && (
                    <span> · Due: <strong>{createdTask.due_date}</strong></span>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div>
            <Label>Direct Task Link</Label>
            <div className="flex gap-2">
              <Input readOnly value={buildTaskUrl(createdTask.id)} className="font-mono text-xs" />
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  navigator.clipboard.writeText(buildTaskUrl(createdTask.id));
                  setCopiedLink(true);
                  toast.success("Task link copied!");
                  setTimeout(() => setCopiedLink(false), 2500);
                }}
              >
                {copiedLink ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
                {copiedLink ? "Copied" : "Copy Link"}
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                navigator.clipboard.writeText(buildWhatsAppText(createdTask));
                toast.success("WhatsApp message copied — paste & @tag the member!");
              }}
            >
              <Copy className="h-4 w-4" />
              Copy WhatsApp Message
            </Button>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(buildWhatsAppText(createdTask))}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-sm font-medium text-white shadow-xs transition hover:bg-emerald-700"
            >
              <MessageCircle className="h-4 w-4" />
              Share on WhatsApp
            </a>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setCreatedTask(null);
                setCopiedLink(false);
              }}
            >
              <Plus className="h-4 w-4" /> Create Another Task
            </Button>
            <Button type="button" onClick={handleCloseModal}>
              Done
            </Button>
          </div>
        </div>
      ) : (
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <Label>Task Title *</Label>
          <Input
            required
            placeholder="e.g. Design Friday Dawra Announcement Poster"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <Label>Department / Division *</Label>
            <Select
              value={division}
              onChange={(e) => setDivision(e.target.value as "media" | "marketing")}
            >
              <option value="marketing">Marketing</option>
              <option value="media">Media</option>
            </Select>
          </div>
          <div>
            <Label>Project</Label>
            <Select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
              <option value="">No project (Standalone task)</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} — {p.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Category</Label>
            <Input
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="Video Editing, Poster Design, Reel..."
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <Label>Priority</Label>
            <Select value={priority} onChange={(e) => setPriority(e.target.value)}>
              <option value="low">Low</option>
              <option value="normal">Normal</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </Select>
          </div>
          <div>
            <Label>Status</Label>
            <Select value={statusId} onChange={(e) => setStatusId(e.target.value)}>
              {statuses.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Estimated Hours</Label>
            <Input
              type="number"
              step="0.5"
              min="0"
              value={estimatedHours}
              onChange={(e) => setEstimatedHours(e.target.value)}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <Label>Start Date</Label>
            <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </div>
          <div>
            <Label>Due Date</Label>
            <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </div>
        </div>

        <div>
          <Label>Assign Team Members (Multi-select)</Label>
          <div className="grid max-h-36 grid-cols-1 gap-1.5 overflow-y-auto rounded-lg border border-slate-200 p-2 dark:border-slate-700 sm:grid-cols-2">
            {teamMembers.map((m) => (
              <label
                key={m.id}
                className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-xs hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <input
                  type="checkbox"
                  checked={assigneeIds.includes(m.id)}
                  onChange={() => toggleAssignee(m.id)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span className="font-medium">{m.full_name}</span>
                <span className="text-slate-400">({m.designation ?? m.role?.name})</span>
              </label>
            ))}
          </div>
        </div>

        <div>
          <Label>Detailed Brief / Description</Label>
          <Textarea
            placeholder="Include deliverables, dimensions, references, copy..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        <div>
          <Label>Subtasks / Checklist (one per line)</Label>
          <Textarea
            placeholder={"Review brief\nCreate first draft\nExport final asset"}
            value={checklistText}
            onChange={(e) => setChecklistText(e.target.value)}
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? "Creating..." : "Create Task"}
          </Button>
        </div>
      </form>
      )}
    </Modal>
  );
}
