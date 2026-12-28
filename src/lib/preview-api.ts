import { previewPathPrefix } from "@/lib/preview-path-prefix";

/** Prefix API paths when the preview host serves the app under /{port_id}/. */
export function previewApi(pathAndQuery: string): string {
  if (typeof window === "undefined") return pathAndQuery;
  const prefix = previewPathPrefix(window.location.hostname, window.location.pathname);
  return prefix ? `${prefix}${pathAndQuery}` : pathAndQuery;
}
