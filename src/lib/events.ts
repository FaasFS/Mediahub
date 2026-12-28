/** Notification events. requester = also shown to the person who made the request. */
export const EVENTS = {
  submitted: { label: "New request submitted", requester: false },
  approval: { label: "Request needs approval", requester: false },
  sent: { label: "Sent to Radarr/Sonarr", requester: true },
  failed: { label: "Request or download failed", requester: true },
  available: { label: "Title became available", requester: true },
  declined: { label: "Request declined", requester: true },
} as const;
export type EventId = keyof typeof EVENTS;
