"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRightCircle,
  Check,
  Copy,
  ExternalLink,
  Eye,
  PauseCircle,
  Pencil,
  PlayCircle,
  Plus,
  RotateCcw,
  Trash2,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import type { Department, Profile, Project } from "@/types/database";
import { can } from "@/lib/permissions/rbac";
import {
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

const CATEGORIES = [
  "Poster Design",
  "Social Media Post",
  "Carousel",
  "Video Editing",
  "Reel",
  "Event Coverage",
  "Photography",
  "Printing Material",
  "Other",
];

interface RequestsClientProps {
  currentUser: Profile;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  initialRequests: any[];
  departments: Department[];
  projects: Project[];
  teamMembers: Profile[];
  portalToken?: string | null;
}

export function RequestsClient({
  currentUser,
  initialRequests,
  departments,
  projects,
  teamMembers,
  portalToken,
}: RequestsClientProps) {
  const router = useRouter();
  const isManager = can(currentUser, "manage_department_requests");
  const [statusFilter, setStatusFilter] = useState("all");
  const [submitOpen, setSubmitOpen] = useState(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [viewTarget, setViewTarget] = useState<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [editTarget, setEditTarget] = useState<any>(null);
  const [editForm, setEditForm] = useState({
    title: "",
    category: "Poster Design",
    priority: "normal",
    deliveryDate: "",
    brief: "",
    requiredContent: "",
    additionalInstructions: "",
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [convertTarget, setConvertTarget] = useState<any>(null);

  // Submit form state
  const [form, setForm] = useState({
    title: "",
    departmentId: currentUser.department_id ?? departments[0]?.id ?? "",
    requesterName: currentUser.full_name,
    requesterEmail: currentUser.email,
    requesterPhone: currentUser.phone ?? "",
    category: "Poster Design",
    brief: "",
    requiredContent: "",
    deliveryDate: "",
    priority: "normal",
    additionalInstructions: "",
  });

  // Convert form state
  const [projectId, setProjectId] = useState("");
  const [createProject, setCreateProject] = useState(false);
  const [assigneeIds, setAssigneeIds] = useState<string[]>([]);
  const [estimatedHours, setEstimatedHours] = useState("2");
  const [busy, setBusy] = useState(false);

  const filtered = initialRequests.filter(
    (r) => statusFilter === "all" || r.status === statusFilter
  );

  function copyPortalLink() {
    if (!portalToken) return;
    const url = `${window.location.origin}/request/${portalToken}`;
    navigator.clipboard.writeText(url);
    toast.success("Secure Department Request Portal link copied!");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch("/api/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Failed to submit");
        return;
      }
      toast.success(`Submitted ${data.request.request_number}`);
      setSubmitOpen(false);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function updateStatus(id: string, status: string) {
    const res = await fetch(`/api/requests/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (!res.ok) {
      toast.error("Failed to update status");
      return;
    }
    const label = status === "reviewing" ? "Paused / On Hold" : status.replace(/_/g, " ");
    toast.success(`Request marked ${label}`);
    router.refresh();
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function openEditModal(req: any) {
    setEditTarget(req);
    setEditForm({
      title: req.title ?? "",
      category: req.category ?? "Poster Design",
      priority: req.priority ?? "normal",
      deliveryDate: req.delivery_date ?? "",
      brief: req.brief ?? "",
      requiredContent: req.required_content ?? "",
      additionalInstructions: req.additional_instructions ?? "",
    });
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/requests/${editTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "edit_request",
          ...editForm,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Failed to update request");
        return;
      }
      toast.success(
        editTarget.converted_task_id
          ? `Updated ${editTarget.request_number} & synced changes to the assigned task!`
          : `Updated ${editTarget.request_number}`
      );
      setEditTarget(null);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteRequest(id: string, reqNumber: string) {
    if (!confirm(`Delete request ${reqNumber}? This cannot be undone.`)) return;
    const res = await fetch(`/api/requests/${id}`, { method: "DELETE" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(data.error ?? "Failed to delete request");
      return;
    }
    toast.success(`Deleted ${reqNumber}`);
    router.refresh();
  }

  // Auto-match the department's project when opening Convert to Task
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function openConvertModal(req: any) {
    const deptName = (req.department_name ?? "").toLowerCase().trim();
    const matched =
      projects.find((p) => req.department_id && p.department_id === req.department_id) ??
      (deptName
        ? projects.find((p) => {
            const pName = p.name.toLowerCase();
            return pName.includes(deptName) || deptName.includes(pName.split(" ")[0]);
          })
        : undefined);
    setProjectId(matched?.id ?? "");
    setCreateProject(false);
    setConvertTarget(req);
  }

  async function handleConvert(e: React.FormEvent) {
    e.preventDefault();
    if (!convertTarget) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/requests/${convertTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "convert_to_task",
          projectId: projectId || null,
          createProject,
          assigneeIds,
          estimatedHours: Number(estimatedHours || 2),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Conversion failed");
        return;
      }
      toast.success(`Converted into task ${data.task.task_number}`);
      setConvertTarget(null);
      setAssigneeIds([]);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Internal Department Requests
          </h1>
          <p className="text-sm text-slate-500">
            Centralized creative intake replacing ad-hoc WhatsApp requests.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isManager && portalToken && (
            <Button variant="outline" onClick={copyPortalLink}>
              <Copy className="h-4 w-4" /> Copy Public Request Link
            </Button>
          )}
          <Button onClick={() => setSubmitOpen(true)}>
            <Plus className="h-4 w-4" /> Submit Request
          </Button>
        </div>
      </div>

      <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
        <Select
          className="w-52"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="all">All Statuses</option>
          <option value="submitted">Submitted</option>
          <option value="reviewing">Paused / On Hold</option>
          <option value="approved">Approved</option>
          <option value="in_production">In Production</option>
          <option value="under_review">Under Review</option>
          <option value="revision_required">Revision Required</option>
          <option value="delivered">Delivered</option>
          <option value="rejected">Rejected</option>
        </Select>
        <span className="text-xs text-slate-500">
          {filtered.length} request(s)
        </span>
      </Card>

      <div className="space-y-3">
        {filtered.map((req) => (
          <Card key={req.id} className="p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-indigo-600">
                    {req.request_number}
                  </span>
                  <Badge className="bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    {req.category}
                  </Badge>
                  <Badge className={PRIORITY_STYLES[req.priority]?.className}>
                    {PRIORITY_STYLES[req.priority]?.label}
                  </Badge>
                  <Badge
                    className={
                      req.status === "reviewing"
                        ? "bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300"
                        : req.status === "delivered"
                        ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                        : "bg-indigo-50 text-indigo-700 capitalize dark:bg-indigo-950 dark:text-indigo-300"
                    }
                  >
                    {req.status === "reviewing"
                      ? "Paused / On Hold"
                      : req.status.replace(/_/g, " ")}
                  </Badge>
                </div>
                <button
                  type="button"
                  onClick={() => setViewTarget(req)}
                  className="text-left text-base font-semibold hover:text-indigo-600 hover:underline"
                >
                  {req.title}
                </button>
                <p className="text-xs text-slate-500">
                  {req.department_name ?? "Department"} · Requested by{" "}
                  <strong>{req.requester_name}</strong> ({req.requester_email}) · Needed by{" "}
                  <strong>{formatDate(req.delivery_date)}</strong>
                </p>
                <p className="mt-2 line-clamp-3 whitespace-pre-wrap text-sm text-slate-600 dark:text-slate-300">
                  {req.brief}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setViewTarget(req)}
                >
                  <Eye className="h-3.5 w-3.5" /> Details
                </Button>

                {(isManager || req.requester_user_id === currentUser.id) && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => openEditModal(req)}
                  >
                    <Pencil className="h-3.5 w-3.5" /> Edit
                  </Button>
                )}

                {isManager && (
                  <>
                    {req.status === "submitted" && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => updateStatus(req.id, "approved")}
                        >
                          <Check className="h-3.5 w-3.5 text-emerald-600" /> Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => updateStatus(req.id, "rejected")}
                        >
                          <XCircle className="h-3.5 w-3.5 text-rose-500" /> Reject
                        </Button>
                      </>
                    )}
                    {!req.converted_task_id &&
                      ["submitted", "received", "reviewing", "approved"].includes(req.status) && (
                        <Button size="sm" onClick={() => openConvertModal(req)}>
                          <ArrowRightCircle className="h-3.5 w-3.5" /> Convert to Task
                        </Button>
                      )}
                    {["submitted", "approved", "in_production"].includes(req.status) && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => updateStatus(req.id, "reviewing")}
                        title="Pause this request for now without assigning yet"
                      >
                        <PauseCircle className="h-3.5 w-3.5 text-amber-600" /> Pause
                      </Button>
                    )}
                    {req.status === "reviewing" && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          updateStatus(
                            req.id,
                            req.converted_task_id ? "in_production" : "approved"
                          )
                        }
                      >
                        <PlayCircle className="h-3.5 w-3.5 text-emerald-600" /> Resume
                      </Button>
                    )}
                    {req.converted_task_id && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => router.push(`/tasks?taskId=${req.converted_task_id}`)}
                      >
                        <ExternalLink className="h-3.5 w-3.5" /> View Task
                      </Button>
                    )}
                    {req.status === "under_review" && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => updateStatus(req.id, "revision_required")}
                        >
                          <RotateCcw className="h-3.5 w-3.5 text-amber-600" /> Request Changes
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => updateStatus(req.id, "delivered")}
                        >
                          <Check className="h-3.5 w-3.5" /> Mark Delivered
                        </Button>
                      </>
                    )}
                  </>
                )}

                {/* Owner/Manager can always delete; Department User can only delete BEFORE it is assigned to a task */}
                {(isManager ||
                  (req.requester_user_id === currentUser.id && !req.converted_task_id)) && (
                  <button
                    type="button"
                    onClick={() => handleDeleteRequest(req.id, req.request_number)}
                    title="Delete request"
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          </Card>
        ))}

        {filtered.length === 0 && (
          <Card className="p-10 text-center text-sm text-slate-500">
            No department requests yet.
          </Card>
        )}
      </div>

      {/* Submit Request Modal */}
      <Modal
        open={submitOpen}
        onClose={() => setSubmitOpen(false)}
        title="Submit Creative Request"
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <Label>Request Title *</Label>
            <Input
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
            <div>
              <Label>Category</Label>
              <Select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Label>Required Delivery Date *</Label>
              <Input
                type="date"
                required
                value={form.deliveryDate}
                onChange={(e) => setForm({ ...form, deliveryDate: e.target.value })}
              />
            </div>
            <div>
              <Label>Priority</Label>
              <Select
                value={form.priority}
                onChange={(e) => setForm({ ...form, priority: e.target.value })}
              >
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </Select>
            </div>
          </div>
          <div>
            <Label>Detailed Brief *</Label>
            <Textarea
              required
              value={form.brief}
              onChange={(e) => setForm({ ...form, brief: e.target.value })}
            />
          </div>
          <div>
            <Label>Required Content / Text</Label>
            <Textarea
              value={form.requiredContent}
              onChange={(e) => setForm({ ...form, requiredContent: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setSubmitOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? "Submitting..." : "Submit Request"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Convert to Project / Task Modal */}
      <Modal
        open={Boolean(convertTarget)}
        onClose={() => setConvertTarget(null)}
        title={`Convert ${convertTarget?.request_number ?? ""} to Production Task`}
        description="Assign designers, editors, or executives. They will be notified immediately."
      >
        <form onSubmit={handleConvert} className="space-y-4">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={createProject}
              onChange={(e) => setCreateProject(e.target.checked)}
            />
            <span>Also create a dedicated Project for this request</span>
          </label>

          {!createProject && (
            <div>
              <Label>Attach to Existing Project (Optional)</Label>
              <Select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                <option value="">Standalone Task</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} — {p.name}
                  </option>
                ))}
              </Select>
            </div>
          )}

          <div>
            <Label>Estimated Hours</Label>
            <Input
              type="number"
              step="0.5"
              value={estimatedHours}
              onChange={(e) => setEstimatedHours(e.target.value)}
            />
          </div>

          <div>
            <Label>Assign Team Members</Label>
            <div className="grid max-h-40 grid-cols-1 gap-1.5 overflow-y-auto rounded-lg border border-slate-200 p-2 dark:border-slate-700 sm:grid-cols-2">
              {teamMembers
                .filter((m) => m.role?.slug !== "department_user")
                .map((m) => (
                <label
                  key={m.id}
                  className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-xs hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <input
                    type="checkbox"
                    checked={assigneeIds.includes(m.id)}
                    onChange={() =>
                      setAssigneeIds((prev) =>
                        prev.includes(m.id)
                          ? prev.filter((id) => id !== m.id)
                          : [...prev, m.id]
                      )
                    }
                  />
                  <span>{m.full_name}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setConvertTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? "Converting..." : "Convert & Assign"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Full Request Details Modal (inspect everything before assigning) */}
      <Modal
        open={Boolean(viewTarget)}
        onClose={() => setViewTarget(null)}
        title={viewTarget ? `${viewTarget.request_number} — ${viewTarget.title}` : "Request Details"}
        description={
          viewTarget
            ? `${viewTarget.department_name ?? "Department"} · ${viewTarget.category} · Needed by ${formatDate(viewTarget.delivery_date)}`
            : ""
        }
        maxWidth="max-w-2xl"
      >
        {viewTarget && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-900/50">
              <div>
                <span className="text-slate-400">Requested By:</span>{" "}
                <strong className="text-slate-800 dark:text-slate-100">{viewTarget.requester_name}</strong>
              </div>
              <div>
                <span className="text-slate-400">Email:</span>{" "}
                <strong className="text-slate-800 dark:text-slate-100">{viewTarget.requester_email}</strong>
              </div>
              {viewTarget.requester_phone && (
                <div>
                  <span className="text-slate-400">Phone / WhatsApp:</span>{" "}
                  <strong className="text-slate-800 dark:text-slate-100">{viewTarget.requester_phone}</strong>
                </div>
              )}
              <div>
                <span className="text-slate-400">Priority:</span>{" "}
                <strong className="uppercase text-slate-800 dark:text-slate-100">{viewTarget.priority}</strong>
              </div>
            </div>

            <div>
              <div className="mb-1 text-xs font-semibold uppercase text-slate-500">Detailed Brief</div>
              <div className="whitespace-pre-wrap rounded-xl border border-slate-200 p-3.5 text-slate-700 dark:border-slate-800 dark:text-slate-200">
                {viewTarget.brief}
              </div>
            </div>

            {viewTarget.required_content && (
              <div>
                <div className="mb-1 text-xs font-semibold uppercase text-slate-500">
                  Required Text / Copy
                </div>
                <div className="whitespace-pre-wrap rounded-xl border border-slate-200 p-3.5 text-slate-700 dark:border-slate-800 dark:text-slate-200">
                  {viewTarget.required_content}
                </div>
              </div>
            )}

            {viewTarget.additional_instructions && (
              <div>
                <div className="mb-1 text-xs font-semibold uppercase text-slate-500">
                  Additional Instructions / Reference Links
                </div>
                <div className="whitespace-pre-wrap rounded-xl border border-slate-200 p-3.5 text-slate-700 dark:border-slate-800 dark:text-slate-200">
                  {viewTarget.additional_instructions}
                </div>
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
              {(isManager || viewTarget.requester_user_id === currentUser.id) && (
                <Button
                  variant="outline"
                  onClick={() => {
                    const target = viewTarget;
                    setViewTarget(null);
                    openEditModal(target);
                  }}
                >
                  <Pencil className="h-4 w-4" /> Edit Request
                </Button>
              )}
              {isManager &&
                !viewTarget.converted_task_id &&
                ["submitted", "received", "reviewing", "approved"].includes(viewTarget.status) && (
                  <Button
                    onClick={() => {
                      const target = viewTarget;
                      setViewTarget(null);
                      openConvertModal(target);
                    }}
                  >
                    <ArrowRightCircle className="h-4 w-4" /> Convert &amp; Assign Task
                  </Button>
                )}
              {isManager &&
                viewTarget.status !== "delivered" &&
                viewTarget.status !== "rejected" && (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      const id = viewTarget.id;
                      setViewTarget(null);
                      updateStatus(id, "delivered");
                    }}
                  >
                    <Check className="h-4 w-4 text-emerald-600" /> Mark Delivered / Complete
                  </Button>
                )}
              <Button variant="outline" onClick={() => setViewTarget(null)}>
                Close
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Edit Request Modal (Requester + Manager/Owner) */}
      <Modal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={`Edit Request ${editTarget?.request_number ?? ""}`}
        description={
          editTarget?.converted_task_id
            ? "This request is already assigned — saving updates will automatically sync to the assigned task & notify the team."
            : "Update the request brief, required copy, or delivery date."
        }
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <div>
            <Label>Request Title *</Label>
            <Input
              required
              value={editForm.title}
              onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <Label>Category</Label>
              <Select
                value={editForm.category}
                onChange={(e) => setEditForm({ ...editForm, category: e.target.value })}
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Priority</Label>
              <Select
                value={editForm.priority}
                onChange={(e) => setEditForm({ ...editForm, priority: e.target.value })}
              >
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </Select>
            </div>
            <div>
              <Label>Delivery Date *</Label>
              <Input
                type="date"
                required
                value={editForm.deliveryDate}
                onChange={(e) => setEditForm({ ...editForm, deliveryDate: e.target.value })}
              />
            </div>
          </div>
          <div>
            <Label>Detailed Brief *</Label>
            <Textarea
              required
              rows={4}
              value={editForm.brief}
              onChange={(e) => setEditForm({ ...editForm, brief: e.target.value })}
            />
          </div>
          <div>
            <Label>Required Text / Copy</Label>
            <Textarea
              rows={3}
              value={editForm.requiredContent}
              onChange={(e) => setEditForm({ ...editForm, requiredContent: e.target.value })}
            />
          </div>
          <div>
            <Label>Additional Instructions / Reference Links</Label>
            <Textarea
              rows={2}
              value={editForm.additionalInstructions}
              onChange={(e) =>
                setEditForm({ ...editForm, additionalInstructions: e.target.value })
              }
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setEditTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? "Saving..." : "Save Changes"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
