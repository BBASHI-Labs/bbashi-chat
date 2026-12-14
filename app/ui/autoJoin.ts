// "Join the call when I open a room" (Settings > Voice; synced with your account as lvc:autoJoin). Off by default.
export const loadAutoJoin = () => { try { return localStorage.getItem("lvc:autoJoin") === "1"; } catch { return false; } };
export const saveAutoJoin = (on: boolean) => { try { localStorage.setItem("lvc:autoJoin", on ? "1" : "0"); } catch {} };
