// "Jag är okej" (spec 7.2). The status is saved on this device only. Sharing with the group is SIMULATED:
// nothing is sent anywhere, and the other members' statuses are demo data the user can set by hand.
import type { AppState } from "../types";

export function markMeOkay(state: AppState, now: Date = new Date()): AppState {
  return { ...state, okay: { ...state.okay, me: now.toISOString() } };
}

export function clearMyOkay(state: AppState): AppState {
  return { ...state, okay: { ...state.okay, me: null } };
}

/** Demo: set a group member's status by hand, to show what the group would see. */
export function toggleMemberOkay(state: AppState, memberId: string, now: Date = new Date()): AppState {
  const members = { ...state.okay.members };
  if (members[memberId]) delete members[memberId];
  else members[memberId] = now.toISOString();
  return { ...state, okay: { ...state.okay, members } };
}

export type OkayRow = { id: string; name: string; isMe: boolean; at: string | null };

/** The user first, then the members of the group from the profile. */
export function okayRows(state: AppState): OkayRow[] {
  return [
    { id: "me", name: "Du", isMe: true, at: state.okay.me },
    ...state.profile.members.map((m) => ({ id: m.id, name: m.name || "(namnlös)", isMe: false, at: state.okay.members[m.id] ?? null })),
  ];
}

/** "idag kl. 14:32" or "12 dec kl. 14:32". */
export function formatOkayTime(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "okänd tid";
  const time = d.toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit" });
  if (d.toDateString() === now.toDateString()) return `idag kl. ${time}`;
  return `${d.toLocaleDateString("sv-SE", { day: "numeric", month: "short" })} kl. ${time}`;
}

export type NetworkReminder = {
  /** True if the group has written what to do when the mobile network does not work. */
  hasPlan: boolean;
  text: string;
};

/** The reminder shown with the button: what we do if the mobile network does not work. */
export function networkReminder(state: AppState): NetworkReminder {
  const own = state.plan.networkDown.trim();
  if (own) return { hasPlan: true, text: `Er plan om mobilnätet inte fungerar: ${own}` };
  return {
    hasPlan: false,
    text: "Mobilnät och internet kan sluta fungera i en kris (MCF). Ni har inte bestämt vad ni gör då. Lägg in det i Vår plan.",
  };
}
