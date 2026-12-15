"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Camera,
  CheckCircle2,
  Film,
  Plus,
  Scissors,
  ShieldCheck,
  Video,
} from "lucide-react";
import { toast } from "sonner";
import type { MediaVideo, Profile, Project } from "@/types/database";
import { isManagerOrAdmin } from "@/lib/permissions/rbac";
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
import { MediaVideoDrawer } from "@/components/media/media-video-drawer";
import { formatDate } from "@/lib/utils";

const VIDEO_TYPES = [
  "Class",
  "Dawra",
  "Jummah Khutbah",
  "Lecture",
  "Podcast",
  "Event",
  "Other",
];

const STAGE_LABELS: Record<string, { label: string; color: string }> = {
  recording: { label: "1. Recording", color: "bg-slate-100 text-slate-700" },
  long_editing: { label: "2. Long Edit", color: "bg-blue-50 text-blue-700" },
  censor_review: { label: "3. Censor Review", color: "bg-amber-50 text-amber-700" },
  clipping_briefs: { label: "4. In Clipping", color: "bg-indigo-50 text-indigo-700" },
  reel_production: { label: "5. Reels & Approval", color: "bg-purple-50 text-purple-700" },
  ready_for_posting: { label: "6. Ready to Post", color: "bg-sky-50 text-sky-700" },
  published: { label: "Published", color: "bg-emerald-50 text-emerald-700" },
};

interface MediaPipelineSectionProps {
  currentUser: Profile;
  videos: MediaVideo[];
  mediaProjects: Project[];
  teamMembers: Profile[];
  initialVideoId?: string | null;
}

