"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Calendar,
  FolderKanban,
  Megaphone,
  Plus,
  Video,
} from "lucide-react";
import { toast } from "sonner";
import type {
  Department,
  Division,
  Profile,
  Project,
  ProjectCategory,
  TaskStatusRecord,
} from "@/types/database";
import { can } from "@/lib/permissions/rbac";
import {
  Avatar,
  Badge,
  Button,
  Card,
  Input,
  Label,
  Modal,
  Select,
  Textarea,
} from "@/components/ui/primitives";
import { CreateTaskModal } from "@/components/tasks/create-task-modal";
import { TaskDetailDrawer } from "@/components/tasks/task-detail-drawer";
import { PRIORITY_STYLES, formatDate, isOverdue } from "@/lib/utils";

interface DivisionWorkspaceClientProps {
  division: Division;
  currentUser: Profile;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  projects: any[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  tasks: any[];
  allProjects: Project[];
  statuses: TaskStatusRecord[];
  categories: ProjectCategory[];
  departments: Department[];
  teamMembers: Profile[];
}

export function DivisionWorkspaceClient({
  division,
  currentUser,
  projects,
  tasks,
  allProjects,
  statuses,
  categories,
  departments,
  teamMembers,
}: DivisionWorkspaceClientProps) {
  const router = useRouter();
  const isMedia = division === "media";
  const label = isMedia ? "Media" : "Marketing";

  const [createTaskOpen, setCreateTaskOpen] = useState(false);
  const [createProjectOpen, setCreateProjectOpen] = useState(false);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);

  // New project form
  const [projName, setProjName] = useState("");
  const [projDesc, setProjDesc] = useState("");
  const [projCategoryId, setProjCategoryId] = useState(categories[0]?.id ?? "");
  const [projDeptId, setProjDeptId] = useState(departments[0]?.id ?? "");
  const [projPriority, setProjPriority] = useState("normal");
  const [projDeadline, setProjDeadline] = useState("");
  const [savingProj, setSavingProj] = useState(false);

  const completedTasks = tasks.filter((t) => t.status?.is_terminal).length;
  const overdueTasks = tasks.filter((t) =>
    isOverdue(t.due_date, t.status?.is_terminal)
  ).length;
  const pct = tasks.length ? Math.round((completedTasks / tasks.length) * 100) : 0;

