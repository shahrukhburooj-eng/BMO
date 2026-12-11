"use client";

import { useMemo, useState } from "react";
import { Download, Printer } from "lucide-react";
import type { Department, Profile, Project } from "@/types/database";
import { isManagerOrAdmin } from "@/lib/permissions/rbac";
import { Button, Card, Input, Select } from "@/components/ui/primitives";
import { formatDate, isOverdue } from "@/lib/utils";

interface ReportsClientProps {
  currentUser: Profile;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  projects: any[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  tasks: any[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  requests: any[];
  teamMembers: Profile[];
  departments: Department[];
}

function exportCsv(rows: (string | number)[][], filename: string) {
  const escape = (val: string | number) => {
    let s = String(val ?? "");
    if (/^[=+\-@]/.test(s)) s = "'" + s;
    return `"${s.replaceAll('"', '""')}"`;
  };
  const csv = "\ufeff" + rows.map((r) => r.map(escape).join(",")).join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function ReportsClient({
  currentUser,
  projects,
  tasks,
  requests,
  teamMembers,
  departments,
}: ReportsClientProps) {
  const canViewAll = isManagerOrAdmin(currentUser);
  const [reportTab, setReportTab] = useState<"overall" | "employee" | "project" | "requests">("overall");
  const [selectedEmployee, setSelectedEmployee] = useState(
    canViewAll ? teamMembers[0]?.id ?? currentUser.id : currentUser.id
  );
  const [selectedProject, setSelectedProject] = useState("all");
  const [selectedDept, setSelectedDept] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  function applyRange(days: number) {
    const to = new Date().toISOString().slice(0, 10);
    const from = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
    setDateFrom(from);
    setDateTo(to);
  }

  const scopedTasks = useMemo(
    () =>
      tasks.filter((t) => {
        if (selectedProject !== "all" && t.project_id !== selectedProject) return false;
        if (dateFrom && t.created_at.slice(0, 10) < dateFrom) return false;
        if (dateTo && t.created_at.slice(0, 10) > dateTo) return false;
        return true;
      }),
    [tasks, selectedProject, dateFrom, dateTo]
  );

  // Employee report calculation
  const employeeReport = useMemo(() => {
    const emp = teamMembers.find((m) => m.id === selectedEmployee) ?? currentUser;
    const empTasks = scopedTasks.filter((t) =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (t.assignees ?? []).some((a: any) => a.user_id === emp.id)
    );
    const completed = empTasks.filter((t) => t.status?.is_terminal);
    const onTime = completed.filter(
      (t) => !t.due_date || !t.completed_at || t.completed_at.slice(0, 10) <= t.due_date
    );
    const overdue = empTasks.filter((t) => isOverdue(t.due_date, t.status?.is_terminal));
    const revisions = empTasks.filter((t) => t.status?.slug === "revision_required");
    const estHours = empTasks.reduce((s, t) => s + Number(t.estimated_hours ?? 0), 0);
    const actHours = empTasks.reduce((s, t) => s + Number(t.actual_hours ?? 0), 0);

    return {
      employee: emp,
      tasks: empTasks,
      total: empTasks.length,
      completed: completed.length,
      inProgress: empTasks.filter((t) => t.status?.slug === "in_progress").length,
      pending: empTasks.filter((t) => !t.status?.is_terminal).length,
      overdue: overdue.length,
      revisions: revisions.length,
      completionPct: empTasks.length
        ? Math.round((completed.length / empTasks.length) * 100)
        : 0,
      onTimeRate: completed.length
        ? Math.round((onTime.length / completed.length) * 100)
        : 0,
      estHours: estHours.toFixed(1),
      actHours: actHours.toFixed(1),
    };
  }, [teamMembers, selectedEmployee, scopedTasks, currentUser]);

  function handleExportCsv() {
    if (reportTab === "employee") {
      const rows: (string | number)[][] = [
        ["Burooj Workspace — Individual Employee Performance Report"],
        ["Employee", employeeReport.employee.full_name],
        ["Designation", employeeReport.employee.designation ?? ""],
        ["Total Assigned", employeeReport.total],
        ["Completed", employeeReport.completed],
        ["Overdue", employeeReport.overdue],
        ["Completion %", `${employeeReport.completionPct}%`],
        ["On-Time Rate %", `${employeeReport.onTimeRate}%`],
        ["Estimated Hours", employeeReport.estHours],
        ["Actual Hours", employeeReport.actHours],
        [],
        ["Task ID", "Title", "Status", "Priority", "Due Date", "Est. Hours", "Actual Hours"],
        ...employeeReport.tasks.map((t) => [
          t.task_number,
          t.title,
          t.status?.name ?? "",
          t.priority,
          t.due_date ?? "",
          t.estimated_hours,
          t.actual_hours,
        ]),
      ];
      exportCsv(
        rows,
        `Burooj-Employee-Report-${employeeReport.employee.full_name.replace(/\s+/g, "-")}.csv`
      );
      return;
    }

    if (reportTab === "requests") {
      const rows: (string | number)[][] = [
        ["Request ID", "Title", "Department", "Category", "Status", "Delivery Date", "Requester"],
        ...requests.map((r) => [
          r.request_number,
          r.title,
          r.department_name ?? "",
          r.category,
          r.status,
          r.delivery_date,
          r.requester_name,
        ]),
      ];
      exportCsv(rows, "Burooj-Department-Requests-Report.csv");
      return;
    }

    const rows: (string | number)[][] = [
      ["Task ID", "Title", "Project", "Status", "Priority", "Due Date", "Est. Hours", "Actual Hours"],
      ...scopedTasks.map((t) => [
        t.task_number,
        t.title,
        t.project?.name ?? "",
        t.status?.name ?? "",
        t.priority,
        t.due_date ?? "",
        t.estimated_hours,
        t.actual_hours,
      ]),
    ];
    exportCsv(rows, `Burooj-Workspace-${reportTab}-Report.csv`);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Reports &amp; Analytics</h1>
          <p className="text-sm text-slate-500">
            Management-ready performance reports with CSV &amp; printable PDF exports.
          </p>
        </div>
        <div className="no-print flex gap-2">
          <Button variant="outline" onClick={handleExportCsv}>
            <Download className="h-4 w-4" /> Export CSV
          </Button>
          <Button onClick={() => window.print()}>
            <Printer className="h-4 w-4" /> Print / Save PDF
          </Button>
        </div>
      </div>

      {/* Report Type Tabs & Filters */}
      <Card className="no-print space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-xl border border-slate-200 p-1 dark:border-slate-700">
            {(
              [
                ["overall", "Overall"],
                ["employee", "Employee"],
                ["project", "Projects"],
                ["requests", "Dept Requests"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                onClick={() => setReportTab(k)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                  reportTab === k
                    ? "bg-indigo-600 text-white"
                    : "text-slate-600 dark:text-slate-300"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" variant="outline" onClick={() => applyRange(1)}>
              Daily
            </Button>
            <Button size="sm" variant="outline" onClick={() => applyRange(7)}>
              Weekly
            </Button>
            <Button size="sm" variant="outline" onClick={() => applyRange(30)}>
              Monthly
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setDateFrom("");
                setDateTo("");
              }}
            >
              All Time
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          {reportTab === "employee" && canViewAll && (
            <Select
              value={selectedEmployee}
              onChange={(e) => setSelectedEmployee(e.target.value)}
            >
              {teamMembers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.full_name}
                </option>
              ))}
            </Select>
          )}
          <Select value={selectedProject} onChange={(e) => setSelectedProject(e.target.value)}>
            <option value="all">All Projects</option>
            {(projects as Project[]).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
          <Select value={selectedDept} onChange={(e) => setSelectedDept(e.target.value)}>
            <option value="all">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </Select>
          <div className="flex gap-2">
            <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
            <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
          </div>
        </div>
      </Card>

      {/* Report Output */}
      {reportTab === "employee" && (
        <Card className="p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between border-b border-slate-200 pb-4 dark:border-slate-800">
            <div>
              <h2 className="text-lg font-bold">{employeeReport.employee.full_name}</h2>
              <p className="text-xs text-slate-500">
                {employeeReport.employee.designation ?? employeeReport.employee.role?.name} ·{" "}
                {employeeReport.employee.email}
              </p>
            </div>
            <div className="text-right text-xs text-slate-500">
              Generated: {formatDate(new Date().toISOString())}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800/50">
              <div className="text-xs text-slate-500">Completion Rate</div>
              <div className="mt-1 text-2xl font-bold text-indigo-600">
                {employeeReport.completionPct}%
              </div>
              <div className="text-xs text-slate-400">
                {employeeReport.completed} of {employeeReport.total} tasks
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800/50">
              <div className="text-xs text-slate-500">On-Time Delivery</div>
              <div className="mt-1 text-2xl font-bold text-emerald-600">
                {employeeReport.onTimeRate}%
              </div>
              <div className="text-xs text-slate-400">{employeeReport.overdue} overdue</div>
            </div>
            <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800/50">
              <div className="text-xs text-slate-500">Estimated vs Actual</div>
              <div className="mt-1 text-2xl font-bold">
                {employeeReport.actHours}h / {employeeReport.estHours}h
              </div>
              <div className="text-xs text-slate-400">Logged vs planned</div>
            </div>
            <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800/50">
              <div className="text-xs text-slate-500">Revisions Required</div>
              <div className="mt-1 text-2xl font-bold text-amber-600">
                {employeeReport.revisions}
              </div>
              <div className="text-xs text-slate-400">{employeeReport.inProgress} in progress</div>
            </div>
          </div>
        </Card>
      )}

      {reportTab === "overall" && (
        <Card className="p-6 space-y-4">
          <h2 className="text-lg font-bold">Overall Department Summary</h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
              <div className="text-xs text-slate-500">Total Projects</div>
              <div className="mt-1 text-2xl font-bold">{projects.length}</div>
            </div>
            <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
              <div className="text-xs text-slate-500">Total Tasks</div>
              <div className="mt-1 text-2xl font-bold">{scopedTasks.length}</div>
            </div>
            <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
              <div className="text-xs text-slate-500">Completed Tasks</div>
              <div className="mt-1 text-2xl font-bold text-emerald-600">
                {scopedTasks.filter((t) => t.status?.is_terminal).length}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
              <div className="text-xs text-slate-500">Overdue Tasks</div>
              <div className="mt-1 text-2xl font-bold text-rose-600">
                {scopedTasks.filter((t) => isOverdue(t.due_date, t.status?.is_terminal)).length}
              </div>
            </div>
          </div>
        </Card>
      )}

      {reportTab === "project" && (
        <Card className="overflow-hidden">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
              <tr>
                <th className="px-4 py-3">Project</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Total Tasks</th>
                <th className="px-4 py-3">Completed</th>
                <th className="px-4 py-3">Hours Logged</th>
                <th className="px-4 py-3">Progress</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {projects.map((p) => {
                const pts = scopedTasks.filter((t) => t.project_id === p.id);
                const done = pts.filter((t) => t.status?.is_terminal).length;
                const hours = pts.reduce((s, t) => s + Number(t.actual_hours ?? 0), 0);
                return (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-medium">
                      {p.code} — {p.name}
                    </td>
                    <td className="px-4 py-3 capitalize">{p.status.replace("_", " ")}</td>
                    <td className="px-4 py-3">{pts.length}</td>
                    <td className="px-4 py-3">{done}</td>
                    <td className="px-4 py-3">{hours.toFixed(1)}h</td>
                    <td className="px-4 py-3 font-semibold">
                      {pts.length ? Math.round((done / pts.length) * 100) : 0}%
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}

      {reportTab === "requests" && (
        <Card className="p-6 space-y-4">
          <h2 className="text-lg font-bold">Internal Department Requests Report</h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
              <div className="text-xs text-slate-500">Total Received</div>
              <div className="mt-1 text-2xl font-bold">{requests.length}</div>
            </div>
            <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
              <div className="text-xs text-slate-500">Delivered</div>
              <div className="mt-1 text-2xl font-bold text-emerald-600">
                {requests.filter((r) => r.status === "delivered").length}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
              <div className="text-xs text-slate-500">In Production</div>
              <div className="mt-1 text-2xl font-bold text-indigo-600">
                {requests.filter((r) => r.status === "in_production").length}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
              <div className="text-xs text-slate-500">Pending Review</div>
              <div className="mt-1 text-2xl font-bold text-amber-600">
                {requests.filter((r) => ["submitted", "received", "reviewing"].includes(r.status)).length}
              </div>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
