"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, Mail, Pencil, Phone, Trash2, UserCheck, UserPlus, UserX } from "lucide-react";
import { toast } from "sonner";
import type { Department, Profile, Role } from "@/types/database";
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
} from "@/components/ui/primitives";

interface TeamClientProps {
  currentUser: Profile;
  members: Profile[];
  roles: Role[];
  departments: Department[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  tasks: any[];
}

export function TeamClient({
  currentUser,
  members,
  roles,
  departments,
  tasks,
}: TeamClientProps) {
  const router = useRouter();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [actionId, setActionId] = useState<string | null>(null);
  const [editMember, setEditMember] = useState<Profile | null>(null);
  const [editForm, setEditForm] = useState({
    roleId: "",
    designation: "",
    departmentId: "",
    weeklyCapacityHours: "40",
    whatsappNumber: "",
    callmebotApiKey: "",
  });
  const isAdmin = can(currentUser, "remove_members");

  function openEditModal(m: Profile) {
    setEditMember(m);
    setEditForm({
      roleId: m.role_id,
      designation: m.designation ?? "",
      departmentId: m.department_id ?? "",
      weeklyCapacityHours: String(m.weekly_capacity_hours ?? 40),
      whatsappNumber: m.whatsapp_number ?? m.phone ?? "",
      callmebotApiKey: m.callmebot_apikey ?? "",
    });
  }

  async function handleSaveMemberEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editMember) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/team/${editMember.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roleId: editForm.roleId,
          designation: editForm.designation,
          departmentId: editForm.departmentId || null,
          weeklyCapacityHours: Number(editForm.weeklyCapacityHours || 40),
          whatsappNumber: editForm.whatsappNumber,
          callmebotApiKey: editForm.callmebotApiKey,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Failed to update member");
        return;
      }
      toast.success(`Updated ${editMember.full_name}'s role & designation`);
      setEditMember(null);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleStatus(m: Profile) {
    const nextStatus = m.status === "active" ? "inactive" : "active";
    if (
      nextStatus === "inactive" &&
      !confirm(`Deactivate ${m.full_name}? They will immediately lose access to Burooj Workspace until reactivated.`)
    ) {
      return;
    }
    setActionId(m.id);
    try {
      const res = await fetch(`/api/team/${m.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Update failed");
        return;
      }
      toast.success(
        nextStatus === "inactive"
          ? `${m.full_name} deactivated`
          : `${m.full_name} reactivated`
      );
      router.refresh();
    } finally {
      setActionId(null);
    }
  }

  async function handleDeleteMember(m: Profile) {
    if (
      !confirm(
        `Permanently delete ${m.full_name} (${m.email})? This deletes their login account. If you want to keep their record, use Deactivate instead.`
      )
    ) {
      return;
    }
    setActionId(m.id);
    try {
      const res = await fetch(`/api/team/${m.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Delete failed");
        return;
      }
      toast.success(`${m.full_name} removed from workspace`);
      router.refresh();
    } finally {
      setActionId(null);
    }
  }
  const [form, setForm] = useState({
    fullName: "",
    email: "",
    roleId: roles.find((r) => r.slug === "designer")?.id ?? roles[0]?.id ?? "",
    departmentId: departments[0]?.id ?? "",
    designation: "",
  });

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/auth/invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Failed to invite member");
        return;
      }
      setInviteLink(data.inviteUrl);
      toast.success(
        data.emailSent
          ? "Invitation email sent!"
          : "Invitation created! Copy the link below to share."
      );
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Team Members &amp; Workload Capacity
          </h1>
          <p className="text-sm text-slate-500">
            Monitor team capacity, assigned hours, and manage role-based workspace access.
          </p>
        </div>
        {can(currentUser, "invite_members") && (
          <Button
            onClick={() => {
              setInviteLink(null);
              setInviteOpen(true);
            }}
          >
            <UserPlus className="h-4 w-4" /> Invite Member
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {members.map((m) => {
          const openTasks = tasks.filter(
            (t) =>
              !t.status?.is_terminal &&
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              (t.assignees ?? []).some((a: any) => a.user_id === m.id)
          );
          const estHours = openTasks.reduce(
            (s, t) => s + Number(t.estimated_hours ?? 0),
            0
          );
          const capacity = Number(m.weekly_capacity_hours || 40);
          const utilPct = Math.min(100, Math.round((estHours / capacity) * 100));
          const overloaded = estHours > capacity;

          return (
            <Card key={m.id} className="p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <Avatar name={m.full_name} src={m.avatar_url} size="lg" />
                  <div>
                    <h3 className="text-sm font-semibold">{m.full_name}</h3>
                    <p className="text-xs text-slate-500">
                      {m.designation ?? m.role?.name}
                    </p>
                    <Badge className="mt-1 bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                      {m.role?.name}
                    </Badge>
                  </div>
                </div>
                <Badge
                  className={
                    m.status === "inactive"
                      ? "bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
                      : overloaded
                        ? "bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300"
                        : "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                  }
                >
                  {m.status === "inactive"
                    ? "Inactive"
                    : overloaded
                      ? "Overloaded"
                      : "Available"}
                </Badge>
              </div>

              <div className="space-y-1 text-xs text-slate-500">
                <div className="flex items-center gap-2">
                  <Mail className="h-3.5 w-3.5" /> {m.email}
                </div>
                {(m.whatsapp_number || m.phone) && (
                  <div className="flex items-center gap-2">
                    <Phone className="h-3.5 w-3.5" /> {m.whatsapp_number || m.phone}
                  </div>
                )}
              </div>

              <div>
                <div className="mb-1 flex justify-between text-xs">
                  <span className="text-slate-500">
                    Workload ({openTasks.length} active tasks)
                  </span>
                  <span className="font-semibold">
                    {estHours.toFixed(1)}h / {capacity}h
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className={`h-full rounded-full ${
                      overloaded ? "bg-rose-500" : utilPct > 75 ? "bg-amber-500" : "bg-indigo-600"
                    }`}
                    style={{ width: `${utilPct}%` }}
                  />
                </div>
              </div>

              {isAdmin && m.id !== currentUser.id && (
                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={actionId === m.id}
                    onClick={() => openEditModal(m)}
                  >
                    <Pencil className="h-3.5 w-3.5 text-indigo-600" /> Edit Role
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={actionId === m.id}
                    onClick={() => handleToggleStatus(m)}
                  >
                    {m.status === "active" ? (
                      <>
                        <UserX className="h-3.5 w-3.5 text-amber-600" /> Deactivate
                      </>
                    ) : (
                      <>
                        <UserCheck className="h-3.5 w-3.5 text-emerald-600" /> Activate
                      </>
                    )}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={actionId === m.id}
                    onClick={() => handleDeleteMember(m)}
                    className="text-rose-600 hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-950/40"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </Button>
                </div>
              )}
            </Card>
          );
        })}
      </div>

      <Modal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Invite Team Member"
        description="Only invited members can join Burooj Workspace."
      >
        {inviteLink ? (
          <div className="space-y-4">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Share this secure one-time invitation link with the team member:
            </p>
            <div className="flex gap-2">
              <Input readOnly value={inviteLink} />
              <Button
                variant="outline"
                onClick={() => {
                  navigator.clipboard.writeText(inviteLink);
                  toast.success("Copied invite link!");
                }}
              >
                <Copy className="h-4 w-4" />
              </Button>
            </div>
            <div className="flex justify-end">
              <Button onClick={() => setInviteOpen(false)}>Done</Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleInvite} className="space-y-4">
            <div>
              <Label>Full Name *</Label>
              <Input
                required
                placeholder="e.g. Bilal Hassan"
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              />
            </div>
            <div>
              <Label>Work Email *</Label>
              <Input
                type="email"
                required
                placeholder="bilal@buroojinstitute.org"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <Label>Role *</Label>
                <Select
                  value={form.roleId}
                  onChange={(e) => setForm({ ...form, roleId: e.target.value })}
                >
                  {roles.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label>Department</Label>
                <Select
                  value={form.departmentId}
                  onChange={(e) => setForm({ ...form, departmentId: e.target.value })}
                >
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
            <div>
              <Label>Designation</Label>
              <Input
                placeholder="e.g. Senior Graphic Designer"
                value={form.designation}
                onChange={(e) => setForm({ ...form, designation: e.target.value })}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setInviteOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Sending..." : "Send Invitation"}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Edit Role & Designation Modal (Owner / Admin Only) */}
      <Modal
        open={Boolean(editMember)}
        onClose={() => setEditMember(null)}
        title={`Edit Member — ${editMember?.full_name ?? ""}`}
        description="Update role leverage (e.g. Owner/Admin or Manager), designation, and weekly capacity."
      >
        <form onSubmit={handleSaveMemberEdit} className="space-y-4">
          <div>
            <Label>Role &amp; Access Level *</Label>
            <Select
              value={editForm.roleId}
              onChange={(e) => setEditForm({ ...editForm, roleId: e.target.value })}
            >
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Designation</Label>
            <Input
              placeholder="e.g. Media Manager, Senior Graphic Designer..."
              value={editForm.designation}
              onChange={(e) => setEditForm({ ...editForm, designation: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Label>Department</Label>
              <Select
                value={editForm.departmentId}
                onChange={(e) => setEditForm({ ...editForm, departmentId: e.target.value })}
              >
                <option value="">None</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Weekly Capacity (Hours)</Label>
              <Input
                type="number"
                min="1"
                max="168"
                value={editForm.weeklyCapacityHours}
                onChange={(e) =>
                  setEditForm({ ...editForm, weeklyCapacityHours: e.target.value })
                }
              />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 border-t border-slate-100 pt-3 dark:border-slate-800">
            <div>
              <Label>WhatsApp Number</Label>
              <Input
                placeholder="03XXXXXXXXX or +923..."
                value={editForm.whatsappNumber}
                onChange={(e) =>
                  setEditForm({ ...editForm, whatsappNumber: e.target.value })
                }
              />
            </div>
            <div>
              <Label>CallMeBot Free WhatsApp Key</Label>
              <Input
                placeholder="e.g. 1234567"
                value={editForm.callmebotApiKey}
                onChange={(e) =>
                  setEditForm({ ...editForm, callmebotApiKey: e.target.value })
                }
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setEditMember(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Save Changes"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
