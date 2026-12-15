"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Calendar,
  Download,
  Paperclip,
  Plus,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import type { Profile, Project, TaskStatusRecord } from "@/types/database";
import { can } from "@/lib/permissions/rbac";
import { Avatar, Badge, Button, Card } from "@/components/ui/primitives";
import { CreateTaskModal } from "@/components/tasks/create-task-modal";
import { TaskDetailDrawer } from "@/components/tasks/task-detail-drawer";
import {
  PRIORITY_STYLES,
  formatDate,
  formatDateTime,
  formatFileSize,
  isOverdue,
} from "@/lib/utils";

interface ProjectDetailClientProps {
  currentUser: Profile;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  project: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  tasks: any[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  attachments: any[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  activity: any[];
  statuses: TaskStatusRecord[];
  teamMembers: Profile[];
  allProjects: Project[];
}

export function ProjectDetailClient({
  currentUser,
  project,
  tasks,
  attachments,
  activity,
  statuses,
  teamMembers,
  allProjects,
}: ProjectDetailClientProps) {
  const router = useRouter();
  const [tab, setTab] = useState<"tasks" | "timeline" | "files" | "activity">("tasks");
  const [createTaskOpen, setCreateTaskOpen] = useState(false);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const completedCount = tasks.filter((t) => t.status?.is_terminal).length;
  const pct = tasks.length ? Math.round((completedCount / tasks.length) * 100) : 0;

  async function handleProjectFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.set("file", file);
      fd.set("entityType", "project");
      fd.set("entityId", project.id);
      const res = await fetch("/api/files", { method: "POST", body: fd });
      if (!res.ok) {
        toast.error("File upload failed");
        return;
      }
      toast.success(`Uploaded ${file.name}`);
      router.refresh();
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  async function openSignedFile(path: string) {
    const res = await fetch(`/api/files?path=${encodeURIComponent(path)}`);
    const data = await res.json();
    if (data.url) window.open(data.url, "_blank", "noopener,noreferrer");
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/projects"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-indigo-600"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Projects
        </Link>

        <div className="mt-2 flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-semibold text-indigo-600">
                {project.code}
              </span>
              <Badge className={PRIORITY_STYLES[project.priority]?.className}>
                {PRIORITY_STYLES[project.priority]?.label}
              </Badge>
              <Badge className="bg-slate-100 text-slate-700 capitalize dark:bg-slate-800 dark:text-slate-300">
                {project.status.replace("_", " ")}
              </Badge>
            </div>
            <h1 className="mt-1 text-2xl font-bold tracking-tight">{project.name}</h1>
            {project.description && (
              <p className="mt-1 max-w-3xl text-sm text-slate-500">{project.description}</p>
            )}
          </div>

          {can(currentUser, "create_task") && (
            <Button onClick={() => setCreateTaskOpen(true)}>
              <Plus className="h-4 w-4" /> Add Task
            </Button>
          )}
        </div>
      </div>

      {/* Overview strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <Card className="p-4">
          <div className="text-xs text-slate-500">Completion</div>
          <div className="mt-1 text-2xl font-bold">{pct}%</div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div className="h-full bg-indigo-600" style={{ width: `${pct}%` }} />
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-slate-500">Tasks</div>
          <div className="mt-1 text-2xl font-bold">
            {completedCount} / {tasks.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">Completed</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-slate-500">Deadline</div>
          <div className="mt-1 flex items-center gap-1.5 text-lg font-semibold">
            <Calendar className="h-4 w-4 text-indigo-600" />
            {formatDate(project.deadline)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Start: {formatDate(project.start_date)}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-slate-500">Project Owner</div>
          <div className="mt-2 flex items-center gap-2">
            <Avatar name={project.owner?.full_name} src={project.owner?.avatar_url} size="sm" />
            <span className="text-sm font-medium">{project.owner?.full_name ?? "—"}</span>
          </div>
        </Card>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-slate-200 dark:border-slate-800">
        {(
          [
            ["tasks", `Tasks (${tasks.length})`],
            ["timeline", "Timeline"],
            ["files", `Files (${attachments.length})`],
            ["activity", "Activity"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
              tab === key
                ? "border-indigo-600 text-indigo-600"
                : "border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Tasks Table */}
      {tab === "tasks" && (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
                <tr>
                  <th className="px-4 py-3">ID</th>
                  <th className="px-4 py-3">Task</th>
                  <th className="px-4 py-3">Assignees</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Priority</th>
                  <th className="px-4 py-3">Due Date</th>
                  <th className="px-4 py-3">Hours</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {tasks.map((t) => (
                  <tr
                    key={t.id}
                    onClick={() => setSelectedTaskId(t.id)}
                    className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  >
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">
                      {t.task_number}
                    </td>
                    <td className="px-4 py-3 font-medium">{t.title}</td>
                    <td className="px-4 py-3">
                      <div className="flex -space-x-1.5">
                        {(t.assignees ?? []).map(
                          // eslint-disable-next-line @typescript-eslint/no-explicit-any
                          (a: any) => (
                            <Avatar
                              key={a.id}
                              name={a.profile?.full_name}
                              src={a.profile?.avatar_url}
                              size="xs"
                            />
                          )
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        style={{
                          backgroundColor: `${t.status?.color ?? "#64748b"}20`,
                          color: t.status?.color ?? "#64748b",
                        }}
                      >
                        {t.status?.name ?? "Unknown"}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge className={PRIORITY_STYLES[t.priority]?.className}>
                        {PRIORITY_STYLES[t.priority]?.label}
                      </Badge>
                    </td>
                    <td
                      className={`px-4 py-3 text-xs ${
                        isOverdue(t.due_date, t.status?.is_terminal)
                          ? "font-semibold text-rose-600"
                          : "text-slate-500"
                      }`}
                    >
                      {formatDate(t.due_date)}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {t.actual_hours}h / {t.estimated_hours}h
                    </td>
                  </tr>
                ))}
                {tasks.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                      No tasks in this project yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Timeline Tab */}
      {tab === "timeline" && (
        <Card className="p-5 space-y-3">
          {tasks.length === 0 ? (
            <p className="text-sm text-slate-500">Add tasks with start/due dates to view timeline.</p>
          ) : (
            tasks.map((t) => (
              <div
                key={t.id}
                onClick={() => setSelectedTaskId(t.id)}
                className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 px-4 py-3 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/40"
              >
                <div>
                  <div className="text-sm font-medium">{t.title}</div>
                  <div className="text-xs text-slate-500">
                    {formatDate(t.start_date)} → {formatDate(t.due_date)}
                  </div>
                </div>
                <Badge
                  style={{
                    backgroundColor: `${t.status?.color ?? "#64748b"}20`,
                    color: t.status?.color ?? "#64748b",
                  }}
                >
                  {t.status?.name}
                </Badge>
              </div>
            ))
          )}
        </Card>
      )}

      {/* Files Tab */}
      {tab === "files" && (
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <Paperclip className="h-4 w-4" /> Project Briefs &amp; Attachments
            </h3>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700">
              <Upload className="h-3.5 w-3.5" />
              {uploading ? "Uploading..." : "Upload File"}
              <input type="file" className="hidden" onChange={handleProjectFileUpload} />
            </label>
          </div>
          <div className="space-y-2">
            {attachments.map((f) => (
              <div
                key={f.id}
                className="flex items-center justify-between rounded-lg border border-slate-200 px-4 py-3 dark:border-slate-800"
              >
                <div>
                  <div className="text-sm font-medium">{f.file_name}</div>
                  <div className="text-xs text-slate-500">
                    {formatFileSize(f.file_size_bytes)} · {formatDate(f.created_at)}
                  </div>
                </div>
                <Button variant="outline" size="sm" onClick={() => openSignedFile(f.storage_path)}>
                  <Download className="h-3.5 w-3.5" /> Download
                </Button>
              </div>
            ))}
            {attachments.length === 0 && (
              <p className="text-sm text-slate-500">No project files uploaded yet.</p>
            )}
          </div>
        </Card>
      )}

      {/* Activity Tab */}
      {tab === "activity" && (
        <Card className="p-5 space-y-3">
          {activity.map((a) => (
            <div
              key={a.id}
              className="flex items-center justify-between border-b border-slate-100 pb-2 text-sm last:border-0 dark:border-slate-800"
            >
              <span>
                <strong>{a.actor?.full_name ?? "System"}</strong> {a.summary}
              </span>
              <span className="text-xs text-slate-400">{formatDateTime(a.created_at)}</span>
            </div>
          ))}
          {activity.length === 0 && (
            <p className="text-sm text-slate-500">No activity recorded yet.</p>
          )}
        </Card>
      )}

      <CreateTaskModal
        open={createTaskOpen}
        onClose={() => setCreateTaskOpen(false)}
        onCreated={() => router.refresh()}
        projects={[project as Project]}
        statuses={statuses}
        teamMembers={teamMembers}
        defaultProjectId={project.id}
      />

      {selectedTaskId && (
        <TaskDetailDrawer
          key={selectedTaskId}
          taskId={selectedTaskId}
          onClose={() => setSelectedTaskId(null)}
          onUpdated={() => router.refresh()}
          currentUser={currentUser}
          statuses={statuses}
          teamMembers={teamMembers}
          projects={allProjects}
        />
      )}
    </div>
  );
}
