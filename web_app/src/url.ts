const params = new URLSearchParams(window.location.search);

export const joinToken = params.get("join");
export const debug = params.get("debug") === "1";

export function joinUrl(token: string): string {
  return new URL(`/?join=${encodeURIComponent(token)}`, window.location.origin).href;
}

export function forgetJoinToken(): void {
  const url = new URL(window.location.href);
  url.searchParams.delete("join");
  window.history.replaceState(null, "", url);
}
