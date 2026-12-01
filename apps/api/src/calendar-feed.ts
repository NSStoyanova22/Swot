import { createHash, randomBytes } from "node:crypto";

export function createCalendarFeedToken() {
  return randomBytes(32).toString("base64url");
}

export function hashCalendarFeedToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export type CalendarFeedEvent = {
  uid: string;
  startTime: Date;
  endTime: Date;
  summary: string;
  description?: string | null;
  status?: "CONFIRMED" | "TENTATIVE";
};

function escapeIcsText(value: string) {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

function toIcsDateUtc(date: Date) {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  const hours = String(date.getUTCHours()).padStart(2, "0");
  const minutes = String(date.getUTCMinutes()).padStart(2, "0");
  const seconds = String(date.getUTCSeconds()).padStart(2, "0");
  return `${year}${month}${day}T${hours}${minutes}${seconds}Z`;
}

export function buildCalendarFeed(events: CalendarFeedEvent[], generatedAt = new Date()) {
  const stamp = toIcsDateUtc(generatedAt);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Swot//Study Calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:Swot Calendar",
    ...events.flatMap((event) => [
      "BEGIN:VEVENT",
      `UID:${event.uid}`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${toIcsDateUtc(event.startTime)}`,
      `DTEND:${toIcsDateUtc(event.endTime)}`,
      `SUMMARY:${escapeIcsText(event.summary)}`,
      ...(event.description ? [`DESCRIPTION:${escapeIcsText(event.description)}`] : []),
      ...(event.status ? [`STATUS:${event.status}`] : []),
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
  ];
  return `${lines.join("\r\n")}\r\n`;
}
