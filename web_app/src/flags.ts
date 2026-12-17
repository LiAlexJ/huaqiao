const initialParams = new URLSearchParams(
  typeof window === "undefined" ? "" : window.location.search,
);

export function getInitialFlag(name: string): string | null {
  return initialParams.get(name);
}

export function getFlag(name: string): string | null {
  if (typeof window === "undefined") return null;
  return new URLSearchParams(window.location.search).get(name) ?? initialParams.get(name);
}
