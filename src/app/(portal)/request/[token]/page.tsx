"use client";

import { use, useEffect, useState } from "react";
import { CheckCircle2, Copy, MessageCircle, Send } from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  Card,
  Input,
  Label,
  Select,
  Textarea,
} from "@/components/ui/primitives";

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

interface DeptOption {
  id: string;
  name: string;
}

export default function PublicDepartmentRequestPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = use(params);
  const [departments, setDepartments] = useState<DeptOption[]>([]);
  const [submittedInfo, setSubmittedInfo] = useState<{
    requestNumber: string;
    title: string;
    departmentName: string;
    category: string;
    deliveryDate: string;
    requesterName: string;
    priority: string;
  } | null>(null);
  const [loading, setLoading] = useState(false);

  const [form, setForm] = useState({
    title: "",
    departmentId: "",
    departmentName: "",
    requesterName: "",
    requesterEmail: "",
    requesterPhone: "",
    category: "Poster Design",
    brief: "",
    requiredContent: "",
    deliveryDate: "",
    priority: "normal",
    additionalInstructions: "",
  });

  useEffect(() => {
    fetch(`/api/requests/public?token=${encodeURIComponent(token)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.departments?.length) {
          setDepartments(data.departments);
          const def =
            data.departments.find((d: DeptOption) => d.id === data.defaultDepartmentId) ??
            data.departments[0];
          if (def) {
            setForm((prev) => ({
              ...prev,
              departmentId: def.id,
              departmentName: def.name,
            }));
          }
        }
      })
      .catch(() => {});
  }, [token]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await fetch("/api/requests/public", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, ...form }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Submission failed");
        return;
      }
      setSubmittedInfo({
        requestNumber: data.requestNumber,
        title: form.title,
        departmentName: form.departmentName,
        category: form.category,
        deliveryDate: form.deliveryDate,
        requesterName: form.requesterName,
        priority: form.priority,
      });
      toast.success(`Request ${data.requestNumber} submitted`);
    } finally {
      setLoading(false);
    }
  }

  function buildWhatsAppMessage() {
    if (!submittedInfo) return "";
    const portalUrl = typeof window !== "undefined" ? `${window.location.origin}/requests` : "https://bmo-psi.vercel.app/requests";
    return `*New Department Request (${submittedInfo.requestNumber})*\n*Title:* ${submittedInfo.title}\n*Department:* ${submittedInfo.departmentName}\n*Category:* ${submittedInfo.category}\n*Priority:* ${submittedInfo.priority.toUpperCase()}\n*Delivery Date:* ${submittedInfo.deliveryDate}\n*Requested by:* ${submittedInfo.requesterName}\n\nOpen in Burooj Workspace:\n${portalUrl}`;
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-10 dark:bg-slate-950">
      <div className="mx-auto max-w-2xl">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-600 text-lg font-bold text-white">
            ب
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">
              Burooj Institute — Marketing &amp; Media Request Portal
            </h1>
            <p className="text-xs text-slate-500">
              Submit creative, design, video, and event coverage briefs directly to the Media Manager.
            </p>
          </div>
        </div>

        {submittedInfo ? (
          <Card className="p-8 text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-500" />
            <h2 className="mt-3 text-xl font-semibold">Request Received!</h2>
            <p className="mt-1 text-sm text-slate-500">
              Your tracking reference number is{" "}
              <strong className="font-mono text-indigo-600">{submittedInfo.requestNumber}</strong>{" "}
              ({submittedInfo.departmentName}).
            </p>
            <p className="mt-2 text-xs text-slate-500">
              The Marketing &amp; Media Manager has been notified via Email &amp; Workspace. You can also share this request on WhatsApp below:
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
              <a
                href={`https://wa.me/?text=${encodeURIComponent(buildWhatsAppMessage())}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-emerald-600 px-4 text-sm font-medium text-white shadow-xs transition hover:bg-emerald-700"
              >
                <MessageCircle className="h-4 w-4" />
                Share on WhatsApp
              </a>
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  navigator.clipboard.writeText(buildWhatsAppMessage());
                  toast.success("Request summary copied for WhatsApp!");
                }}
              >
                <Copy className="h-4 w-4" />
                Copy Details
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  setSubmittedInfo(null);
                  setForm({ ...form, title: "", brief: "", requiredContent: "" });
                }}
              >
                Submit Another Request
              </Button>
            </div>
          </Card>
        ) : (
          <Card className="p-6 sm:p-8">
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <Label>Request Title *</Label>
                <Input
                  required
                  placeholder="e.g. Winter Dawra Registration Poster & Reel"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <Label>Requesting Department *</Label>
                  {departments.length > 0 ? (
                    <Select
                      required
                      value={form.departmentId}
                      onChange={(e) => {
                        const selected = departments.find((d) => d.id === e.target.value);
                        setForm({
                          ...form,
                          departmentId: e.target.value,
                          departmentName: selected?.name ?? "",
                        });
                      }}
                    >
                      <option value="" disabled>
                        Select your department...
                      </option>
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </Select>
                  ) : (
                    <Input
                      required
                      placeholder="e.g. Female Wing, Academics..."
                      value={form.departmentName}
                      onChange={(e) => setForm({ ...form, departmentName: e.target.value })}
                    />
                  )}
                </div>
                <div>
                  <Label>Category *</Label>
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

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <Label>Your Name *</Label>
                  <Input
                    required
                    value={form.requesterName}
                    onChange={(e) => setForm({ ...form, requesterName: e.target.value })}
                  />
                </div>
                <div>
                  <Label>Your Email *</Label>
                  <Input
                    type="email"
                    required
                    value={form.requesterEmail}
                    onChange={(e) => setForm({ ...form, requesterEmail: e.target.value })}
                  />
                </div>
                <div>
                  <Label>Phone / WhatsApp</Label>
                  <Input
                    value={form.requesterPhone}
                    onChange={(e) => setForm({ ...form, requesterPhone: e.target.value })}
                  />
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
                  placeholder="Describe the objective, audience, dimensions, or video format needed..."
                  value={form.brief}
                  onChange={(e) => setForm({ ...form, brief: e.target.value })}
                />
              </div>

              <div>
                <Label>Required Text / Copy (Dates, Speaker Name, Venue)</Label>
                <Textarea
                  placeholder="Exact text that must appear on the poster, caption, or video..."
                  value={form.requiredContent}
                  onChange={(e) => setForm({ ...form, requiredContent: e.target.value })}
                />
              </div>

              <div>
                <Label>Additional Instructions / Reference Links</Label>
                <Textarea
                  placeholder="Google Drive links to reference images, brand notes, etc."
                  value={form.additionalInstructions}
                  onChange={(e) =>
                    setForm({ ...form, additionalInstructions: e.target.value })
                  }
                />
              </div>

              <Button type="submit" size="lg" className="w-full" disabled={loading}>
                <Send className="h-4 w-4" />
                {loading ? "Submitting Request..." : "Submit Creative Request"}
              </Button>
            </form>
          </Card>
        )}
      </div>
    </div>
  );
}
