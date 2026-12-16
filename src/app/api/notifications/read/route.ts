import { NextResponse } from "next/server";
import { getCurrentProfile } from "@/lib/supabase/server";
import { getWriteClient } from "@/lib/supabase/write-client";

export async function POST(request: Request) {
  try {
    const profile = await getCurrentProfile();
    if (!profile) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const id = typeof body.id === "string" ? body.id : null;
    const now = new Date().toISOString();

    const supabase = await getWriteClient();
    if (id) {
      await supabase
        .from("notifications")
        .update({ read_at: now })
        .eq("id", id)
        .eq("user_id", profile.id);
    } else {
      await supabase
        .from("notifications")
        .update({ read_at: now })
        .eq("user_id", profile.id)
        .is("read_at", null);
    }

    const { count } = await supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", profile.id)
      .is("read_at", null);

    return NextResponse.json({ ok: true, unreadCount: count ?? 0 });
  } catch (err) {
    console.error("Mark notifications read error:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
