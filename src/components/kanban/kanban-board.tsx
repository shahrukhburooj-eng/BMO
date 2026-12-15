"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  DndContext,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import {
  AlertCircle,
  Calendar,
  MessageSquare,
  Paperclip,
  Plus,
} from "lucide-react";
import { toast } from "sonner";
import type { Profile, Project, TaskStatusRecord } from "@/types/database";
import { can } from "@/lib/permissions/rbac";
import { Avatar, Badge, Button, Card, Select } from "@/components/ui/primitives";
import { CreateTaskModal } from "@/components/tasks/create-task-modal";
import { TaskDetailDrawer } from "@/components/tasks/task-detail-drawer";
import { PRIORITY_STYLES, formatDate, isOverdue } from "@/lib/utils";

interface KanbanBoardProps {
  currentUser: Profile;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  initialTasks: any[];
  projects: Project[];
  statuses: TaskStatusRecord[];
  teamMembers: Profile[];
  defaultViewMode?: "all" | "my";
  hideHeader?: boolean;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function KanbanCard({ task, onClick }: { task: any; onClick: () => void }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: task.id,
  });

  const style = {
    transform: CSS.Translate.toString(transform),
    opacity: isDragging ? 0.5 : 1,
  };

  const overdue = isOverdue(task.due_date, task.status?.is_terminal);

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      onClick={onClick}
      className="cursor-grab rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs transition-shadow hover:border-indigo-300 hover:shadow-md active:cursor-grabbing dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[11px] font-medium text-slate-400">
          {task.task_number}
        </span>
        <Badge className={PRIORITY_STYLES[task.priority]?.className}>
          {PRIORITY_STYLES[task.priority]?.label}
        </Badge>
      </div>

      <h4 className="mt-1.5 text-sm font-semibold text-slate-900 dark:text-white">
        {task.title}
      </h4>

      {task.project && (
        <div className="mt-1 text-xs text-indigo-600 dark:text-indigo-400">
          {task.project.name}
        </div>
      )}

      <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 dark:border-slate-800">
        <div className="flex -space-x-1.5">
          {(task.assignees ?? []).slice(0, 3).map(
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

        <div className="flex items-center gap-2.5 text-[11px] text-slate-500">
          {task.due_date && (
            <span
              className={`inline-flex items-center gap-1 ${
                overdue ? "font-semibold text-rose-600" : ""
              }`}
            >
              {overdue ? (
                <AlertCircle className="h-3 w-3" />
              ) : (
                <Calendar className="h-3 w-3" />
              )}
              {formatDate(task.due_date)}
            </span>
          )}
          <span className="inline-flex items-center gap-0.5">
            <Paperclip className="h-3 w-3" />
            {task.attachments?.length ?? 0}
          </span>
          <span className="inline-flex items-center gap-0.5">
            <MessageSquare className="h-3 w-3" />
            {task.comments?.length ?? 0}
          </span>
        </div>
      </div>
    </div>
  );
}

function KanbanColumn({
  status,
  tasks,
  onSelectTask,
}: {
  status: TaskStatusRecord;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  tasks: any[];
  onSelectTask: (id: string) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status.id });

  return (
    <div
      ref={setNodeRef}
      className={`flex w-72 shrink-0 flex-col rounded-2xl border p-3 transition-colors ${
        isOver
          ? "border-indigo-400 bg-indigo-50/50 dark:border-indigo-600 dark:bg-indigo-950/30"
          : "border-slate-200/80 bg-slate-100/70 dark:border-slate-800 dark:bg-slate-900/50"
      }`}
    >
      <div className="mb-3 flex items-center justify-between px-1">
        <div className="flex items-center gap-2">
          <span
            className="h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: status.color }}
          />
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-700 dark:text-slate-200">
            {status.name}
          </h3>
        </div>
        <span className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-slate-600 shadow-2xs dark:bg-slate-800 dark:text-slate-300">
          {tasks.length}
        </span>
      </div>

      <div className="flex flex-1 flex-col gap-2.5 min-h-[120px]">
        {tasks.map((t) => (
          <KanbanCard key={t.id} task={t} onClick={() => onSelectTask(t.id)} />
        ))}
        {tasks.length === 0 && (
          <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-slate-300/80 p-6 text-xs text-slate-400 dark:border-slate-700">
            Drop tasks here
          </div>
        )}
      </div>
    </div>
  );
}

