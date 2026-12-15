"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  FolderKanban,
  ListTodo,
  Megaphone,
  Video,
} from "lucide-react";
import type { Department, Profile, Project, TaskStatusRecord } from "@/types/database";
import { isManagerOrAdmin } from "@/lib/permissions/rbac";
import { Avatar, Badge, Card, Input, Select } from "@/components/ui/primitives";
import { formatDateTime, isOverdue } from "@/lib/utils";

interface DashboardClientProps {
  currentUser: Profile;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  projects: any[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  tasks: any[];
  statuses: TaskStatusRecord[];
  teamMembers: Profile[];
  departments: Department[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  recentActivity: any[];
}

export function DashboardClient({
  currentUser,
  projects,
  tasks,
  statuses,
  teamMembers,
  departments,
  recentActivity,
}: DashboardClientProps) {
  const showTeam = isManagerOrAdmin(currentUser);
  const [divisionFilter, setDivisionFilter] = useState<"all" | "marketing" | "media">("all");
  const [projectFilter, setProjectFilter] = useState("all");
  const [memberFilter, setMemberFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [deptFilter, setDeptFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [nowMs] = useState(() => Date.now());
  const today = new Date(nowMs).toISOString().slice(0, 10);
  const weekAhead = new Date(nowMs + 7 * 86400000).toISOString().slice(0, 10);

  const filteredProjects = useMemo(
    () =>
      projects.filter((p) => {
        if (divisionFilter !== "all" && (p.division ?? "marketing") !== divisionFilter) return false;
        if (projectFilter !== "all" && p.id !== projectFilter) return false;
        if (deptFilter !== "all" && p.department_id !== deptFilter) return false;
        return true;
      }),
    [projects, divisionFilter, projectFilter, deptFilter]
  );

  const filteredTasks = useMemo(
    () =>
      tasks.filter((t) => {
        if (divisionFilter !== "all" && (t.division ?? "marketing") !== divisionFilter) return false;
        if (projectFilter !== "all" && t.project_id !== projectFilter) return false;
        if (statusFilter !== "all" && t.status_id !== statusFilter) return false;
        if (
          deptFilter !== "all" &&
          !filteredProjects.some((p) => p.id === t.project_id)
        ) {
          return false;
        }
        if (
          memberFilter !== "all" &&
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          !(t.assignees ?? []).some((a: any) => a.user_id === memberFilter)
        ) {
          return false;
        }
        if (dateFrom && t.due_date && t.due_date < dateFrom) return false;
        if (dateTo && t.due_date && t.due_date > dateTo) return false;
        return true;
      }),
    [tasks, divisionFilter, projectFilter, statusFilter, deptFilter, filteredProjects, memberFilter, dateFrom, dateTo]
  );

  const divisionSummary = useMemo(() => {
    const calc = (div: "marketing" | "media") => {
      const divProjects = projects.filter((p) => (p.division ?? "marketing") === div);
      const divTasks = tasks.filter((t) => (t.division ?? "marketing") === div);
      const done = divTasks.filter((t) => t.status?.is_terminal).length;
      const overdue = divTasks.filter((t) => isOverdue(t.due_date, t.status?.is_terminal)).length;
      return {
        projects: divProjects.length,
        tasks: divTasks.length,
        done,
        open: divTasks.length - done,
        overdue,
        pct: divTasks.length ? Math.round((done / divTasks.length) * 100) : 0,
      };
    };
    return { marketing: calc("marketing"), media: calc("media") };
  }, [projects, tasks]);

  const stats = useMemo(() => {
    const completed = filteredTasks.filter((t) => t.status?.is_terminal);
    const inProgress = filteredTasks.filter((t) => t.status?.slug === "in_progress");
    const pending = filteredTasks.filter((t) =>
      ["pending", "to_do"].includes(t.status?.slug ?? "")
    );
    const underReview = filteredTasks.filter((t) => t.status?.slug === "under_review");
    const blocked = filteredTasks.filter((t) => t.status?.slug === "blocked");
    const overdue = filteredTasks.filter((t) =>
      isOverdue(t.due_date, t.status?.is_terminal)
    );
    const dueToday = filteredTasks.filter(
      (t) => t.due_date === today && !t.status?.is_terminal
    );
    const dueThisWeek = filteredTasks.filter(
      (t) =>
        t.due_date &&
        t.due_date >= today &&
        t.due_date <= weekAhead &&
        !t.status?.is_terminal
    );

    return {
      totalProjects: filteredProjects.length,
      activeProjects: filteredProjects.filter((p) => p.status === "active").length,
      totalTasks: filteredTasks.length,
      completed: completed.length,
      inProgress: inProgress.length,
      pending: pending.length,
      underReview: underReview.length,
      blocked: blocked.length,
      overdue: overdue.length,
      dueToday: dueToday.length,
      dueThisWeek: dueThisWeek.length,
      completionPct: filteredTasks.length
        ? Math.round((completed.length / filteredTasks.length) * 100)
        : 0,
    };
  }, [filteredTasks, filteredProjects, today, weekAhead]);

  // Chart 1 & 2: Task distribution by status
  const statusData = statuses
    .map((s) => ({
      name: s.name,
      value: filteredTasks.filter((t) => t.status_id === s.id).length,
      color: s.color,
    }))
    .filter((d) => d.value > 0);

  // Chart 3: Tasks completed per week (last 4 weeks)
  const weeklyData = useMemo(() => {
    const weeks = [3, 2, 1, 0].map((w) => {
      const end = new Date(nowMs - w * 7 * 86400000);
      const start = new Date(end.getTime() - 7 * 86400000);
      const label = `${start.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`;
      const count = filteredTasks.filter((t) => {
        if (!t.completed_at) return false;
        const c = new Date(t.completed_at).getTime();
        return c >= start.getTime() && c <= end.getTime();
      }).length;
      return { week: label, completed: count };
    });
    return weeks;
  }, [filteredTasks, nowMs]);

  // Member metrics (Charts 4, 5, 6 & Performance Cards)
  const memberMetrics = useMemo(() => {
    const scopeMembers = showTeam
      ? teamMembers
      : teamMembers.filter((m) => m.id === currentUser.id);

    return scopeMembers.map((m) => {
      const assigned = filteredTasks.filter((t) =>
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (t.assignees ?? []).some((a: any) => a.user_id === m.id)
      );
      const completed = assigned.filter((t) => t.status?.is_terminal);
      const overdue = assigned.filter((t) =>
        isOverdue(t.due_date, t.status?.is_terminal)
      );
      const underReview = assigned.filter((t) => t.status?.slug === "under_review");
      const pending = assigned.filter((t) => !t.status?.is_terminal);
      const estHours = pending.reduce((sum, t) => sum + Number(t.estimated_hours ?? 0), 0);

      return {
        member: m,
        name: m.full_name.split(" ")[0],
        assigned: assigned.length,
        completed: completed.length,
        pending: pending.length,
        overdue: overdue.length,
        underReview: underReview.length,
        completionPct: assigned.length
          ? Math.round((completed.length / assigned.length) * 100)
          : 0,
        workloadHours: Number(estHours.toFixed(1)),
      };
    });
  }, [teamMembers, filteredTasks, showTeam, currentUser.id]);

  // Chart 7: Project progress comparison
  const projectProgressData = filteredProjects.slice(0, 8).map((p) => {
    const pts = filteredTasks.filter((t) => t.project_id === p.id);
    const done = pts.filter((t) => t.status?.is_terminal).length;
    return {
      name: p.name.length > 16 ? p.name.slice(0, 16) + "…" : p.name,
      progress: pts.length ? Math.round((done / pts.length) * 100) : 0,
    };
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {showTeam ? "Executive Dashboard" : "My Performance Dashboard"}
          </h1>
          <p className="text-sm text-slate-500">
            Real-time statistics computed directly from live PostgreSQL records.
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
          {(
            [
              ["all", "All Departments"],
              ["marketing", "Marketing"],
              ["media", "Media"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              onClick={() => setDivisionFilter(k)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                divisionFilter === k
                  ? "bg-indigo-600 text-white"
                  : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Marketing & Media Separate Department Sections */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Link href="/marketing">
          <Card className="p-5 transition-all hover:border-sky-400 hover:shadow-md dark:hover:border-sky-600">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-100 text-sky-600 dark:bg-sky-950 dark:text-sky-400">
                  <Megaphone className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold">Marketing Department</h2>
                  <p className="text-xs text-slate-500">
                    Campaigns, social media, copywriting &amp; promotions
                  </p>
                </div>
              </div>
              <ArrowRight className="h-4 w-4 text-slate-400" />
            </div>
            <div className="mt-4 grid grid-cols-4 gap-2 text-center text-xs">
              <div className="rounded-lg bg-slate-50 p-2 dark:bg-slate-800/60">
                <div className="font-bold">{divisionSummary.marketing.projects}</div>
                <div className="text-[10px] text-slate-500">Projects</div>
              </div>
              <div className="rounded-lg bg-slate-50 p-2 dark:bg-slate-800/60">
                <div className="font-bold">{divisionSummary.marketing.open}</div>
                <div className="text-[10px] text-slate-500">Open</div>
              </div>
              <div className="rounded-lg bg-emerald-50 p-2 dark:bg-emerald-950/40">
                <div className="font-bold text-emerald-700 dark:text-emerald-400">
                  {divisionSummary.marketing.done}
                </div>
                <div className="text-[10px] text-slate-500">Done</div>
              </div>
              <div className="rounded-lg bg-sky-50 p-2 dark:bg-sky-950/40">
                <div className="font-bold text-sky-700 dark:text-sky-400">
                  {divisionSummary.marketing.pct}%
                </div>
                <div className="text-[10px] text-slate-500">Complete</div>
              </div>
            </div>
          </Card>
        </Link>

        <Link href="/media">
          <Card className="p-5 transition-all hover:border-purple-400 hover:shadow-md dark:hover:border-purple-600">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-100 text-purple-600 dark:bg-purple-950 dark:text-purple-400">
                  <Video className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold">Media Department</h2>
                  <p className="text-xs text-slate-500">
                    Video production, editing, design &amp; media operations
                  </p>
                </div>
              </div>
              <ArrowRight className="h-4 w-4 text-slate-400" />
            </div>
            <div className="mt-4 grid grid-cols-4 gap-2 text-center text-xs">
              <div className="rounded-lg bg-slate-50 p-2 dark:bg-slate-800/60">
                <div className="font-bold">{divisionSummary.media.projects}</div>
                <div className="text-[10px] text-slate-500">Projects</div>
              </div>
              <div className="rounded-lg bg-slate-50 p-2 dark:bg-slate-800/60">
                <div className="font-bold">{divisionSummary.media.open}</div>
                <div className="text-[10px] text-slate-500">Open</div>
              </div>
              <div className="rounded-lg bg-emerald-50 p-2 dark:bg-emerald-950/40">
                <div className="font-bold text-emerald-700 dark:text-emerald-400">
                  {divisionSummary.media.done}
                </div>
                <div className="text-[10px] text-slate-500">Done</div>
              </div>
              <div className="rounded-lg bg-purple-50 p-2 dark:bg-purple-950/40">
                <div className="font-bold text-purple-700 dark:text-purple-400">
                  {divisionSummary.media.pct}%
                </div>
                <div className="text-[10px] text-slate-500">Complete</div>
              </div>
            </div>
          </Card>
        </Link>
      </div>

      {/* Filters */}
      <Card className="p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <Select value={projectFilter} onChange={(e) => setProjectFilter(e.target.value)}>
            <option value="all">All Projects</option>
            {(projects as Project[]).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
          {showTeam && (
            <Select value={memberFilter} onChange={(e) => setMemberFilter(e.target.value)}>
              <option value="all">All Members</option>
              {teamMembers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.full_name}
                </option>
              ))}
            </Select>
          )}
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="all">All Statuses</option>
            {statuses.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
          <Select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)}>
            <option value="all">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </Select>
          <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
          <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
        </div>
      </Card>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: "Total Projects", value: stats.totalProjects, sub: `${stats.activeProjects} active`, icon: FolderKanban, color: "text-indigo-600" },
          { label: "Total Tasks", value: stats.totalTasks, sub: `${stats.completionPct}% complete`, icon: ListTodo, color: "text-slate-700 dark:text-slate-200" },
          { label: "Completed", value: stats.completed, sub: `${stats.underReview} in review`, icon: CheckCircle2, color: "text-emerald-600" },
          { label: "In Progress", value: stats.inProgress, sub: `${stats.pending} pending`, icon: Clock, color: "text-blue-600" },
          { label: "Blocked / Overdue", value: `${stats.blocked} / ${stats.overdue}`, sub: "Needs attention", icon: AlertTriangle, color: "text-rose-600" },
          { label: "Due Today / Week", value: `${stats.dueToday} / ${stats.dueThisWeek}`, sub: "Upcoming deadlines", icon: CalendarClock, color: "text-amber-600" },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <Card key={kpi.label} className="p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">{kpi.label}</span>
                <Icon className={`h-4 w-4 ${kpi.color}`} />
              </div>
              <div className={`mt-2 text-2xl font-bold ${kpi.color}`}>{kpi.value}</div>
              <div className="mt-0.5 text-[11px] text-slate-400">{kpi.sub}</div>
            </Card>
          );
        })}
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="text-sm font-semibold">Task Distribution by Status</h2>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={statusData}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={55}
                  outerRadius={90}
                  paddingAngle={3}
                >
                  {statusData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="text-sm font-semibold">Tasks Completed Per Week</h2>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weeklyData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="week" fontSize={12} />
                <YAxis allowDecimals={false} fontSize={12} />
                <Tooltip />
                <Bar dataKey="completed" fill="#4f46e5" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="text-sm font-semibold">
            Tasks Completed &amp; Overdue by Member
          </h2>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={memberMetrics}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" fontSize={12} />
                <YAxis allowDecimals={false} fontSize={12} />
                <Tooltip />
                <Bar dataKey="completed" name="Completed" fill="#10b981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="overdue" name="Overdue" fill="#ef4444" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="text-sm font-semibold">Project Progress Comparison (%)</h2>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={projectProgressData} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis type="number" domain={[0, 100]} fontSize={12} />
                <YAxis dataKey="name" type="category" width={110} fontSize={11} />
                <Tooltip />
                <Bar dataKey="progress" name="Completion %" fill="#6366f1" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Team Performance Cards */}
      <div>
        <h2 className="mb-3 text-base font-semibold">
          {showTeam ? "Team Performance & Workload" : "My Workload Summary"}
        </h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {memberMetrics.map((m) => (
            <Card key={m.member.id} className="p-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <Avatar name={m.member.full_name} src={m.member.avatar_url} size="md" />
                  <div>
                    <div className="text-sm font-semibold">{m.member.full_name}</div>
                    <div className="text-xs text-slate-500">
                      {m.member.designation ?? m.member.role?.name}
                    </div>
                  </div>
                </div>
                <Badge className="bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                  {m.completionPct}%
                </Badge>
              </div>
              <div className="mt-4 grid grid-cols-4 gap-2 text-center text-xs">
                <div className="rounded-lg bg-slate-50 p-2 dark:bg-slate-800/60">
                  <div className="font-bold">{m.assigned}</div>
                  <div className="text-[10px] text-slate-500">Assigned</div>
                </div>
                <div className="rounded-lg bg-emerald-50 p-2 dark:bg-emerald-950/40">
                  <div className="font-bold text-emerald-700 dark:text-emerald-400">
                    {m.completed}
                  </div>
                  <div className="text-[10px] text-slate-500">Done</div>
                </div>
                <div className="rounded-lg bg-rose-50 p-2 dark:bg-rose-950/40">
                  <div className="font-bold text-rose-700 dark:text-rose-400">
                    {m.overdue}
                  </div>
                  <div className="text-[10px] text-slate-500">Overdue</div>
                </div>
                <div className="rounded-lg bg-amber-50 p-2 dark:bg-amber-950/40">
                  <div className="font-bold text-amber-700 dark:text-amber-400">
                    {m.workloadHours}h
                  </div>
                  <div className="text-[10px] text-slate-500">Open Est.</div>
                </div>
              </div>
            </Card>
          ))}
        </div>
      </div>

      {/* Recent Activity */}
      <Card className="p-5">
        <h2 className="mb-3 text-sm font-semibold">Recent Activity</h2>
        <div className="space-y-2.5 text-sm">
          {recentActivity.map((a) => (
            <div
              key={a.id}
              className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2 last:border-0 dark:border-slate-800"
            >
              <span>
                <strong>{a.actor?.full_name ?? "System"}</strong>{" "}
                <span className="text-slate-600 dark:text-slate-300">{a.summary}</span>
              </span>
              <span className="text-xs text-slate-400">{formatDateTime(a.created_at)}</span>
            </div>
          ))}
          {recentActivity.length === 0 && (
            <p className="text-xs text-slate-500">No recent activity yet.</p>
          )}
        </div>
      </Card>
    </div>
  );
}
