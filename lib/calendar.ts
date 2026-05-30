import { google } from "googleapis";
import type { ReadonlyRequestCookies } from "next/dist/server/web/spec-extension/adapters/request-cookies";
import type { AvailabilitySummary } from "@/lib/types";
import { getAuthorizedClient } from "@/lib/googleAuth";
import { mockAvailability } from "@/lib/mockData";

export async function getAvailability(cookies?: ReadonlyRequestCookies): Promise<AvailabilitySummary> {
  if (!cookies) return mockAvailability;
  const auth = await getAuthorizedClient(cookies);
  if (!auth) return mockAvailability;

  try {
    const calendar = google.calendar({ version: "v3", auth });
    const now = new Date();
    const end = new Date(now.getTime() + 7 * 24 * 60 * 60_000);
    const response = await calendar.freebusy.query({
      requestBody: {
        timeMin: now.toISOString(),
        timeMax: end.toISOString(),
        items: [{ id: "primary" }]
      }
    });

    const busy = response.data.calendars?.primary?.busy ?? [];
    const slots = findOpenSlots(now, busy.map((slot) => ({ start: slot.start ?? "", end: slot.end ?? "" })));
    return {
      mode: "calendar",
      summary: slots.length
        ? `You appear free ${slots.map((slot) => `${slot.day} ${slot.label}`).join(" or ")}.`
        : "No obvious open slots found in the next week.",
      slots
    };
  } catch (error) {
    console.warn("Calendar fallback:", error);
    return mockAvailability;
  }
}

function findOpenSlots(startDate: Date, busy: Array<{ start: string; end: string }>) {
  const slots: AvailabilitySummary["slots"] = [];
  for (let offset = 1; offset <= 5 && slots.length < 3; offset += 1) {
    const day = new Date(startDate.getTime() + offset * 24 * 60 * 60_000);
    if (day.getDay() === 0 || day.getDay() === 6) continue;

    const windows = [
      makeWindow(day, 9, 30, 11, 30),
      makeWindow(day, 14, 0, 16, 30)
    ];

    for (const window of windows) {
      if (!overlapsBusy(window, busy)) {
        slots.push({
          day: day.toLocaleDateString("en-US", { weekday: "long" }),
          label: `${formatTime(window.start)} - ${formatTime(window.end)}`
        });
        break;
      }
    }
  }

  return slots;
}

function makeWindow(day: Date, startHour: number, startMinute: number, endHour: number, endMinute: number) {
  const start = new Date(day);
  start.setHours(startHour, startMinute, 0, 0);
  const end = new Date(day);
  end.setHours(endHour, endMinute, 0, 0);
  return { start, end };
}

function overlapsBusy(window: { start: Date; end: Date }, busy: Array<{ start: string; end: string }>) {
  return busy.some((slot) => {
    if (!slot.start || !slot.end) return false;
    const busyStart = new Date(slot.start);
    const busyEnd = new Date(slot.end);
    return window.start < busyEnd && window.end > busyStart;
  });
}

function formatTime(date: Date) {
  return date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}
