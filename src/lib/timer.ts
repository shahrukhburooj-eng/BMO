export interface ActiveTimer {
  taskId: string;
  taskNumber: string;
  taskTitle: string;
  startedAt: number; // epoch ms
}

const STORAGE_KEY = "burooj_active_timer";
const EVENT_NAME = "burooj-timer-change";

export function getActiveTimer(): ActiveTimer | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ActiveTimer;
    if (!parsed?.taskId || !parsed?.startedAt) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function setActiveTimer(timer: ActiveTimer | null) {
  if (typeof window === "undefined") return;
  if (timer) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(timer));
  } else {
    window.localStorage.removeItem(STORAGE_KEY);
  }
  window.dispatchEvent(new Event(EVENT_NAME));
}

export function subscribeActiveTimer(cb: (timer: ActiveTimer | null) => void) {
  if (typeof window === "undefined") return () => {};
  const handler = () => cb(getActiveTimer());
  window.addEventListener(EVENT_NAME, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(EVENT_NAME, handler);
    window.removeEventListener("storage", handler);
  };
}

export function formatElapsed(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
}
