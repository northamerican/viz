// Who this guest is, and which songs they added, kept in the browser so it
// survives reloads. The token is a secret: the server only lets it remove
// songs added with it. (crypto.randomUUID needs HTTPS; guests use plain http.)

const tokenKey = "viz-guest-token";
const itemsKey = "viz-guest-items";
const keepItems = 100;

export function guestToken() {
  let token = localStorage.getItem(tokenKey);
  if (!token) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    token = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    localStorage.setItem(tokenKey, token);
  }
  return token;
}

export function guestItemIds(): string[] {
  try {
    const ids = JSON.parse(localStorage.getItem(itemsKey) ?? "[]");
    return Array.isArray(ids) ? ids : [];
  } catch {
    return [];
  }
}

export function rememberGuestItem(id: string) {
  const ids = [...guestItemIds(), id].slice(-keepItems);
  localStorage.setItem(itemsKey, JSON.stringify(ids));
}
