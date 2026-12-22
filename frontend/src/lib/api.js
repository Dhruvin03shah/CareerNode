// Single source of truth for the backend URL and auth headers.
// Override in production via VITE_API_URL (e.g. in a .env file or host config).
export const API_BASE = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000"

export const TOKEN_KEY = "careernode_token"

/** Merges a Bearer auth header (if a token is stored) into an existing headers object. */
export function authHeaders(extra = {}) {
  const token = localStorage.getItem(TOKEN_KEY)
  return token ? { ...extra, Authorization: `Bearer ${token}` } : extra
}