export function KanbanBoard({
  currentUser,
  initialTasks,
  projects,
  statuses,
  teamMembers,
  defaultViewMode = "all",
  hideHeader = false,
}: KanbanBoardProps) {
  const router = useRouter();
  const [tasks, setTasks] = useState(initialTasks);
  useEffect(() => {
    setTasks(initialTasks);
  }, [initialTasks]);
  const [viewMode, setViewMode] = useState<"all" | "my">(defaultViewMode);
  const [projectFilter, setProjectFilter] = useState("all");
  const [assigneeFilter, setAssigneeFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } })
  );

  const filtered = tasks.filter((t) => {
    if (
      viewMode === "my" &&
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      !(t.assignees ?? []).some((a: any) => a.user_id === currentUser.id)
    ) {
      return false;
    }
    if (projectFilter !== "all" && t.project_id !== projectFilter) return false;
    if (priorityFilter !== "all" && t.priority !== priorityFilter) return false;
    if (
      assigneeFilter !== "all" &&
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      !(t.assignees ?? []).some((a: any) => a.user_id === assigneeFilter)
    ) {
      return false;
    }
    return true;
  });

  async function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over) return;

    const taskId = String(active.id);
    const newStatusId = String(over.id);
    const currentTask = tasks.find((t) => t.id === taskId);
    if (!currentTask || currentTask.status_id === newStatusId) return;

    const nextStatus = statuses.find((s) => s.id === newStatusId);

    // Optimistic UI update
    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId ? { ...t, status_id: newStatusId, status: nextStatus } : t
      )
    );

    const res = await fetch(`/api/tasks/${taskId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status_id: newStatusId }),
    });

    if (!res.ok) {
      toast.error("Could not move task");
      setTasks(initialTasks);
      return;
    }

    toast.success(`Moved ${currentTask.task_number} to ${nextStatus?.name}`);
    router.refresh();
  }

  return (
    <div className="space-y-5">
      {!hideHeader && (
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Kanban Board</h1>
            <p className="text-sm text-slate-500">
              Drag and drop tasks across workflow stages. Changes sync directly to the database.
            </p>
          </div>
          {can(currentUser, "create_task") && (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" /> New Task
            </Button>
          )}
        </div>
      )}

      {!hideHeader && (
        <Card className="flex flex-wrap items-center gap-3 p-3.5">
          <div className="inline-flex rounded-lg border border-slate-200 p-0.5 dark:border-slate-700">
            <button
              onClick={() => setViewMode("all")}
              className={`rounded-md px-3 py-1 text-xs font-medium ${
                viewMode === "all"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-600 dark:text-slate-300"
              }`}
            >
              All Tasks
            </button>
            <button
              onClick={() => setViewMode("my")}
              className={`rounded-md px-3 py-1 text-xs font-medium ${
                viewMode === "my"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-600 dark:text-slate-300"
              }`}
            >
              My Tasks
            </button>
          </div>

          <Select
            className="w-44"
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
          >
            <option value="all">All Projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>

          <Select
            className="w-44"
            value={assigneeFilter}
            onChange={(e) => setAssigneeFilter(e.target.value)}
          >
            <option value="all">All Assignees</option>
            {teamMembers.map((m) => (
              <option key={m.id} value={m.id}>
                {m.full_name}
              </option>
            ))}
          </Select>

          <Select
            className="w-36"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
          >
            <option value="all">All Priorities</option>
            <option value="urgent">Urgent</option>
            <option value="high">High</option>
            <option value="normal">Normal</option>
            <option value="low">Low</option>
          </Select>
        </Card>
      )}

      <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
        <div className="flex gap-4 overflow-x-auto pb-4">
          {statuses.map((status) => (
            <KanbanColumn
              key={status.id}
              status={status}
              tasks={filtered.filter((t) => t.status_id === status.id)}
              onSelectTask={setSelectedTaskId}
            />
          ))}
        </div>
      </DndContext>

      <CreateTaskModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={() => router.refresh()}
        projects={projects}
        statuses={statuses}
        teamMembers={teamMembers}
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
          projects={projects}
        />
      )}
    </div>
  );
}
