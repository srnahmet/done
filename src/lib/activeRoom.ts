const key = 'done-active-room';

// Only the room code survives a reload in this tab. Photos always remain in RAM.
export function activeRoom(): string | null {
  try {
    const code = sessionStorage.getItem(key);
    return code && /^[A-Z0-9]{6}$/.test(code) ? code : null;
  } catch { return null; }
}

export function rememberRoom(code: string | null) {
  try {
    if (code) sessionStorage.setItem(key, code);
    else sessionStorage.removeItem(key);
  } catch { /* The game also works when browser storage is unavailable. */ }
}
