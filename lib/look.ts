// How a channel looks and what it allows. Shared by the server and the page (no server-only imports here).

/** What a channel allows. Everything is on unless its maker turned it off. */
export type Allow = { chat: boolean; voice: boolean; camera: boolean; screen: boolean };
export const ALLOW_ALL: Allow = { chat: true, voice: true, camera: true, screen: true };
/** How a channel looks in the list: an icon name and a colour (null: the plain # and normal text). */
export type Look = { icon: string | null; color: string | null; allow: Allow };
export const ICONS = ["hash", "speaker", "game", "music", "chat", "star", "code", "coffee"] as const;
/** Flat colours that read on both light and dark. */
export const COLORS = ["#5b74f8", "#1f9d55", "#8b5cf6", "#d6336c", "#e8590c", "#0f9488", "#c99a06"] as const;
