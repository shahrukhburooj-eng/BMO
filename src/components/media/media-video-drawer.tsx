"use client";

import { useMemo, useState } from "react";
import {
  Camera,
  CheckCircle2,
  ExternalLink,
  Film,
  Image as ImageIcon,
  Plus,
  Scissors,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import type { MediaVideo, MediaVideoClip, Profile, Project } from "@/types/database";
import { isManagerOrAdmin } from "@/lib/permissions/rbac";
import {
  Badge,
  Button,
  Input,
  Label,
  Select,
  Textarea,
} from "@/components/ui/primitives";

type TabKey = "recording" | "long_edit" | "censor" | "clipping" | "publishing";

const TABS: Array<{ key: TabKey; label: string; shortNum: string }> = [
  { key: "recording", label: "Recording & Handover", shortNum: "1" },
  { key: "long_edit", label: "Long Edit & Thumbnail", shortNum: "2" },
  { key: "censor", label: "Censor Review", shortNum: "3" },
  { key: "clipping", label: "Clipping & Reels", shortNum: "4" },
  { key: "publishing", label: "Publish Long Video", shortNum: "5" },
];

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

function stageToTab(stage: MediaVideo["stage"]): TabKey {
  if (stage === "recording") return "recording";
  if (stage === "long_editing") return "long_edit";
  if (stage === "censor_review") return "censor";
  if (stage === "clipping_briefs" || stage === "reel_production") return "clipping";
  return "publishing";
}

interface MediaVideoDrawerProps {
  video: MediaVideo;
  currentUser: Profile;
  teamMembers: Profile[];
  projects?: Project[];
  onClose: () => void;
  onUpdated: () => void;
}

export function MediaVideoDrawer({
  video: initialVideo,
  currentUser,
  teamMembers,
  projects = [],
  onClose,
  onUpdated,
}: MediaVideoDrawerProps) {
  const manager = isManagerOrAdmin(currentUser);
  const uid = currentUser.id;
  const [video, setVideo] = useState<MediaVideo>(initialVideo);
  const [saving, setSaving] = useState(false);

  // Determine which tabs this user should see (Managers/Owner see all 5; team members see only their assigned stage(s))
  const visibleTabs = useMemo(() => {
    if (manager) return TABS;
    const allowed = new Set<TabKey>();
    if (video.cameraman_id === uid || video.footage_editor_id === uid) allowed.add("recording");
    if (video.long_editor_id === uid || video.long_thumbnail_designer_id === uid) {
      allowed.add("long_edit");
    }
    if (video.censor_reviewer_id === uid) allowed.add("censor");
    const hasMyClip = (video.clips ?? []).some(
      (c) =>
        c.editor_id === uid ||
        c.designer_id === uid ||
        c.publisher_id === uid ||
        c.created_by === uid
    );
    if (video.clipper_id === uid || hasMyClip) allowed.add("clipping");
    if (video.publisher_id === uid) allowed.add("publishing");

    const list = TABS.filter((t) => allowed.has(t.key));
    return list.length > 0 ? list : [TABS[0]];
  }, [manager, uid, video]);

  const defaultTab: TabKey = useMemo(() => {
    const preferred = stageToTab(video.stage);
    if (visibleTabs.some((t) => t.key === preferred)) return preferred;
    return visibleTabs[0]?.key ?? "recording";
  }, [video.stage, visibleTabs]);

  const [activeTab, setActiveTab] = useState<TabKey>(defaultTab);

  // Stage 1: Cameraman sheet
  const [videoQuality, setVideoQuality] = useState(video.video_quality ?? "");
  const [audioQuality, setAudioQuality] = useState(video.audio_quality ?? "");
  const [footageLocation, setFootageLocation] = useState(video.footage_location ?? "");
  const [footageEditorId, setFootageEditorId] = useState(video.footage_editor_id ?? "");
  const [handoverDate, setHandoverDate] = useState(
    video.handover_date ?? new Date().toISOString().slice(0, 10)
  );
  const [recordingNotes, setRecordingNotes] = useState(video.recording_notes ?? "");

  // Stage 2: Long Edit & Long Thumbnail
  const [editedVideoUrl, setEditedVideoUrl] = useState(video.edited_video_url ?? "");
  const [longEditBrief, setLongEditBrief] = useState(video.long_edit_brief ?? "");
  const [longEditDueDate, setLongEditDueDate] = useState(video.long_edit_due_date ?? "");
  const [longThumbnailUrl, setLongThumbnailUrl] = useState(video.long_thumbnail_url ?? "");
  const [longThumbnailText, setLongThumbnailText] = useState(video.long_thumbnail_text ?? "");
  const [longThumbnailBrief, setLongThumbnailBrief] = useState(video.long_thumbnail_brief ?? "");
  const [longThumbnailDueDate, setLongThumbnailDueDate] = useState(
    video.long_thumbnail_due_date ?? ""
  );

  const projectName = projects.find((p) => p.id === video.project_id)?.name ?? null;

  // Stage 3: Censor
  const [censorNotes, setCensorNotes] = useState(video.censor_notes ?? "");

  // Stage 4: Dynamic "Add More Briefs" form
  const [showBriefForm, setShowBriefForm] = useState(false);
  const [drafts, setDrafts] = useState<ClipDraft[]>([emptyDraft()]);

  // Stage 5: Long Video Publishing
  const [postCaption, setPostCaption] = useState(video.post_caption ?? "");
  const [finalPublishedUrl, setFinalPublishedUrl] = useState(video.final_published_url ?? "");

  // Per-clip local edits
  const [clipEdits, setClipEdits] = useState<
    Record<
      string,
      { reelUrl: string; thumbUrl: string; caption: string; postedUrl: string; feedback: string }
    >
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
        toast.error(data.error ?? "Could not update clip");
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
    setSaving(true);
    try {
      const res = await fetch(`/api/media-videos/${video.id}/clips/${clipId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        toast.error("Could not delete clip");
        return;
      }
      setVideo((prev) => ({
        ...prev,
        clips: (prev.clips ?? []).filter((c) => c.id !== clipId),
      }));
      toast.success("Clip brief removed");
      onUpdated();
    } finally {
      setSaving(false);
    }
  }

  const allClips = [...(video.clips ?? [])].sort((a, b) => a.clip_number - b.clip_number);
  const visibleClips = manager
    ? allClips
    : allClips.filter(
        (c) =>
          c.editor_id === uid ||
          c.designer_id === uid ||
          c.publisher_id === uid ||
          c.created_by === uid ||
          video.clipper_id === uid
      );

  const canAddBriefs = manager || video.clipper_id === uid;

  function getClipEdit(clip: MediaVideoClip) {
    return (
      clipEdits[clip.id] ?? {
        reelUrl: clip.edited_reel_url ?? "",
        thumbUrl: clip.thumbnail_url ?? "",
        caption: clip.post_caption ?? "",
        postedUrl: clip.posted_url ?? "",
        feedback: clip.manager_feedback ?? "",
      }
    );
  }

  function updateClipEdit(
    clipId: string,
    field: "reelUrl" | "thumbUrl" | "caption" | "postedUrl" | "feedback",
    val: string,
    clip: MediaVideoClip
  ) {
    const cur = getClipEdit(clip);
    setClipEdits((prev) => ({ ...prev, [clipId]: { ...cur, [field]: val } }));
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/50 backdrop-blur-xs">
      <div className="flex h-full w-full max-w-3xl flex-col bg-white shadow-2xl dark:bg-slate-950">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Badge className="bg-purple-100 text-purple-700">{video.video_code}</Badge>
              <Badge className="bg-slate-100 text-slate-700">{video.video_type}</Badge>
              {video.speaker_name && (
                <span className="text-xs text-slate-500">· {video.speaker_name}</span>
              )}
              {video.stage === "published" && (
                <Badge className="bg-emerald-100 text-emerald-700">Published</Badge>
              )}
            </div>
            <h2 className="mt-1 truncate text-lg font-bold text-slate-900 dark:text-white">
              {video.title}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Clean Step Tabs — One Stage Visible at a Time */}
        <div className="border-b border-slate-200 bg-slate-50/70 px-6 py-3 dark:border-slate-800 dark:bg-slate-900/50">
          <div className="flex flex-wrap items-center gap-1.5">
            {visibleTabs.map((tab) => {
              const isActive = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                    isActive
                      ? "bg-purple-600 text-white shadow-xs"
                      : "border border-slate-200 bg-white text-slate-600 hover:border-purple-300 hover:text-purple-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                  }`}
                >
                  <span
                    className={`flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold ${
                      isActive ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {tab.shortNum}
                  </span>
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Active Stage Body (Calm, Focused, Single View) */}
        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-5">
          {/* Always-visible Video & Project Context Bar for Editors, Designers & All Members */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-900/60">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-slate-600 dark:text-slate-300">
              <span>
                <strong className="text-slate-800 dark:text-slate-100">Project:</strong>{" "}
                {projectName ?? "Standalone Media Video"}
              </span>
              <span>
                <strong className="text-slate-800 dark:text-slate-100">Type:</strong>{" "}
                {video.video_type}
              </span>
              {video.speaker_name && (
                <span>
                  <strong className="text-slate-800 dark:text-slate-100">Speaker:</strong>{" "}
                  {video.speaker_name}
                </span>
              )}
              {video.recording_date && (
                <span>
                  <strong className="text-slate-800 dark:text-slate-100">Recorded:</strong>{" "}
                  {video.recording_date}
                </span>
              )}
              {video.handover_date && (
                <span>
                  <strong className="text-slate-800 dark:text-slate-100">Handover:</strong>{" "}
                  {video.handover_date}
                </span>
              )}
              {video.footage_location && (
                <span>
                  <strong className="text-slate-800 dark:text-slate-100">Footage:</strong>{" "}
                  {video.footage_location}
                </span>
              )}
            </div>
            {video.recording_notes && (
              <p className="mt-2 border-t border-slate-200/80 pt-2 text-xs text-slate-700 dark:border-slate-800 dark:text-slate-300">
                <strong className="text-slate-800 dark:text-slate-100">Production Notes:</strong>{" "}
                {video.recording_notes}
              </p>
            )}
            {video.edited_video_url && (
              <div className="mt-2 flex flex-wrap gap-3 border-t border-slate-200/80 pt-2 dark:border-slate-800">
                <a
                  href={video.edited_video_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-blue-600 hover:underline"
                >
                  <ExternalLink className="h-3 w-3" /> Open Edited Long Video
                </a>
                {video.long_thumbnail_url && (
                  <a
                    href={video.long_thumbnail_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-pink-600 hover:underline"
                  >
                    <ExternalLink className="h-3 w-3" /> Open Long Thumbnail
                  </a>
                )}
              </div>
            )}
          </div>

          {/* TAB 1: RECORDING & HANDOVER */}
          {activeTab === "recording" && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
                    <Camera className="h-4 w-4 text-purple-600" />
                    Stage 1 · Cameraman Recording & Handover Sheet
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Fill quality & handover details. Saving automatically notifies the Manager / Owner.
                  </p>
                </div>
                {manager ? (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-500">Cameraman:</span>
                    <Select
                      value={video.cameraman_id ?? ""}
                      onChange={(e) =>
                        patchVideo({ cameraman_id: e.target.value || null }, "Cameraman assigned")
                      }
                      className="h-8 w-44 text-xs"
                    >
                      <option value="">Assign cameraman</option>
                      {teamMembers.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.full_name}
                        </option>
                      ))}
                    </Select>
                  </div>
                ) : (
                  <Badge className="bg-slate-100 text-slate-700">
                    Cameraman: {memberName(video.cameraman_id)}
                  </Badge>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 p-4 sm:grid-cols-2 dark:border-slate-800">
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
                  <Label>Handover Date (to Editor)</Label>
                  <Input
                    type="date"
                    value={handoverDate}
                    onChange={(e) => setHandoverDate(e.target.value)}
                  />
                </div>
                <div>
                  <Label>Which Editor Has the Footage?</Label>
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
                <div className="sm:col-span-2">
                  <Label>Footage Location / Drive / Hard Disk</Label>
                  <Input
                    placeholder="e.g. Studio PC-2 / HDD-04 / Google Drive link..."
                    value={footageLocation}
                    onChange={(e) => setFootageLocation(e.target.value)}
                  />
                </div>
                <div className="sm:col-span-2">
                  <Label>Cameraman Notes</Label>
                  <Textarea
                    rows={2}
                    placeholder="Any audio, mic, or lighting note for the editor..."
                    value={recordingNotes}
                    onChange={(e) => setRecordingNotes(e.target.value)}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <Button
                  disabled={saving}
                  onClick={() =>
                    patchVideo(
                      {
                        video_quality: videoQuality || null,
                        audio_quality: audioQuality || null,
                        handover_date: handoverDate || null,
                        footage_location: footageLocation.trim() || null,
                        footage_editor_id: footageEditorId || null,
                        recording_notes: recordingNotes.trim() || null,
                        stage: video.stage === "recording" ? "long_editing" : video.stage,
                        _notifyEvent: "cameraman_sheet_saved",
                      },
                      "Cameraman sheet saved & Manager notified!"
                    )
                  }
                >
                  Save Sheet & Notify Manager
                </Button>
                {manager && (
                  <Button variant="secondary" onClick={() => setActiveTab("long_edit")}>
                    Next: Long Edit & Thumbnail →
                  </Button>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: LONG EDIT & LONG-FORM THUMBNAIL */}
          {activeTab === "long_edit" && (
            <div className="space-y-5">
              <div>
                <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
                  <Film className="h-4 w-4 text-blue-600" />
                  Stage 2 · Long-Form Video Edit & Thumbnail
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Assign the Long-Form Video Editor and Long-Form Thumbnail Designer (both receive tasks in My Work).
                </p>
              </div>

              {/* Quick read-only footage handoff context */}
              {(video.footage_location || video.handover_date || video.recording_notes) && (
                <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600 dark:bg-slate-900 dark:text-slate-300">
                  <span className="font-semibold text-slate-800 dark:text-slate-100">
                    Cameraman Handoff:
                  </span>{" "}
                  Handover Date: <strong>{video.handover_date ?? "—"}</strong> · Location:{" "}
                  <strong>{video.footage_location ?? "—"}</strong> · Quality:{" "}
                  <strong>
                    V:{video.video_quality ?? "—"} / A:{video.audio_quality ?? "—"}
                  </strong>
                  {video.recording_notes && <div className="mt-1">Note: {video.recording_notes}</div>}
                </div>
              )}

              {/* 2A. Long-Form Video Editing */}
              {(manager || video.long_editor_id === uid) && (
                <div className="rounded-xl border border-slate-200 p-4 space-y-3 dark:border-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900 dark:text-white">
                      Long-Form Video Edit
                    </span>
                    {manager ? (
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-slate-500">Editor:</span>
                        <Select
                          value={video.long_editor_id ?? ""}
                          onChange={(e) =>
                            patchVideo(
                              {
                                long_editor_id: e.target.value || null,
                                long_edit_brief: longEditBrief.trim() || null,
                                long_edit_due_date: longEditDueDate || null,
                                stage: video.stage === "recording" ? "long_editing" : video.stage,
                              },
                              "Long-form editor assigned & task created in My Work"
                            )
                          }
                          className="h-8 w-44 text-xs"
                        >
                          <option value="">Assign editor</option>
                          {teamMembers.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.full_name}
                            </option>
                          ))}
                        </Select>
                      </div>
                    ) : (
                      <Badge className="bg-blue-50 text-blue-700">
                        Editor: {memberName(video.long_editor_id)}
                      </Badge>
                    )}
                  </div>

                  {/* Editing Brief: Manager edits, Editor reads */}
                  {manager ? (
                    <div className="space-y-2 rounded-lg bg-blue-50/40 p-3 dark:bg-blue-950/20">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <div className="sm:col-span-2">
                          <Label className="text-xs">Editing Brief / Instructions for Editor</Label>
                          <Textarea
                            rows={2}
                            placeholder="Intro/outro style, Ayat overlays, lower-thirds, target duration, cuts..."
                            value={longEditBrief}
                            onChange={(e) => setLongEditBrief(e.target.value)}
                          />
                        </div>
                        <div>
                          <Label className="text-xs">Edit Due Date</Label>
                          <Input
                            type="date"
                            value={longEditDueDate}
                            onChange={(e) => setLongEditDueDate(e.target.value)}
                          />
                          <Button
                            size="sm"
                            variant="secondary"
                            className="mt-2 w-full"
                            disabled={saving}
                            onClick={() =>
                              patchVideo(
                                {
                                  long_edit_brief: longEditBrief.trim() || null,
                                  long_edit_due_date: longEditDueDate || null,
                                },
                                "Editing brief saved"
                              )
                            }
                          >
                            Save Brief
                          </Button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-lg border border-blue-200 bg-blue-50/60 p-3 text-xs text-slate-700 dark:border-blue-900 dark:bg-blue-950/30 dark:text-slate-200">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-blue-900 dark:text-blue-200">
                          Editing Brief & Instructions
                        </span>
                        {video.long_edit_due_date && (
                          <Badge className="bg-blue-100 text-blue-800">
                            Due: {video.long_edit_due_date}
                          </Badge>
                        )}
                      </div>
                      <p className="mt-1 whitespace-pre-wrap">
                        {video.long_edit_brief ||
                          video.recording_notes ||
                          "Edit the full recorded video cleanly with intro/outro and submit the link below."}
                      </p>
                    </div>
                  )}

                  <div>
                    <Label>Edited Long-Form Video Link (Google Drive / Frame.io / File URL)</Label>
                    <div className="flex gap-2">
                      <Input
                        placeholder="https://drive.google.com/..."
                        value={editedVideoUrl}
                        onChange={(e) => setEditedVideoUrl(e.target.value)}
                      />
                      <Button
                        disabled={saving || !editedVideoUrl.trim()}
                        onClick={() =>
                          patchVideo(
                            {
                              edited_video_url: editedVideoUrl.trim(),
                              stage: video.censor_required ? "censor_review" : "clipping_briefs",
                              _notifyEvent: "long_edit_submitted",
                            },
                            "Edited video saved & Manager notified!"
                          )
                        }
                      >
                        Save & Submit
                      </Button>
                    </div>
                  </div>
                </div>
              )}

              {/* 2B. Long-Form Thumbnail Design */}
              {(manager || video.long_thumbnail_designer_id === uid) && (
                <div className="rounded-xl border border-slate-200 p-4 space-y-3 dark:border-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white">
                      <ImageIcon className="h-4 w-4 text-pink-600" />
                      Long-Form Thumbnail
                      {video.long_thumbnail_status === "approved" && (
                        <Badge className="bg-emerald-100 text-emerald-700">Approved</Badge>
                      )}
                    </span>
                    {manager ? (
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-slate-500">Designer:</span>
                        <Select
                          value={video.long_thumbnail_designer_id ?? ""}
                          onChange={(e) =>
                            patchVideo(
                              {
                                long_thumbnail_designer_id: e.target.value || null,
                                long_thumbnail_text: longThumbnailText.trim() || null,
                                long_thumbnail_brief: longThumbnailBrief.trim() || null,
                                long_thumbnail_due_date: longThumbnailDueDate || null,
                              },
                              "Thumbnail designer assigned & task created in My Work"
                            )
                          }
                          className="h-8 w-44 text-xs"
                        >
                          <option value="">Assign designer</option>
                          {teamMembers.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.full_name}
                            </option>
                          ))}
                        </Select>
                      </div>
                    ) : (
                      <Badge className="bg-pink-50 text-pink-700">
                        Designer: {memberName(video.long_thumbnail_designer_id)}
                      </Badge>
                    )}
                  </div>

                  {/* Thumbnail Design Brief: Manager edits, Designer reads */}
                  {manager ? (
                    <div className="space-y-2 rounded-lg bg-pink-50/40 p-3 dark:bg-pink-950/20">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <div className="sm:col-span-2">
                          <Label className="text-xs">Text on Thumbnail (Headline / Arabic / Urdu)</Label>
                          <Input
                            placeholder="e.g. Heart Purification — Shaykh Hunain"
                            value={longThumbnailText}
                            onChange={(e) => setLongThumbnailText(e.target.value)}
                          />
                        </div>
                        <div>
                          <Label className="text-xs">Thumbnail Due Date</Label>
                          <Input
                            type="date"
                            value={longThumbnailDueDate}
                            onChange={(e) => setLongThumbnailDueDate(e.target.value)}
                          />
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <Textarea
                          rows={2}
                          className="flex-1"
                          placeholder="Design brief: colors, speaker photo link, reference style, dimensions (1280x720)..."
                          value={longThumbnailBrief}
                          onChange={(e) => setLongThumbnailBrief(e.target.value)}
                        />
                        <Button
                          size="sm"
                          variant="secondary"
                          className="self-end"
                          disabled={saving}
                          onClick={() =>
                            patchVideo(
                              {
                                long_thumbnail_text: longThumbnailText.trim() || null,
                                long_thumbnail_brief: longThumbnailBrief.trim() || null,
                                long_thumbnail_due_date: longThumbnailDueDate || null,
                              },
                              "Thumbnail brief saved"
                            )
                          }
                        >
                          Save Brief
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-lg border border-pink-200 bg-pink-50/60 p-3 text-xs text-slate-700 dark:border-pink-900 dark:bg-pink-950/30 dark:text-slate-200">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-pink-900 dark:text-pink-200">
                          Thumbnail Design Brief
                        </span>
                        {video.long_thumbnail_due_date && (
                          <Badge className="bg-pink-100 text-pink-800">
                            Due: {video.long_thumbnail_due_date}
                          </Badge>
                        )}
                      </div>
                      <div className="mt-1.5 space-y-1">
                        <div>
                          <strong>Text on Thumbnail:</strong>{" "}
                          {video.long_thumbnail_text || video.title}
                        </div>
                        <div>
                          <strong>Instructions / Reference:</strong>{" "}
                          <span className="whitespace-pre-wrap">
                            {video.long_thumbnail_brief ||
                              video.recording_notes ||
                              "Design a clean 16:9 YouTube thumbnail (1280×720) matching the session title & speaker above."}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  <div>
                    <Label>Long-Form Thumbnail Link (Drive / Canva / Image URL)</Label>
                    <div className="flex gap-2">
                      <Input
                        placeholder="https://drive.google.com/..."
                        value={longThumbnailUrl}
                        onChange={(e) => setLongThumbnailUrl(e.target.value)}
                      />
                      <Button
                        variant="secondary"
                        disabled={saving || !longThumbnailUrl.trim()}
                        onClick={() =>
                          patchVideo(
                            {
                              long_thumbnail_url: longThumbnailUrl.trim(),
                              long_thumbnail_status: "in_progress",
                              _notifyEvent: "long_thumbnail_submitted",
                            },
                            "Thumbnail link saved & Manager notified!"
                          )
                        }
                      >
                        Save Link
                      </Button>
                      {manager && video.long_thumbnail_url && video.long_thumbnail_status !== "approved" && (
                        <Button
                          disabled={saving}
                          onClick={() =>
                            patchVideo(
                              { long_thumbnail_status: "approved" },
                              "Long-form thumbnail approved!"
                            )
                          }
                        >
                          Approve
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {manager && (
                <div className="flex justify-end">
                  <Button variant="secondary" onClick={() => setActiveTab("censor")}>
                    Next: Censor Review →
                  </Button>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: CENSOR REVIEW */}
          {activeTab === "censor" && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
                    <ShieldCheck className="h-4 w-4 text-amber-600" />
                    Stage 3 · Censor Review
                    <Badge
                      className={
                        video.censor_status === "approved"
                          ? "bg-emerald-100 text-emerald-700"
                          : video.censor_status === "revision_required"
                          ? "bg-red-100 text-red-700"
                          : "bg-amber-100 text-amber-700"
                      }
                    >
                      {video.censor_status.replace(/_/g, " ")}
                    </Badge>
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Review edited long-form video before clipping or publishing.
                  </p>
                </div>
                {manager && (
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-1.5 text-xs text-slate-600">
                      <input
                        type="checkbox"
                        checked={video.censor_required}
                        onChange={(e) =>
                          patchVideo(
                            {
                              censor_required: e.target.checked,
                              censor_status: e.target.checked ? "pending" : "not_needed",
                              stage:
                                !e.target.checked && video.stage === "censor_review"
                                  ? "clipping_briefs"
                                  : video.stage,
                            },
                            e.target.checked ? "Censor enabled" : "Censor skipped"
                          )
                        }
                      />
                      Required
                    </label>
                    {video.censor_required && (
                      <Select
                        value={video.censor_reviewer_id ?? ""}
                        onChange={(e) =>
                          patchVideo(
                            { censor_reviewer_id: e.target.value || null },
                            "Censor reviewer assigned"
                          )
                        }
                        className="h-8 w-44 text-xs"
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

              {video.edited_video_url && (
                <a
                  href={video.edited_video_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-50 px-3 py-2 text-xs font-medium text-blue-700 hover:bg-blue-100"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open Edited Long-Form Video
                </a>
              )}

              {video.censor_required ? (
                <div className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                  <div>
                    <Label>Censor Review Notes / Timestamps to Cut</Label>
                    <Textarea
                      rows={3}
                      placeholder="e.g. Approved as-is, or remove 14:20–14:45..."
                      value={censorNotes}
                      onChange={(e) => setCensorNotes(e.target.value)}
                    />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="secondary"
                      disabled={saving}
                      onClick={() =>
                        patchVideo(
                          {
                            censor_status: "revision_required",
                            censor_notes: censorNotes.trim() || null,
                            stage: "long_editing",
                          },
                          "Sent back to Long Editor for revision"
                        )
                      }
                    >
                      Request Revision
                    </Button>
                    <Button
                      disabled={saving}
                      onClick={() =>
                        patchVideo(
                          {
                            censor_status: "approved",
                            censor_notes: censorNotes.trim() || null,
                            stage: "clipping_briefs",
                          },
                          "Censor approved! Ready for Clipping & Publishing."
                        )
                      }
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Approve Censor
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
                  Censor review is not required for this video.
                </div>
              )}

              {manager && (
                <div className="flex justify-end">
                  <Button variant="secondary" onClick={() => setActiveTab("clipping")}>
                    Next: Clipping & Reels →
                  </Button>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: CLIPPING BRIEFS, REEL PRODUCTION, APPROVAL & POSTING */}
          {activeTab === "clipping" && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
                    <Scissors className="h-4 w-4 text-indigo-600" />
                    Stage 4 · Clipping Briefs & Reels ({visibleClips.length})
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Add 10–25+ reel briefs, assign each reel to an Editor, Thumbnail Designer & Publisher.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {manager && (
                    <Select
                      value={video.clipper_id ?? ""}
                      onChange={(e) =>
                        patchVideo({ clipper_id: e.target.value || null }, "Clipper assigned")
                      }
                      className="h-8 w-40 text-xs"
                    >
                      <option value="">Assign Clipper</option>
                      {teamMembers.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.full_name}
                        </option>
                      ))}
                    </Select>
                  )}
                  {canAddBriefs && (
                    <Button
                      size="sm"
                      onClick={() => setShowBriefForm((s) => !s)}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {showBriefForm ? "Close Brief Form" : "Add Clip Briefs"}
                    </Button>
                  )}
                </div>
              </div>

              {video.edited_video_url && (
                <a
                  href={video.edited_video_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open Source Long Video
                </a>
              )}

              {/* Dynamic "+ Add More Brief" Batch Form */}
              {showBriefForm && (
                <form
                  onSubmit={handleSaveBriefs}
                  className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 dark:border-indigo-900 dark:bg-indigo-950/20"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-indigo-900 dark:text-indigo-200">
                      Add Reel Clip Briefs ({drafts.length} in batch)
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => setDrafts((d) => [...d, emptyDraft()])}
                    >
                      <Plus className="h-3.5 w-3.5" /> Add More Brief
                    </Button>
                  </div>

                  {drafts.map((draft, idx) => (
                    <div
                      key={idx}
                      className="space-y-2 rounded-lg border border-indigo-200/80 bg-white p-3 dark:border-slate-700 dark:bg-slate-900"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-600">
                          Reel Brief #{allClips.length + idx + 1}
                        </span>
                        {drafts.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setDrafts((d) => d.filter((_, i) => i !== idx))}
                            className="text-xs text-red-500 hover:underline"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                        <div className="sm:col-span-2">
                          <Input
                            required
                            placeholder="Reel title / hook *"
                            value={draft.title}
                            onChange={(e) =>
                              setDrafts((d) =>
                                d.map((item, i) =>
                                  i === idx ? { ...item, title: e.target.value } : item
                                )
                              )
                            }
                          />
                        </div>
                        <Input
                          placeholder="Start (e.g. 12:10)"
                          value={draft.startTimestamp}
                          onChange={(e) =>
                            setDrafts((d) =>
                              d.map((item, i) =>
                                i === idx ? { ...item, startTimestamp: e.target.value } : item
                              )
                            )
                          }
                        />
                        <Input
                          placeholder="End (e.g. 13:05)"
                          value={draft.endTimestamp}
                          onChange={(e) =>
                            setDrafts((d) =>
                              d.map((item, i) =>
                                i === idx ? { ...item, endTimestamp: e.target.value } : item
                              )
                            )
                          }
                        />
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <Input
                          placeholder="Thumbnail text idea"
                          value={draft.thumbnailText}
                          onChange={(e) =>
                            setDrafts((d) =>
                              d.map((item, i) =>
                                i === idx ? { ...item, thumbnailText: e.target.value } : item
                              )
                            )
                          }
                        />
                        <Input
                          placeholder="Editing / B-roll / subtitle brief..."
                          value={draft.briefNotes}
                          onChange={(e) =>
                            setDrafts((d) =>
                              d.map((item, i) =>
                                i === idx ? { ...item, briefNotes: e.target.value } : item
                              )
                            )
                          }
                        />
                      </div>
                    </div>
                  ))}

                  <div className="flex items-center justify-between pt-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => setDrafts((d) => [...d, emptyDraft()])}
                    >
                      <Plus className="h-3.5 w-3.5" /> Add Another Reel
                    </Button>
                    <Button type="submit" size="sm" disabled={saving}>
                      {saving ? "Saving..." : `Save ${drafts.length} Brief(s)`}
                    </Button>
                  </div>
                </form>
              )}

              {/* Clips List */}
              {visibleClips.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
                  No reel briefs assigned here yet.
                </div>
              ) : (
                <div className="space-y-3">
                  {visibleClips.map((clip) => {
                    const edit = getClipEdit(clip);
                    const isMyEdit = manager || clip.editor_id === uid;
                    const isMyDesign = manager || clip.designer_id === uid;
                    const isMyPublish = manager || clip.publisher_id === uid;

                    return (
                      <div
                        key={clip.id}
                        className="rounded-xl border border-slate-200 p-4 space-y-3 dark:border-slate-800"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge className="bg-indigo-100 text-indigo-700">
                                Clip #{clip.clip_number}
                              </Badge>
                              <span className="text-sm font-semibold text-slate-900 dark:text-white">
                                {clip.title}
                              </span>
                              {(clip.start_timestamp || clip.end_timestamp) && (
                                <span className="text-xs text-slate-500">
                                  ({clip.start_timestamp ?? "?"} – {clip.end_timestamp ?? "?"})
                                </span>
                              )}
                              <Badge
                                className={
                                  clip.clip_status === "published"
                                    ? "bg-emerald-100 text-emerald-700"
                                    : clip.clip_status === "approved" ||
                                      clip.clip_status === "ready_for_posting"
                                    ? "bg-sky-100 text-sky-700"
                                    : clip.clip_status === "revision_required"
                                    ? "bg-red-100 text-red-700"
                                    : "bg-slate-100 text-slate-700"
                                }
                              >
                                {clip.clip_status.replace(/_/g, " ")}
                              </Badge>
                            </div>
                            {clip.brief_notes && (
                              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                                Brief: {clip.brief_notes}
                              </p>
                            )}
                            {clip.thumbnail_text && (
                              <p className="text-xs text-purple-700 dark:text-purple-300">
                                Thumbnail Text: &ldquo;{clip.thumbnail_text}&rdquo;
                              </p>
                            )}
                          </div>
                          {manager && (
                            <button
                              onClick={() => deleteClip(clip.id)}
                              className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>

                        {/* Manager Per-Clip Assignments */}
                        {manager && (
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                            <div>
                              <Label className="text-[11px]">Reel Editor</Label>
                              <Select
                                value={clip.editor_id ?? ""}
                                onChange={(e) =>
                                  patchClip(
                                    clip.id,
                                    { editor_id: e.target.value || null },
                                    `Clip #${clip.clip_number} editor assigned`
                                  )
                                }
                                className="h-8 text-xs"
                              >
                                <option value="">Assign editor</option>
                                {teamMembers.map((m) => (
                                  <option key={m.id} value={m.id}>
                                    {m.full_name}
                                  </option>
                                ))}
                              </Select>
                            </div>
                            <div>
                              <Label className="text-[11px]">Thumbnail Designer</Label>
                              <Select
                                value={clip.designer_id ?? ""}
                                onChange={(e) =>
                                  patchClip(
                                    clip.id,
                                    { designer_id: e.target.value || null },
                                    `Clip #${clip.clip_number} designer assigned`
                                  )
                                }
                                className="h-8 text-xs"
                              >
                                <option value="">Assign designer</option>
                                {teamMembers.map((m) => (
                                  <option key={m.id} value={m.id}>
                                    {m.full_name}
                                  </option>
                                ))}
                              </Select>
                            </div>
                            <div>
                              <Label className="text-[11px]">Publisher</Label>
                              <Select
                                value={clip.publisher_id ?? ""}
                                onChange={(e) =>
                                  patchClip(
                                    clip.id,
                                    { publisher_id: e.target.value || null },
                                    `Clip #${clip.clip_number} assigned for posting`
                                  )
                                }
                                className="h-8 text-xs"
                              >
                                <option value="">Assign publisher</option>
                                {teamMembers.map((m) => (
                                  <option key={m.id} value={m.id}>
                                    {m.full_name}
                                  </option>
                                ))}
                              </Select>
                            </div>
                          </div>
                        )}

                        {/* Editor & Designer Submission Links */}
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {isMyEdit && (
                            <div className="flex gap-1.5">
                              <Input
                                className="h-8 text-xs"
                                placeholder="Edited reel link..."
                                value={edit.reelUrl}
                                onChange={(e) =>
                                  updateClipEdit(clip.id, "reelUrl", e.target.value, clip)
                                }
                              />
                              <Button
                                size="sm"
                                variant="secondary"
                                disabled={saving || !edit.reelUrl.trim()}
                                onClick={() =>
                                  patchClip(
                                    clip.id,
                                    {
                                      edited_reel_url: edit.reelUrl.trim(),
                                      clip_status: "manager_review",
                                    },
                                    `Clip #${clip.clip_number} submitted for review`
                                  )
                                }
                              >
                                Submit
                              </Button>
                            </div>
                          )}
                          {isMyDesign && (
                            <div className="flex gap-1.5">
                              <Input
                                className="h-8 text-xs"
                                placeholder="Thumbnail link..."
                                value={edit.thumbUrl}
                                onChange={(e) =>
                                  updateClipEdit(clip.id, "thumbUrl", e.target.value, clip)
                                }
                              />
                              <Button
                                size="sm"
                                variant="secondary"
                                disabled={saving || !edit.thumbUrl.trim()}
                                onClick={() =>
                                  patchClip(
                                    clip.id,
                                    {
                                      thumbnail_url: edit.thumbUrl.trim(),
                                      thumbnail_status: "approved",
                                    },
                                    `Clip #${clip.clip_number} thumbnail saved`
                                  )
                                }
                              >
                                Save
                              </Button>
                            </div>
                          )}
                        </div>

                        {/* Manager Approval Bar */}
                        {manager && (
                          <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2 dark:border-slate-800">
                            <Input
                              className="h-8 flex-1 text-xs"
                              placeholder="Manager feedback (optional)..."
                              value={edit.feedback}
                              onChange={(e) =>
                                updateClipEdit(clip.id, "feedback", e.target.value, clip)
                              }
                            />
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={saving}
                              onClick={() =>
                                patchClip(
                                  clip.id,
                                  {
                                    clip_status: "revision_required",
                                    manager_feedback: edit.feedback.trim() || null,
                                  },
                                  `Revision requested for Clip #${clip.clip_number}`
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
                                  clip.id,
                                  {
                                    clip_status: "approved",
                                    manager_feedback: edit.feedback.trim() || null,
                                  },
                                  `Clip #${clip.clip_number} approved!`
                                )
                              }
                            >
                              Approve Clip
                            </Button>
                          </div>
                        )}

                        {/* Publisher Box (Ready Links + Caption + Live URL + Mark Published) */}
                        {isMyPublish && (clip.publisher_id || clip.clip_status === "approved" || clip.clip_status === "ready_for_posting" || clip.clip_status === "published") && (
                          <div className="space-y-2 rounded-lg bg-sky-50/60 p-3 dark:bg-sky-950/20">
                            <div className="flex flex-wrap items-center gap-3 text-xs">
                              <span className="font-semibold text-sky-900 dark:text-sky-200">
                                Social Media Publishing
                              </span>
                              {clip.edited_reel_url && (
                                <a
                                  href={clip.edited_reel_url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline"
                                >
                                  <ExternalLink className="h-3 w-3" /> Ready Reel
                                </a>
                              )}
                              {clip.thumbnail_url && (
                                <a
                                  href={clip.thumbnail_url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 font-medium text-pink-700 hover:underline"
                                >
                                  <ExternalLink className="h-3 w-3" /> Ready Thumbnail
                                </a>
                              )}
                            </div>
                            <Textarea
                              rows={2}
                              className="text-xs"
                              placeholder="Write social media caption & hashtags for this reel..."
                              value={edit.caption}
                              onChange={(e) =>
                                updateClipEdit(clip.id, "caption", e.target.value, clip)
                              }
                            />
                            <div className="flex gap-1.5">
                              <Input
                                className="h-8 text-xs"
                                placeholder="Live posted URL (Instagram / TikTok / YouTube Shorts)..."
                                value={edit.postedUrl}
                                onChange={(e) =>
                                  updateClipEdit(clip.id, "postedUrl", e.target.value, clip)
                                }
                              />
                              <Button
                                size="sm"
                                disabled={saving}
                                onClick={() =>
                                  patchClip(
                                    clip.id,
                                    {
                                      post_caption: edit.caption.trim() || null,
                                      posted_url: edit.postedUrl.trim() || null,
                                      clip_status: "published",
                                    },
                                    `Clip #${clip.clip_number} marked Published!`
                                  )
                                }
                              >
                                <Send className="h-3 w-3" />
                                Mark Published
                              </Button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {manager && (
                <div className="flex justify-end">
                  <Button variant="secondary" onClick={() => setActiveTab("publishing")}>
                    Next: Publish Long Video →
                  </Button>
                </div>
              )}
            </div>
          )}

          {/* TAB 5: FULL LONG-FORM VIDEO PUBLISHING */}
          {activeTab === "publishing" && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
                    <Send className="h-4 w-4 text-emerald-600" />
                    Stage 5 · Publish Full Long-Form Video
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Assign the Social Media Publisher (creates a task in My Work with ready links). Publisher adds caption, posts, and marks Published.
                  </p>
                </div>
                {manager ? (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-500">Publisher:</span>
                    <Select
                      value={video.publisher_id ?? ""}
                      onChange={(e) =>
                        patchVideo(
                          {
                            publisher_id: e.target.value || null,
                            stage: video.stage === "published" ? "published" : "ready_for_posting",
                          },
                          "Publisher assigned & task created in My Work!"
                        )
                      }
                      className="h-8 w-44 text-xs"
                    >
                      <option value="">Assign publisher</option>
                      {teamMembers.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.full_name}
                        </option>
                      ))}
                    </Select>
                  </div>
                ) : (
                  <Badge className="bg-emerald-50 text-emerald-700">
                    Publisher: {memberName(video.publisher_id)}
                  </Badge>
                )}
              </div>

              {/* Ready Assets Box */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                    Ready Full Video Link
                  </div>
                  {video.edited_video_url ? (
                    <a
                      href={video.edited_video_url}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1 inline-flex items-center gap-1.5 text-sm font-medium text-blue-600 hover:underline"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Open Ready Long Video
                    </a>
                  ) : (
                    <p className="mt-1 text-xs text-slate-400">Not uploaded yet by Long Editor</p>
                  )}
                </div>

                <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                    Ready Thumbnail Link
                  </div>
                  {video.long_thumbnail_url ? (
                    <a
                      href={video.long_thumbnail_url}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1 inline-flex items-center gap-1.5 text-sm font-medium text-pink-600 hover:underline"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Open Ready Thumbnail
                    </a>
                  ) : (
                    <p className="mt-1 text-xs text-slate-400">Not uploaded yet by Designer</p>
                  )}
                </div>
              </div>

              {/* Caption & Live URL Form */}
              <div className="space-y-4 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <div>
                  <Label>Social Media Caption / Description & Hashtags</Label>
                  <Textarea
                    rows={4}
                    placeholder="Write the YouTube / Facebook / Instagram caption, timestamps, and hashtags..."
                    value={postCaption}
                    onChange={(e) => setPostCaption(e.target.value)}
                  />
                </div>
                <div>
                  <Label>Live Published Link (YouTube / Facebook / Social URL)</Label>
                  <Input
                    placeholder="https://youtube.com/watch?v=..."
                    value={finalPublishedUrl}
                    onChange={(e) => setFinalPublishedUrl(e.target.value)}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Button
                    variant="secondary"
                    disabled={saving}
                    onClick={() =>
                      patchVideo(
                        { post_caption: postCaption.trim() || null },
                        "Caption saved"
                      )
                    }
                  >
                    Save Caption Draft
                  </Button>
                  <Button
                    disabled={saving}
                    onClick={() =>
                      patchVideo(
                        {
                          post_caption: postCaption.trim() || null,
                          final_published_url: finalPublishedUrl.trim() || null,
                          stage: "published",
                        },
                        "Long video marked Published & My Work task completed!"
                      )
                    }
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Mark as Published
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
