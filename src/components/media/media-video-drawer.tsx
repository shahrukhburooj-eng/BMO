"use client";

import { useState } from "react";
import {
  Camera,
  CheckCircle2,
  ExternalLink,
  Film,
  Plus,
  Scissors,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import type { MediaVideo, MediaVideoClip, Profile } from "@/types/database";
import { isManagerOrAdmin } from "@/lib/permissions/rbac";
import {
  Badge,
  Button,
  Input,
  Label,
  Select,
  Textarea,
} from "@/components/ui/primitives";

const STAGES = [
  { key: "recording", label: "1. Recording" },
  { key: "long_editing", label: "2. Long Edit" },
  { key: "censor_review", label: "3. Censor" },
  { key: "clipping_briefs", label: "4. Clipping" },
  { key: "reel_production", label: "5. Reels & Approval" },
  { key: "ready_for_posting", label: "6. Posting" },
  { key: "published", label: "Published" },
] as const;

interface ClipDraft {
  title: string;
  startTimestamp: string;
  endTimestamp: string;
  thumbnailText: string;
  briefNotes: string;
}

const emptyDraft = (): ClipDraft => ({
  title: "",
  startTimestamp: "",
  endTimestamp: "",
  thumbnailText: "",
  briefNotes: "",
});

interface MediaVideoDrawerProps {
  video: MediaVideo;
  currentUser: Profile;
  teamMembers: Profile[];
  onClose: () => void;
  onUpdated: () => void;
}

export function MediaVideoDrawer({
  video: initialVideo,
  currentUser,
  teamMembers,
  onClose,
  onUpdated,
}: MediaVideoDrawerProps) {
  const manager = isManagerOrAdmin(currentUser);
  const [video, setVideo] = useState<MediaVideo>(initialVideo);
  const [saving, setSaving] = useState(false);

  // Stage 1: Cameraman sheet form
  const [videoQuality, setVideoQuality] = useState(video.video_quality ?? "");
  const [audioQuality, setAudioQuality] = useState(video.audio_quality ?? "");
  const [footageLocation, setFootageLocation] = useState(video.footage_location ?? "");
  const [footageEditorId, setFootageEditorId] = useState(video.footage_editor_id ?? "");
  const [recordingNotes, setRecordingNotes] = useState(video.recording_notes ?? "");

  // Stage 2 & 3
  const [editedVideoUrl, setEditedVideoUrl] = useState(video.edited_video_url ?? "");
  const [censorNotes, setCensorNotes] = useState(video.censor_notes ?? "");
  const [finalPublishedUrl, setFinalPublishedUrl] = useState(video.final_published_url ?? "");

  // Stage 4: Dynamic "Add More Briefs" form
  const [showBriefForm, setShowBriefForm] = useState(false);
  const [drafts, setDrafts] = useState<ClipDraft[]>([emptyDraft()]);

  // Per-clip local link/feedback edits
  const [clipEdits, setClipEdits] = useState<
    Record<string, { reelUrl: string; thumbUrl: string; postedUrl: string; feedback: string }>
  >({});

  const memberName = (id?: string | null) =>
    teamMembers.find((m) => m.id === id)?.full_name ?? "Unassigned";

  async function patchVideo(payload: Record<string, unknown>, msg?: string) {
    setSaving(true);
    try {
      const res = await fetch(`/api/media-videos/${video.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Update failed");
        return;
      }
      setVideo(data.video);
      if (msg) toast.success(msg);
      onUpdated();
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveBriefs(e: React.FormEvent) {
    e.preventDefault();
    const valid = drafts.filter((d) => d.title.trim().length >= 2);
    if (!valid.length) {
      toast.error("Add at least one clip title");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/media-videos/${video.id}/clips`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clips: valid }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Could not save clip briefs");
        return;
      }
      toast.success(`Saved ${data.clips.length} reel brief(s)!`);
      setDrafts([emptyDraft()]);
      setShowBriefForm(false);
      // Reload video + clips
      const refreshed = await fetch(`/api/media-videos/${video.id}`, { cache: "no-store" });
      if (refreshed.ok) {
        const j = await refreshed.json();
        setVideo(j.video);
      }
      onUpdated();
    } finally {
      setSaving(false);
    }
  }

  async function patchClip(clipId: string, payload: Record<string, unknown>, msg?: string) {
    setSaving(true);
    try {
      const res = await fetch(`/api/media-videos/${video.id}/clips/${clipId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Clip update failed");
        return;
      }
      setVideo((prev) => ({
        ...prev,
        clips: (prev.clips ?? []).map((c) => (c.id === clipId ? data.clip : c)),
      }));
      if (msg) toast.success(msg);
      onUpdated();
    } finally {
      setSaving(false);
    }
  }

  async function deleteClip(clipId: string) {
    if (!confirm("Remove this clip brief?")) return;
    const res = await fetch(`/api/media-videos/${video.id}/clips/${clipId}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setVideo((prev) => ({
        ...prev,
        clips: (prev.clips ?? []).filter((c) => c.id !== clipId),
      }));
      toast.success("Clip removed");
      onUpdated();
    }
  }

  const clips = [...(video.clips ?? [])].sort((a, b) => a.clip_number - b.clip_number);
  const currentStageIdx = STAGES.findIndex((s) => s.key === video.stage);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full w-full max-w-4xl flex-col bg-white shadow-2xl dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded bg-purple-100 px-2 py-0.5 font-mono text-xs font-semibold text-purple-700 dark:bg-purple-950 dark:text-purple-300">
                {video.video_code}
              </span>
              <Badge className="bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                {video.video_type}
              </Badge>
              {video.speaker_name && (
                <span className="text-xs text-slate-500">· {video.speaker_name}</span>
              )}
            </div>
            <h2 className="mt-1 text-lg font-bold text-slate-900 dark:text-white">
              {video.title}
            </h2>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose}>
            <X className="h-5 w-5" />
          </Button>
        </div>

        {/* 6-Stage Stepper */}
        <div className="flex gap-1.5 overflow-x-auto border-b border-slate-200 bg-slate-50 px-6 py-3 dark:border-slate-800 dark:bg-slate-950/60">
          {STAGES.map((st, idx) => {
            const active = st.key === video.stage;
            const passed = idx < currentStageIdx;
            return (
              <button
                key={st.key}
                type="button"
                disabled={!manager || saving}
                onClick={() => patchVideo({ stage: st.key }, `Moved to ${st.label}`)}
                className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  active
                    ? "bg-purple-600 text-white shadow-xs"
                    : passed
                      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                      : "bg-white text-slate-500 border border-slate-200 dark:border-slate-700 dark:bg-slate-900"
                }`}
              >
                {st.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 space-y-6 overflow-y-auto p-6">
          {/* STAGE 1: CAMERAMAN HANDOFF SHEET */}
          <section className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-semibold">
                <Camera className="h-4 w-4 text-purple-600" />
                Stage 1 · Cameraman Recording Sheet
              </h3>
              {manager && (
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-slate-500">Cameraman:</span>
                  <Select
                    className="h-8 w-44 text-xs"
                    value={video.cameraman_id ?? ""}
                    onChange={(e) =>
                      patchVideo({ cameraman_id: e.target.value || null }, "Cameraman updated")
                    }
                  >
                    <option value="">Unassigned</option>
                    {teamMembers.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.full_name}
                      </option>
                    ))}
                  </Select>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <div>
                <Label>Video Quality</Label>
                <Select value={videoQuality} onChange={(e) => setVideoQuality(e.target.value)}>
                  <option value="">Not rated</option>
                  <option value="Excellent">Excellent</option>
                  <option value="Good">Good</option>
                  <option value="Average">Average</option>
                  <option value="Issue Reported">Issue Reported</option>
                </Select>
              </div>
              <div>
                <Label>Audio Quality</Label>
                <Select value={audioQuality} onChange={(e) => setAudioQuality(e.target.value)}>
                  <option value="">Not rated</option>
                  <option value="Excellent">Excellent</option>
                  <option value="Good">Good</option>
                  <option value="Average">Average</option>
                  <option value="Issue Reported">Issue Reported</option>
                </Select>
              </div>
              <div>
                <Label>Which Editor Has Footage?</Label>
                <Select
                  value={footageEditorId}
                  onChange={(e) => setFootageEditorId(e.target.value)}
                >
                  <option value="">Select editor</option>
                  {teamMembers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.full_name}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label>Footage Location / Drive</Label>
                <Input
                  placeholder="Drive link or PC / HDD name"
                  value={footageLocation}
                  onChange={(e) => setFootageLocation(e.target.value)}
                />
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-end gap-3">
              <div className="flex-1">
                <Label>Cameraman Notes</Label>
                <Input
                  placeholder="Any audio/lighting note for the editor..."
                  value={recordingNotes}
                  onChange={(e) => setRecordingNotes(e.target.value)}
                />
              </div>
              <Button
                size="sm"
                variant="outline"
                disabled={saving}
                onClick={() =>
                  patchVideo(
                    {
                      video_quality: videoQuality || null,
                      audio_quality: audioQuality || null,
                      footage_editor_id: footageEditorId || null,
                      footage_location: footageLocation || null,
                      recording_notes: recordingNotes || null,
                    },
                    "Cameraman sheet saved"
                  )
                }
              >
                Save Sheet
              </Button>
              {video.stage === "recording" && (
                <Button
                  size="sm"
                  disabled={saving}
                  onClick={() =>
                    patchVideo(
                      {
                        video_quality: videoQuality || null,
                        audio_quality: audioQuality || null,
                        footage_editor_id: footageEditorId || null,
                        footage_location: footageLocation || null,
                        recording_notes: recordingNotes || null,
                        long_editor_id: video.long_editor_id || footageEditorId || null,
                        stage: "long_editing",
                      },
                      "Handed off to Long-Form Editing"
                    )
                  }
                >
                  Move to Stage 2 →
                </Button>
              )}
            </div>
          </section>

          {/* STAGE 2: LONG-FORM VIDEO EDITING */}
          <section className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-semibold">
                <Film className="h-4 w-4 text-blue-600" />
                Stage 2 · Long-Form Video Editing
              </h3>
              {manager && (
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-slate-500">Long Video Editor:</span>
                  <Select
                    className="h-8 w-48 text-xs"
                    value={video.long_editor_id ?? ""}
                    onChange={(e) =>
                      patchVideo(
                        { long_editor_id: e.target.value || null },
                        "Long editor assigned & added to My Work"
                      )
                    }
                  >
                    <option value="">Assign editor</option>
                    {teamMembers.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.full_name}
                      </option>
                    ))}
                  </Select>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-end gap-2">
              <div className="flex-1">
                <Label>Edited Long-Form Video Link (Google Drive / Frame / File URL)</Label>
                <Input
                  placeholder="https://drive.google.com/..."
                  value={editedVideoUrl}
                  onChange={(e) => setEditedVideoUrl(e.target.value)}
                />
              </div>
              {editedVideoUrl && (
                <a
                  href={editedVideoUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs font-medium hover:bg-slate-50 dark:border-slate-700"
                >
                  <ExternalLink className="h-3.5 w-3.5" /> Open
                </a>
              )}
              <Button
                size="sm"
                disabled={saving}
                onClick={() =>
                  patchVideo(
                    {
                      edited_video_url: editedVideoUrl || null,
                      stage: video.censor_required ? "censor_review" : "clipping_briefs",
                    },
                    video.censor_required
                      ? "Saved & sent to Censor Review"
                      : "Saved & moved to Clipping"
                  )
                }
              >
                Save &amp; Advance →
              </Button>
            </div>
          </section>

          {/* STAGE 3: CENSOR REVIEW (OPTIONAL) */}
          <section className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-amber-600" />
                <h3 className="text-sm font-semibold">Stage 3 · Censor Review</h3>
                <Badge
                  className={
                    video.censor_status === "approved"
                      ? "bg-emerald-50 text-emerald-700"
                      : video.censor_status === "revision_required"
                        ? "bg-rose-50 text-rose-700"
                        : video.censor_status === "not_needed"
                          ? "bg-slate-100 text-slate-600"
                          : "bg-amber-50 text-amber-700"
                  }
                >
                  {video.censor_status.replace("_", " ")}
                </Badge>
              </div>

              {manager && (
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={video.censor_required}
                      onChange={(e) =>
                        patchVideo(
                          {
                            censor_required: e.target.checked,
                            censor_status: e.target.checked ? "pending" : "not_needed",
                          },
                          e.target.checked ? "Censor review enabled" : "Censor skipped (not needed)"
                        )
                      }
                    />
                    <span>Censor Required</span>
                  </label>
                  {video.censor_required && (
                    <Select
                      className="h-8 w-44 text-xs"
                      value={video.censor_reviewer_id ?? ""}
                      onChange={(e) =>
                        patchVideo(
                          { censor_reviewer_id: e.target.value || null },
                          "Censor reviewer assigned"
                        )
                      }
                    >
                      <option value="">Assign reviewer</option>
                      {teamMembers.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.full_name}
                        </option>
                      ))}
                    </Select>
                  )}
                </div>
              )}
            </div>

            {video.censor_required && (
              <div className="flex flex-wrap items-end gap-2">
                <div className="flex-1">
                  <Label>Censor Review Notes / Timestamps to Cut</Label>
                  <Input
                    placeholder="e.g. Approved as-is, or remove 14:20-14:45..."
                    value={censorNotes}
                    onChange={(e) => setCensorNotes(e.target.value)}
                  />
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={saving}
                  onClick={() =>
                    patchVideo(
                      { censor_status: "revision_required", censor_notes: censorNotes },
                      "Returned to editor for revision"
                    )
                  }
                >
                  Request Revision
                </Button>
                <Button
                  size="sm"
                  disabled={saving}
                  onClick={() =>
                    patchVideo(
                      {
                        censor_status: "approved",
                        censor_notes: censorNotes,
                        stage: "clipping_briefs",
                      },
                      "Censor approved! Moved to Stage 4 (Clipping)"
                    )
                  }
                >
                  <CheckCircle2 className="h-3.5 w-3.5" /> Approve Censor →
                </Button>
              </div>
            )}
          </section>

          {/* STAGE 4, 5 & 6: CLIPPING BRIEFS (ADD MORE), PER-CLIP ASSIGNMENTS, MANAGER APPROVAL & POSTING */}
          <section className="rounded-xl border border-indigo-200/80 bg-indigo-50/20 p-4 dark:border-indigo-900/60 dark:bg-indigo-950/10">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-semibold">
                  <Scissors className="h-4 w-4 text-indigo-600" />
                  Stages 4–6 · Clipping Briefs, Reel Production, Manager Approval &amp; Posting ({clips.length} clips)
                </h3>
                <p className="text-xs text-slate-500">
                  Clipper adds 10–25+ reel briefs below. Manager assigns each brief to any Editor, Thumbnail Designer &amp; Publisher (auto-synced to My Work).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {manager && (
                  <Select
                    className="h-8 w-44 text-xs"
                    value={video.clipper_id ?? ""}
                    onChange={(e) =>
                      patchVideo({ clipper_id: e.target.value || null }, "Clipper assigned")
                    }
                  >
                    <option value="">Assign Clipper</option>
                    {teamMembers.map((m) => (
                      <option key={m.id} value={m.id}>
                        Clipper: {m.full_name}
                      </option>
                    ))}
                  </Select>
                )}
                <Button size="sm" onClick={() => setShowBriefForm((v) => !v)}>
                  <Plus className="h-4 w-4" />
                  {showBriefForm ? "Close Brief Form" : "Add Clip Briefs"}
                </Button>
              </div>
            </div>

            {/* Dynamic "Add More Briefs" Multi-Row Form */}
            {showBriefForm && (
              <form
                onSubmit={handleSaveBriefs}
                className="mb-5 space-y-3 rounded-xl border border-indigo-200 bg-white p-4 shadow-xs dark:border-indigo-900 dark:bg-slate-900"
              >
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold uppercase text-indigo-600">
                    Add Reel Clipping Briefs ({drafts.length} row{drafts.length > 1 ? "s" : ""})
                  </h4>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setDrafts((prev) => [...prev, emptyDraft()])}
                  >
                    <Plus className="h-3.5 w-3.5" /> Add More Brief
                  </Button>
                </div>

                {drafts.map((d, idx) => (
                  <div
                    key={idx}
                    className="rounded-lg border border-slate-200 bg-slate-50/60 p-3 space-y-2.5 dark:border-slate-800 dark:bg-slate-950/40"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                        Brief #{clips.length + idx + 1}
                      </span>
                      {drafts.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setDrafts((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="text-xs text-rose-500 hover:underline"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
                      <div className="sm:col-span-2">
                        <Input
                          required
                          placeholder="Reel Title / Hook *"
                          value={d.title}
                          onChange={(e) =>
                            setDrafts((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, title: e.target.value } : row
                              )
                            )
                          }
                        />
                      </div>
                      <Input
                        placeholder="Start (e.g. 12:15)"
                        value={d.startTimestamp}
                        onChange={(e) =>
                          setDrafts((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, startTimestamp: e.target.value } : row
                            )
                          )
                        }
                      />
                      <Input
                        placeholder="End (e.g. 13:10)"
                        value={d.endTimestamp}
                        onChange={(e) =>
                          setDrafts((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, endTimestamp: e.target.value } : row
                            )
                          )
                        }
                      />
                    </div>
                    <Input
                      placeholder="Thumbnail Text (exact heading for Graphic Designer)"
                      value={d.thumbnailText}
                      onChange={(e) =>
                        setDrafts((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, thumbnailText: e.target.value } : row
                          )
                        )
                      }
                    />
                    <Textarea
                      className="min-h-[60px]"
                      placeholder="Editor brief, caption idea, key points..."
                      value={d.briefNotes}
                      onChange={(e) =>
                        setDrafts((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, briefNotes: e.target.value } : row
                          )
                        )
                      }
                    />
                  </div>
                ))}

                <div className="flex items-center justify-between pt-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setDrafts((prev) => [...prev, emptyDraft()])}
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Another Brief
                  </Button>
                  <Button type="submit" size="sm" disabled={saving}>
                    {saving ? "Saving..." : `Save All ${drafts.length} Brief(s)`}
                  </Button>
                </div>
              </form>
            )}

            {/* Existing Clips List — Per-Clip Assignment, Approval & Posting */}
            <div className="space-y-3">
              {clips.map((c: MediaVideoClip) => {
                const local = clipEdits[c.id] ?? {
                  reelUrl: c.edited_reel_url ?? "",
                  thumbUrl: c.thumbnail_url ?? "",
                  postedUrl: c.posted_url ?? "",
                  feedback: c.manager_feedback ?? "",
                };
                const setLocal = (patch: Partial<typeof local>) =>
                  setClipEdits((prev) => ({
                    ...prev,
                    [c.id]: { ...local, ...patch },
                  }));

                return (
                  <div
                    key={c.id}
                    className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-indigo-600">
                            Clip #{c.clip_number}
                          </span>
                          <span className="text-sm font-semibold">{c.title}</span>
                          {(c.start_timestamp || c.end_timestamp) && (
                            <Badge className="bg-slate-100 font-mono text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                              {c.start_timestamp ?? "0:00"} → {c.end_timestamp ?? "—"}
                            </Badge>
                          )}
                          <Badge
                            className={
                              c.clip_status === "published"
                                ? "bg-emerald-100 text-emerald-800"
                                : c.clip_status === "approved" ||
                                    c.clip_status === "ready_for_posting"
                                  ? "bg-sky-100 text-sky-800"
                                  : c.clip_status === "revision_required"
                                    ? "bg-rose-100 text-rose-700"
                                    : "bg-amber-50 text-amber-700"
                            }
                          >
                            {c.clip_status.replaceAll("_", " ")}
                          </Badge>
                        </div>
                        <div className="mt-1 text-xs text-slate-500">
                          Clipped by <strong>{memberName(c.created_by)}</strong>
                          {c.thumbnail_text && (
                            <>
                              {" "}
                              · Thumbnail text: <strong>&quot;{c.thumbnail_text}&quot;</strong>
                            </>
                          )}
                        </div>
                        {c.brief_notes && (
                          <p className="mt-1 whitespace-pre-wrap text-xs text-slate-600 dark:text-slate-300">
                            {c.brief_notes}
                          </p>
                        )}
                      </div>
                      {manager && (
                        <button
                          type="button"
                          onClick={() => deleteClip(c.id)}
                          className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          title="Delete clip"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    {/* Per-Clip Team Assignments (Editor, Thumbnail Designer, Publisher) */}
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                      <div>
                        <Label>Reel Video Editor</Label>
                        <Select
                          disabled={!manager || saving}
                          value={c.editor_id ?? ""}
                          onChange={(e) =>
                            patchClip(
                              c.id,
                              { editor_id: e.target.value || null },
                              "Editor assigned & synced to My Work"
                            )
                          }
                        >
                          <option value="">Assign editor...</option>
                          {teamMembers.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.full_name}
                            </option>
                          ))}
                        </Select>
                      </div>
                      <div>
                        <Label>Thumbnail Designer</Label>
                        <Select
                          disabled={!manager || saving}
                          value={c.designer_id ?? ""}
                          onChange={(e) =>
                            patchClip(
                              c.id,
                              { designer_id: e.target.value || null },
                              "Designer assigned & synced to My Work"
                            )
                          }
                        >
                          <option value="">Assign designer...</option>
                          {teamMembers.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.full_name}
                            </option>
                          ))}
                        </Select>
                      </div>
                      <div>
                        <Label>Stage 6 · Posting Assignee</Label>
                        <Select
                          disabled={!manager || saving}
                          value={c.publisher_id ?? ""}
                          onChange={(e) =>
                            patchClip(
                              c.id,
                              {
                                publisher_id: e.target.value || null,
                                edited_reel_url: local.reelUrl || c.edited_reel_url || null,
                                thumbnail_url: local.thumbUrl || c.thumbnail_url || null,
                              },
                              "Publisher assigned with final video link!"
                            )
                          }
                        >
                          <option value="">Assign publisher...</option>
                          {teamMembers.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.full_name}
                            </option>
                          ))}
                        </Select>
                      </div>
                    </div>

                    {/* Deliverable Links (Final Reel + Thumbnail) */}
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div className="flex gap-1.5">
                        <Input
                          placeholder="Final Edited Reel Link (Drive/Frame)"
                          value={local.reelUrl}
                          onChange={(e) => setLocal({ reelUrl: e.target.value })}
                        />
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={saving}
                          onClick={() =>
                            patchClip(
                              c.id,
                              { edited_reel_url: local.reelUrl || null, clip_status: "manager_review" },
                              "Reel link saved & submitted for Manager Approval"
                            )
                          }
                        >
                          Submit
                        </Button>
                      </div>
                      <div className="flex gap-1.5">
                        <Input
                          placeholder="Thumbnail Link (Drive/Canva)"
                          value={local.thumbUrl}
                          onChange={(e) => setLocal({ thumbUrl: e.target.value })}
                        />
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={saving}
                          onClick={() =>
                            patchClip(
                              c.id,
                              { thumbnail_url: local.thumbUrl || null, thumbnail_status: "approved" },
                              "Thumbnail link saved"
                            )
                          }
                        >
                          Save
                        </Button>
                      </div>
                    </div>

                    {/* Stage 5 Manager Re-Approval & Stage 6 Final Live Post URL */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                      {manager ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <Input
                            placeholder="Manager approval / revision note"
                            className="h-8 w-56 text-xs"
                            value={local.feedback}
                            onChange={(e) => setLocal({ feedback: e.target.value })}
                          />
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={saving}
                            onClick={() =>
                              patchClip(
                                c.id,
                                { clip_status: "revision_required", manager_feedback: local.feedback },
                                "Revision requested from editor"
                              )
                            }
                          >
                            Revision
                          </Button>
                          <Button
                            size="sm"
                            disabled={saving}
                            onClick={() =>
                              patchClip(
                                c.id,
                                { clip_status: "ready_for_posting", manager_feedback: local.feedback },
                                "Clip approved & ready for posting!"
                              )
                            }
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" /> Approve Clip
                          </Button>
                        </div>
                      ) : (
                        <div className="text-xs text-slate-500">
                          {c.manager_feedback ? `Manager note: ${c.manager_feedback}` : ""}
                        </div>
                      )}

                      <div className="flex items-center gap-1.5">
                        <Input
                          placeholder="Live Posted Social URL"
                          className="h-8 w-48 text-xs"
                          value={local.postedUrl}
                          onChange={(e) => setLocal({ postedUrl: e.target.value })}
                        />
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={saving}
                          onClick={() =>
                            patchClip(
                              c.id,
                              { posted_url: local.postedUrl || null, clip_status: "published" },
                              "Clip marked Published!"
                            )
                          }
                        >
                          <Send className="h-3 w-3" /> Published
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}

              {clips.length === 0 && !showBriefForm && (
                <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500 dark:border-slate-700">
                  No clipping briefs added yet. Click <strong>&quot;Add Clip Briefs&quot;</strong> above to extract 10–25+ reels from this video.
                </div>
              )}
            </div>
          </section>

          {/* STAGE 6: LONG-FORM VIDEO PUBLISHING */}
          <section className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
              <Send className="h-4 w-4 text-emerald-600" />
              Stage 6 · Full Long-Form Video Publishing
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <Label>Long Video Publisher</Label>
                <Select
                  disabled={!manager || saving}
                  value={video.publisher_id ?? ""}
                  onChange={(e) =>
                    patchVideo(
                      { publisher_id: e.target.value || null },
                      "Publisher assigned & synced to My Work"
                    )
                  }
                >
                  <option value="">Assign publisher...</option>
                  {teamMembers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.full_name}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="sm:col-span-2 flex items-end gap-2">
                <div className="flex-1">
                  <Label>Final Live YouTube / Social URL</Label>
                  <Input
                    placeholder="https://youtube.com/watch?v=..."
                    value={finalPublishedUrl}
                    onChange={(e) => setFinalPublishedUrl(e.target.value)}
                  />
                </div>
                <Button
                  size="sm"
                  disabled={saving}
                  onClick={() =>
                    patchVideo(
                      {
                        final_published_url: finalPublishedUrl || null,
                        stage: "published",
                      },
                      "Long video marked Published!"
                    )
                  }
                >
                  Mark Published
                </Button>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