  async function handleCreateProject(e: React.FormEvent) {
    e.preventDefault();
    setSavingProj(true);
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: projName,
          description: projDesc,
          division,
          categoryId: projCategoryId || null,
          departmentId: projDeptId || null,
          priority: projPriority,
          deadline: projDeadline || null,
          status: "active",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Failed to create project");
        return;
      }
      toast.success(`${label} project ${data.project.code} created`);
      setCreateProjectOpen(false);
      setProjName("");
      setProjDesc("");
      setProjDeadline("");
      router.refresh();
    } finally {
      setSavingProj(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div
            className={`flex h-11 w-11 items-center justify-center rounded-xl ${
              isMedia
                ? "bg-purple-100 text-purple-600 dark:bg-purple-950 dark:text-purple-400"
                : "bg-sky-100 text-sky-600 dark:bg-sky-950 dark:text-sky-400"
            }`}
          >
            {isMedia ? <Video className="h-5 w-5" /> : <Megaphone className="h-5 w-5" />}
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">{label} Department</h1>
            <p className="text-sm text-slate-500">
              {isMedia
                ? "Dedicated Media production projects, editing pipelines, and creative deliverables."
                : "Dedicated Marketing campaigns, social media tasks, copywriting, and promotions."}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {can(currentUser, "create_project") && (
            <Button variant="outline" onClick={() => setCreateProjectOpen(true)}>
              <FolderKanban className="h-4 w-4" /> New {label} Project
            </Button>
          )}
          {can(currentUser, "create_task") && (
            <Button onClick={() => setCreateTaskOpen(true)}>
              <Plus className="h-4 w-4" /> New {label} Task
            </Button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card className="p-4">
          <div className="text-xs text-slate-500">{label} Projects</div>
          <div className="mt-1 text-2xl font-bold">{projects.length}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-slate-500">Total Tasks</div>
          <div className="mt-1 text-2xl font-bold">{tasks.length}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-slate-500">Completion Rate</div>
          <div className="mt-1 text-2xl font-bold text-emerald-600">{pct}%</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-slate-500">Overdue</div>
          <div className="mt-1 text-2xl font-bold text-rose-600">{overdueTasks}</div>
        </Card>
      </div>

      {/* Projects in this Division */}
      <div>
        <h2 className="mb-3 text-base font-semibold">{label} Projects ({projects.length})</h2>
        {projects.length === 0 ? (
          <Card className="p-8 text-center text-sm text-slate-500">
            No {label.toLowerCase()} projects yet. Click &quot;New {label} Project&quot; to create one.
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {projects.map((p) => {
              const pTasks = tasks.filter((t) => t.project_id === p.id);
              const pDone = pTasks.filter((t) => t.status?.is_terminal).length;
              const pPct = pTasks.length ? Math.round((pDone / pTasks.length) * 100) : 0;
              return (
                <Link key={p.id} href={`/projects/${p.id}`}>
                  <Card className="p-4 transition-all hover:border-indigo-300 hover:shadow-md dark:hover:border-indigo-700">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-semibold text-indigo-600">
                        {p.code}
                      </span>
                      <Badge className={PRIORITY_STYLES[p.priority]?.className}>
                        {PRIORITY_STYLES[p.priority]?.label}
                      </Badge>
                    </div>
                    <h3 className="mt-1.5 text-sm font-semibold">{p.name}</h3>
                    <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
                      <span>
                        {pDone}/{pTasks.length} tasks ({pPct}%)
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5" />
                        {formatDate(p.deadline)}
                      </span>
                    </div>
                  </Card>
                </Link>
              );
            })}
          </div>
        )}
      </div>

      {/* Tasks in this Division */}
      <div>
        <h2 className="mb-3 text-base font-semibold">{label} Tasks ({tasks.length})</h2>
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
                <tr>
                  <th className="px-4 py-3">ID</th>
                  <th className="px-4 py-3">Task &amp; Project</th>
                  <th className="px-4 py-3">Assignees</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Priority</th>
                  <th className="px-4 py-3">Due Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {tasks.map((t) => {
                  const overdue = isOverdue(t.due_date, t.status?.is_terminal);
                  return (
                    <tr
                      key={t.id}
                      onClick={() => setSelectedTaskId(t.id)}
                      className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50"
                    >
                      <td className="px-4 py-3 font-mono text-xs text-slate-500">
                        {t.task_number}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium">{t.title}</div>
                        <div className="text-xs text-slate-500">
                          {t.project?.name ?? "Standalone"}
                        </div>
                      </td>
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
                          {t.status?.name}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <Badge className={PRIORITY_STYLES[t.priority]?.className}>
                          {PRIORITY_STYLES[t.priority]?.label}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <span
                          className={
                            overdue
                              ? "inline-flex items-center gap-1 font-semibold text-rose-600"
                              : "text-slate-500"
                          }
                        >
                          {overdue && <AlertCircle className="h-3.5 w-3.5" />}
                          {formatDate(t.due_date)}
                        </span>
                      </td>
                    </tr>
                  );
                })}
                {tasks.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                      No {label.toLowerCase()} tasks yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      {/* Create Division Project Modal */}
      <Modal
        open={createProjectOpen}
        onClose={() => setCreateProjectOpen(false)}
        title={`New ${label} Project`}
      >
        <form onSubmit={handleCreateProject} className="space-y-4">
          <div>
            <Label>Project Name *</Label>
            <Input
              required
              value={projName}
              onChange={(e) => setProjName(e.target.value)}
              placeholder={`e.g. ${isMedia ? "Weekly Dawra Video Production" : "Ramadan Social Campaign"}`}
            />
          </div>
          <div>
            <Label>Description</Label>
            <Textarea value={projDesc} onChange={(e) => setProjDesc(e.target.value)} />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Label>Category</Label>
              <Select value={projCategoryId} onChange={(e) => setProjCategoryId(e.target.value)}>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Department</Label>
              <Select value={projDeptId} onChange={(e) => setProjDeptId(e.target.value)}>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Label>Priority</Label>
              <Select value={projPriority} onChange={(e) => setProjPriority(e.target.value)}>
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </Select>
            </div>
            <div>
              <Label>Deadline</Label>
              <Input
                type="date"
                value={projDeadline}
                onChange={(e) => setProjDeadline(e.target.value)}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCreateProjectOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={savingProj}>
              {savingProj ? "Creating..." : `Create ${label} Project`}
            </Button>
          </div>
        </form>
      </Modal>

      <CreateTaskModal
        open={createTaskOpen}
        onClose={() => setCreateTaskOpen(false)}
        onCreated={() => router.refresh()}
        projects={projects as Project[]}
        statuses={statuses}
        teamMembers={teamMembers}
        defaultDivision={division}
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