export function MediaPipelineSection({
  currentUser,
  videos,
  mediaProjects,
  teamMembers,
  initialVideoId = null,
}: MediaPipelineSectionProps) {
  const router = useRouter();
  const manager = isManagerOrAdmin(currentUser);
  const [stageFilter, setStageFilter] = useState("all");
  const [selectedVideoId, setSelectedVideoId] = useState<string | null>(initialVideoId);
  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    title: "",
    videoType: "Jummah Khutbah",
    speakerName: "",
    recordingDate: "",
    projectId: "",
    cameramanId: "",
    censorRequired: true,
    recordingNotes: "",
  });

  const memberName = (id?: string | null) =>
    teamMembers.find((m) => m.id === id)?.full_name ?? "Unassigned";

  // Role-scoped videos: Managers & Owner/Admin see all videos; team members see only videos assigned to them
  const scopedVideos = useMemo(() => {
    if (manager) return videos;
    const uid = currentUser.id;
    return videos.filter(
      (v) =>
        v.cameraman_id === uid ||
        v.footage_editor_id === uid ||
        v.long_editor_id === uid ||
        v.long_thumbnail_designer_id === uid ||
        v.censor_reviewer_id === uid ||
        v.clipper_id === uid ||
        v.publisher_id === uid ||
        (v.clips ?? []).some(
          (c) =>
            c.editor_id === uid ||
            c.designer_id === uid ||
            c.publisher_id === uid ||
            c.created_by === uid
        )
    );
  }, [manager, videos, currentUser.id]);

  // Live Media Pipeline Analytics
  const analytics = useMemo(() => {
    const allClips = scopedVideos.flatMap((v) => v.clips ?? []);
    const byClipper = new Map<string, number>();
    const byEditor = new Map<string, { assigned: number; approved: number }>();
    const byDesigner = new Map<string, number>();

    for (const c of allClips) {
      if (c.created_by) {
        byClipper.set(c.created_by, (byClipper.get(c.created_by) ?? 0) + 1);
      }
      if (c.editor_id) {
        const cur = byEditor.get(c.editor_id) ?? { assigned: 0, approved: 0 };
        cur.assigned++;
        if (["approved", "ready_for_posting", "published"].includes(c.clip_status)) {
          cur.approved++;
        }
        byEditor.set(c.editor_id, cur);
      }
      if (c.designer_id && c.thumbnail_status === "approved") {
        byDesigner.set(c.designer_id, (byDesigner.get(c.designer_id) ?? 0) + 1);
      }
    }

    return {
      totalVideos: scopedVideos.length,
      inRecording: scopedVideos.filter((v) => v.stage === "recording").length,
      inLongEdit: scopedVideos.filter((v) => v.stage === "long_editing").length,
      inCensor: scopedVideos.filter((v) => v.stage === "censor_review").length,
      censoredApproved: scopedVideos.filter((v) => v.censor_status === "approved").length,
      inClipping: scopedVideos.filter((v) => v.stage === "clipping_briefs").length,
      totalClips: allClips.length,
      clipsApproved: allClips.filter((c) =>
        ["approved", "ready_for_posting", "published"].includes(c.clip_status)
      ).length,
      clipsPublished: allClips.filter((c) => c.clip_status === "published").length,
      clippers: Array.from(byClipper.entries()).map(([uid, count]) => ({
        uid,
        name: teamMembers.find((m) => m.id === uid)?.full_name ?? "Member",
        count,
      })),
      editors: Array.from(byEditor.entries()).map(([uid, stat]) => ({
        uid,
        name: teamMembers.find((m) => m.id === uid)?.full_name ?? "Member",
        ...stat,
      })),
      designers: Array.from(byDesigner.entries()).map(([uid, count]) => ({
        uid,
        name: teamMembers.find((m) => m.id === uid)?.full_name ?? "Member",
        count,
      })),
    };
  }, [scopedVideos, teamMembers]);

  const filtered = scopedVideos.filter((v) => stageFilter === "all" || v.stage === stageFilter);
  const selectedVideo = videos.find((v) => v.id === selectedVideoId) ?? null;

  async function handleCreateVideo(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/media-videos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: form.title,
          videoType: form.videoType,
          speakerName: form.speakerName || null,
          recordingDate: form.recordingDate || null,
          projectId: form.projectId || null,
          cameramanId: form.cameramanId || null,
          censorRequired: form.censorRequired,
          recordingNotes: form.recordingNotes || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Failed to create video production");
        return;
      }
      toast.success(`Created ${data.video.video_code}`);
      setCreateOpen(false);
      setForm({
        title: "",
        videoType: "Jummah Khutbah",
        speakerName: "",
        recordingDate: "",
        projectId: "",
        cameramanId: "",
        censorRequired: true,
        recordingNotes: "",
      });
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header & Action */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">Long-Form Video Production Pipeline</h2>
          <p className="text-xs text-slate-500">
            6-stage workflow: Cameraman Sheet → Long Edit → Censor → Clipping Briefs (10–25+ Reels) → Manager Approval → Posting
          </p>
        </div>
        {manager && (
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" /> New Long Video Production
          </Button>
        )}
      </div>

      {/* Live Pipeline Analytics KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Card className="p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Recording</span>
            <Camera className="h-3.5 w-3.5 text-slate-500" />
          </div>
          <div className="mt-1 text-2xl font-bold">{analytics.inRecording}</div>
        </Card>
        <Card className="p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Long Editing</span>
            <Film className="h-3.5 w-3.5 text-blue-600" />
          </div>
          <div className="mt-1 text-2xl font-bold text-blue-600">{analytics.inLongEdit}</div>
        </Card>
        <Card className="p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>In Censor</span>
            <ShieldCheck className="h-3.5 w-3.5 text-amber-600" />
          </div>
          <div className="mt-1 text-2xl font-bold text-amber-600">{analytics.inCensor}</div>
          <div className="text-[10px] text-slate-400">
            {analytics.censoredApproved} censored &amp; approved
          </div>
        </Card>
        <Card className="p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>In Clipping</span>
            <Scissors className="h-3.5 w-3.5 text-indigo-600" />
          </div>
          <div className="mt-1 text-2xl font-bold text-indigo-600">{analytics.inClipping}</div>
        </Card>
        <Card className="p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Clippings Made</span>
            <Video className="h-3.5 w-3.5 text-purple-600" />
          </div>
          <div className="mt-1 text-2xl font-bold text-purple-600">{analytics.totalClips}</div>
          <div className="text-[10px] text-slate-400">
            {analytics.clipsApproved} approved
          </div>
        </Card>
        <Card className="p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Reels Posted</span>
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
          </div>
          <div className="mt-1 text-2xl font-bold text-emerald-600">
            {analytics.clipsPublished}
          </div>
        </Card>
      </div>

      {/* Who Made How Many Clippings / Edits Breakdown */}
      {(analytics.clippers.length > 0 || analytics.editors.length > 0) && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Card className="p-4">
            <h3 className="text-xs font-semibold uppercase text-slate-500">
              Clippings Extracted By Member
            </h3>
            <div className="mt-2 space-y-1.5 text-xs">
              {analytics.clippers.map((c) => (
                <div key={c.uid} className="flex justify-between">
                  <span className="font-medium">{c.name}</span>
                  <Badge className="bg-indigo-50 text-indigo-700">{c.count} clips</Badge>
                </div>
              ))}
              {analytics.clippers.length === 0 && (
                <p className="text-slate-400">No clips logged yet.</p>
              )}
            </div>
          </Card>

          <Card className="p-4">
            <h3 className="text-xs font-semibold uppercase text-slate-500">
              Reels Assigned / Approved By Editor
            </h3>
            <div className="mt-2 space-y-1.5 text-xs">
              {analytics.editors.map((e) => (
                <div key={e.uid} className="flex justify-between">
                  <span className="font-medium">{e.name}</span>
                  <span className="text-slate-500">
                    {e.approved} / {e.assigned} approved
                  </span>
                </div>
              ))}
              {analytics.editors.length === 0 && (
                <p className="text-slate-400">No clip editors assigned yet.</p>
              )}
            </div>
          </Card>

          <Card className="p-4">
            <h3 className="text-xs font-semibold uppercase text-slate-500">
              Thumbnails Completed By Designer
            </h3>
            <div className="mt-2 space-y-1.5 text-xs">
              {analytics.designers.map((d) => (
                <div key={d.uid} className="flex justify-between">
                  <span className="font-medium">{d.name}</span>
                  <Badge className="bg-purple-50 text-purple-700">{d.count} thumbnails</Badge>
                </div>
              ))}
              {analytics.designers.length === 0 && (
                <p className="text-slate-400">No thumbnails completed yet.</p>
              )}
            </div>
          </Card>
        </div>
      )}

      {/* Stage Filter */}
      <div className="flex flex-wrap gap-1.5">
        {[["all", `All (${videos.length})`], ...Object.entries(STAGE_LABELS).map(([k, v]) => [k, v.label])].map(
          ([k, label]) => (
            <button
              key={k}
              onClick={() => setStageFilter(k)}
              className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                stageFilter === k
                  ? "bg-purple-600 text-white"
                  : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
              }`}
            >
              {label}
            </button>
          )
        )}
      </div>

      {/* Video Production List */}
      <div className="space-y-3">
        {filtered.map((v) => {
          const clipList = v.clips ?? [];
          const publishedClips = clipList.filter((c) => c.clip_status === "published").length;
          const stageInfo = STAGE_LABELS[v.stage] ?? STAGE_LABELS.recording;

          return (
            <Card
              key={v.id}
              className="cursor-pointer p-4 transition-all hover:border-purple-400 hover:shadow-md dark:hover:border-purple-600"
            >
              <div
                onClick={() => setSelectedVideoId(v.id)}
                className="flex flex-wrap items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-purple-600">
                      {v.video_code}
                    </span>
                    <Badge className={stageInfo.color}>{stageInfo.label}</Badge>
                    <Badge className="bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {v.video_type}
                    </Badge>
                    {v.censor_required && (
                      <Badge
                        className={
                          v.censor_status === "approved"
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-amber-50 text-amber-700"
                        }
                      >
                        Censor: {v.censor_status.replace("_", " ")}
                      </Badge>
                    )}
                  </div>
                  <h3 className="text-base font-semibold">{v.title}</h3>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                    {v.speaker_name && <span>Speaker: {v.speaker_name}</span>}
                    {v.recording_date && <span>Recorded: {formatDate(v.recording_date)}</span>}
                    <span>Cameraman: {memberName(v.cameraman_id)}</span>
                    <span>Long Editor: {memberName(v.long_editor_id)}</span>
                    <span>Clipper: {memberName(v.clipper_id)}</span>
                  </div>
                </div>

                <div className="text-right text-xs">
                  <div className="font-semibold text-purple-600">
                    {clipList.length} Clip Briefs
                  </div>
                  <div className="text-slate-500">{publishedClips} reels posted</div>
                  {v.video_quality && (
                    <div className="mt-1 text-[11px] text-slate-400">
                      Video: {v.video_quality} · Audio: {v.audio_quality ?? "—"}
                    </div>
                  )}
                </div>
              </div>
            </Card>
          );
        })}

        {filtered.length === 0 && (
          <Card className="p-10 text-center text-sm text-slate-500">
            No long-form video productions in this stage yet. Click{" "}
            <strong>&quot;New Long Video Production&quot;</strong> to start tracking a Class, Dawra, or Jummah Khutbah.
          </Card>
        )}
      </div>

      {/* Create Long Video Production Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="New Long-Form Video Production"
        description="Starts at Stage 1 (Cameraman Sheet) and guides the recording through Editing, Censor, Clipping, Reels Approval & Posting."
      >
        <form onSubmit={handleCreateVideo} className="space-y-4">
          <div>
            <Label>Video / Session Title *</Label>
            <Input
              required
              placeholder="e.g. Jummah Khutbah — Purification of the Heart"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Label>Video Type</Label>
              <Select
                value={form.videoType}
                onChange={(e) => setForm({ ...form, videoType: e.target.value })}
              >
                {VIDEO_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Recording Date</Label>
              <Input
                type="date"
                value={form.recordingDate}
                onChange={(e) => setForm({ ...form, recordingDate: e.target.value })}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Label>Speaker / Shaykh Name</Label>
              <Input
                placeholder="e.g. Shaykh Abdullah"
                value={form.speakerName}
                onChange={(e) => setForm({ ...form, speakerName: e.target.value })}
              />
            </div>
            <div>
              <Label>Assign Cameraman (Stage 1)</Label>
              <Select
                value={form.cameramanId}
                onChange={(e) => setForm({ ...form, cameramanId: e.target.value })}
              >
                <option value="">Select cameraman...</option>
                {teamMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.full_name}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div>
            <Label>Link to Media Project (Optional)</Label>
            <Select
              value={form.projectId}
              onChange={(e) => setForm({ ...form, projectId: e.target.value })}
            >
              <option value="">No project (Standalone video)</option>
              {mediaProjects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} — {p.name}
                </option>
              ))}
            </Select>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.censorRequired}
              onChange={(e) => setForm({ ...form, censorRequired: e.target.checked })}
            />
            <span>Requires Censor Review (Stage 3) before clipping</span>
          </label>
          <div>
            <Label>Initial Instructions / Notes</Label>
            <Textarea
              value={form.recordingNotes}
              onChange={(e) => setForm({ ...form, recordingNotes: e.target.value })}
              placeholder="Venue, camera setup, mic notes..."
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Creating..." : "Create Video Production"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* 6-Stage Interactive Pipeline Drawer */}
      {selectedVideo && (
        <MediaVideoDrawer
          key={selectedVideo.id}
          video={selectedVideo}
          currentUser={currentUser}
          teamMembers={teamMembers}
          projects={mediaProjects}
          onClose={() => setSelectedVideoId(null)}
          onUpdated={() => router.refresh()}
        />
      )}
    </div>
  );
}
