"use client";

import { use, useState } from "react";
import { CheckCircle2, Send } from "lucide-react";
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

export default function PublicDepartmentRequestPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = use(params);
  const [submittedNumber, setSubmittedNumber] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [form, setForm] = useState({
    title: "",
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
      setSubmittedNumber(data.requestNumber);
      toast.success(`Request ${data.requestNumber} submitted`);
    } finally {
      setLoading(false);
    }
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

        {submittedNumber ? (
          <Card className="p-8 text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-500" />
            <h2 className="mt-3 text-xl font-semibold">Request Received!</h2>
            <p className="mt-1 text-sm text-slate-500">
              Your tracking reference number is{" "}
              <strong className="font-mono text-indigo-600">{submittedNumber}</strong>.
            </p>
            <p className="mt-2 text-xs text-slate-500">
              The Marketing &amp; Media Manager has been notified and will review your brief shortly.
            </p>
            <Button
              className="mt-6"
              variant="outline"
              onClick={() => {
                setSubmittedNumber(null);
                setForm({ ...form, title: "", brief: "", requiredContent: "" });
              }}
            >
              Submit Another Request
            </Button>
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
                  <Input
                    required
                    placeholder="e.g. Dawah & Outreach"
                    value={form.departmentName}
                    onChange={(e) => setForm({ ...form, departmentName: e.target.value })}
                  />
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
