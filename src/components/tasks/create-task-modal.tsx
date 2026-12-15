"use client";

import { useState } from "react";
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
      setTitle("");
      setDescription("");
      setStartDate("");
      setDueDate("");
      setPriority("normal");
      setEstimatedHours("2");
      setAssigneeIds([]);
      setChecklistText("");
      onCreated();
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Create New Task"
      description="Assign one or multiple team members. Assignees receive instant notifications."
      maxWidth="max-w-2xl"
    >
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
    </Modal>
  );
}
