"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Calendar, FolderKanban, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import type { Department, Profile, ProjectCategory } from "@/types/database";
import { getFieldRule, type FormFieldConfig } from "@/lib/forms/form-config";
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
import { PRIORITY_STYLES, formatDate } from "@/lib/utils";

interface ProjectsClientProps {
  currentUser: Profile;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  initialProjects: any[];
  categories: ProjectCategory[];
  departments: Department[];
  teamMembers: Profile[];
  projectFormFields?: FormFieldConfig[];
}

export function ProjectsClient({
  currentUser,
  initialProjects,
  categories,
  departments,
  teamMembers,
  projectFormFields,
}: ProjectsClientProps) {
  const fName = getFieldRule(projectFormFields, "name", "Project Name");
  const fDesc = getFieldRule(projectFormFields, "description", "Description");
  const fDiv = getFieldRule(projectFormFields, "division", "Division");
  const fCat = getFieldRule(projectFormFields, "category", "Category");
  const fDept = getFieldRule(projectFormFields, "department", "Requesting Department");
  const fOwner = getFieldRule(projectFormFields, "owner", "Project Owner");
  const fPrio = getFieldRule(projectFormFields, "priority", "Priority");
  const fStat = getFieldRule(projectFormFields, "status", "Status");
  const fStart = getFieldRule(projectFormFields, "startDate", "Start Date");
  const fDue = getFieldRule(projectFormFields, "deadline", "Deadline");
  const fMembers = getFieldRule(projectFormFields, "members", "Project Members");
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [divisionFilter, setDivisionFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [createOpen, setCreateOpen] = useState(false);

  // Create form state
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [division, setDivision] = useState<"media" | "marketing">("marketing");
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? "");
  const [departmentId, setDepartmentId] = useState(departments[0]?.id ?? "");
  const [ownerId, setOwnerId] = useState(currentUser.id);
  const [startDate, setStartDate] = useState("");
  const [deadline, setDeadline] = useState("");
  const [priority, setPriority] = useState("normal");
  const [status, setStatus] = useState("active");
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const filtered = initialProjects.filter((p) => {
    if (divisionFilter !== "all" && (p.division ?? "marketing") !== divisionFilter) return false;
    if (statusFilter !== "all" && p.status !== statusFilter) return false;
    if (categoryFilter !== "all" && p.category_id !== categoryFilter) return false;
    if (
      search.trim() &&
      !`${p.name} ${p.code} ${p.description ?? ""}`
        .toLowerCase()
        .includes(search.toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          description,
          division,
          categoryId: categoryId || null,
          departmentId: departmentId || null,
          ownerId: ownerId || currentUser.id,
          startDate: startDate || null,
          deadline: deadline || null,
          priority,
          status,
          memberIds,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Failed to create project");
        return;
      }
      toast.success(`Project ${data.project.code} created`);
      setCreateOpen(false);
      setName("");
      setDescription("");
      setMemberIds([]);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Projects</h1>
          <p className="text-sm text-slate-500">
            Manage Marketing &amp; Media campaigns, Dawra coverage, and department deliverables.
          </p>
        </div>
        {can(currentUser, "create_project") && (
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" /> New Project
          </Button>
        )}
      </div>

      {/* Filters */}
      <Card className="p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              placeholder="Search projects..."
              className="pl-9"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Select value={divisionFilter} onChange={(e) => setDivisionFilter(e.target.value)}>
            <option value="all">All Divisions (Media &amp; Marketing)</option>
            <option value="marketing">Marketing</option>
            <option value="media">Media</option>
          </Select>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="all">All Statuses</option>
            <option value="planning">Planning</option>
            <option value="not_started">Not Started</option>
            <option value="active">Active</option>
            <option value="on_hold">On Hold</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </Select>
          <Select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
            <option value="all">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </div>
      </Card>

      {/* Project Cards */}
      {filtered.length === 0 ? (
        <Card className="flex flex-col items-center justify-center p-12 text-center">
          <FolderKanban className="h-10 w-10 text-slate-300" />
          <h3 className="mt-3 text-base font-semibold">No projects found</h3>
          <p className="mt-1 text-sm text-slate-500">
            Create your first project or adjust your filters.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((p) => {
            const activeTasks = (p.tasks ?? []).filter(
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              (t: any) => !t.archived_at
            );
            const completedTasks = activeTasks.filter(
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              (t: any) => t.status?.is_terminal
            );
            const pct = activeTasks.length
              ? Math.round((completedTasks.length / activeTasks.length) * 100)
              : 0;

            return (
              <Link key={p.id} href={`/projects/${p.id}`}>
                <Card className="flex h-full flex-col justify-between p-5 transition-all hover:border-indigo-300 hover:shadow-md dark:hover:border-indigo-700">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                        {p.code}
                      </span>
                      <Badge className={PRIORITY_STYLES[p.priority]?.className}>
                        {PRIORITY_STYLES[p.priority]?.label ?? p.priority}
                      </Badge>
                    </div>
                    <h3 className="mt-2 text-base font-semibold text-slate-900 dark:text-white">
                      {p.name}
                    </h3>
                    {p.description && (
                      <p className="mt-1 line-clamp-2 text-xs text-slate-500">
                        {p.description}
                      </p>
                    )}

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      <Badge
                        className={
                          p.division === "media"
                            ? "bg-purple-50 text-purple-700 dark:bg-purple-950 dark:text-purple-300"
                            : "bg-sky-50 text-sky-700 dark:bg-sky-950 dark:text-sky-300"
                        }
                      >
                        {p.division === "media" ? "Media" : "Marketing"}
                      </Badge>
                      {p.category && (
                        <Badge
                          style={{
                            backgroundColor: `${p.category.color}18`,
                            color: p.category.color,
                          }}
                        >
                          {p.category.name}
                        </Badge>
                      )}
                      <Badge className="bg-slate-100 text-slate-700 capitalize dark:bg-slate-800 dark:text-slate-300">
                        {p.status.replace("_", " ")}
                      </Badge>
                    </div>
                  </div>

                  <div className="mt-5 space-y-3 border-t border-slate-100 pt-3 dark:border-slate-800">
                    <div>
                      <div className="mb-1 flex justify-between text-xs">
                        <span className="text-slate-500">
                          {completedTasks.length}/{activeTasks.length} tasks done
                        </span>
                        <span className="font-semibold">{pct}%</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div
                          className="h-full rounded-full bg-indigo-600 transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <div className="flex items-center gap-2">
                        <Avatar
                          name={p.owner?.full_name}
                          src={p.owner?.avatar_url}
                          size="xs"
                        />
                        <span className="truncate max-w-[120px]">
                          {p.owner?.full_name ?? "Unassigned"}
                        </span>
                      </div>
                      <span className="flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5" />
                        {formatDate(p.deadline)}
                      </span>
                    </div>
                  </div>
                </Card>
              </Link>
            );
          })}
        </div>
      )}

      {/* Create Project Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create New Project"
        description="Set up a project board, timeline, and team members."
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <Label>{fName.label} *</Label>
            <Input
              required
              placeholder="e.g. Ramadan 2026 Digital Campaign"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          {fDesc.visible && (
            <div>
              <Label>
                {fDesc.label}
                {fDesc.required ? " *" : ""}
              </Label>
              <Textarea
                required={fDesc.required}
                placeholder="Goals, deliverables, and key instructions..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
          )}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {fDiv.visible && (
              <div>
                <Label>
                  {fDiv.label}
                  {fDiv.required ? " *" : ""}
                </Label>
                <Select
                  required={fDiv.required}
                  value={division}
                  onChange={(e) => setDivision(e.target.value as "media" | "marketing")}
                >
                  <option value="marketing">Marketing</option>
                  <option value="media">Media</option>
                </Select>
              </div>
            )}
            {fCat.visible && (
              <div>
                <Label>
                  {fCat.label}
                  {fCat.required ? " *" : ""}
                </Label>
                <Select
                  required={fCat.required}
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </div>
            )}
            {fDept.visible && (
              <div>
                <Label>
                  {fDept.label}
                  {fDept.required ? " *" : ""}
                </Label>
                <Select
                  required={fDept.required}
                  value={departmentId}
                  onChange={(e) => setDepartmentId(e.target.value)}
                >
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </Select>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {fOwner.visible && (
              <div>
                <Label>
                  {fOwner.label}
                  {fOwner.required ? " *" : ""}
                </Label>
                <Select
                  required={fOwner.required}
                  value={ownerId}
                  onChange={(e) => setOwnerId(e.target.value)}
                >
                  {teamMembers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.full_name}
                    </option>
                  ))}
                </Select>
              </div>
            )}
            {fPrio.visible && (
              <div>
                <Label>
                  {fPrio.label}
                  {fPrio.required ? " *" : ""}
                </Label>
                <Select
                  required={fPrio.required}
                  value={priority}
                  onChange={(e) => setPriority(e.target.value)}
                >
                  <option value="low">Low</option>
                  <option value="normal">Normal</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </Select>
              </div>
            )}
            {fStat.visible && (
              <div>
                <Label>
                  {fStat.label}
                  {fStat.required ? " *" : ""}
                </Label>
                <Select
                  required={fStat.required}
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                >
                  <option value="planning">Planning</option>
                  <option value="not_started">Not Started</option>
                  <option value="active">Active</option>
                  <option value="on_hold">On Hold</option>
                  <option value="completed">Completed</option>
                </Select>
              </div>
            )}
          </div>

          {(fStart.visible || fDue.visible) && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {fStart.visible && (
                <div>
                  <Label>
                    {fStart.label}
                    {fStart.required ? " *" : ""}
                  </Label>
                  <Input
                    type="date"
                    required={fStart.required}
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                  />
                </div>
              )}
              {fDue.visible && (
                <div>
                  <Label>
                    {fDue.label}
                    {fDue.required ? " *" : ""}
                  </Label>
                  <Input
                    type="date"
                    required={fDue.required}
                    value={deadline}
                    onChange={(e) => setDeadline(e.target.value)}
                  />
                </div>
              )}
            </div>
          )}

          {fMembers.visible && (
            <div>
              <Label>
                {fMembers.label}
                {fMembers.required ? " *" : ""}
              </Label>
              <div className="grid max-h-32 grid-cols-1 gap-1.5 overflow-y-auto rounded-lg border border-slate-200 p-2 dark:border-slate-700 sm:grid-cols-2">
                {teamMembers.map((m) => (
                  <label
                    key={m.id}
                    className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-xs hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <input
                      type="checkbox"
                      checked={memberIds.includes(m.id)}
                      onChange={() =>
                        setMemberIds((prev) =>
                          prev.includes(m.id) ? prev.filter((i) => i !== m.id) : [...prev, m.id]
                        )
                      }
                    />
                    <span>{m.full_name}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Creating..." : "Create Project"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
