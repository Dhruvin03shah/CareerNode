// Mirrors backend/tools/auth.py — keep these in sync.

export const EMAIL_RE = /^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$/

export function isValidEmail(email) {
  return !!email && EMAIL_RE.test(email.trim())
}

// Each rule: { label, test } — used for live checklist + gating submit.
export const PASSWORD_RULES = [
  { label: "At least 8 characters",          test: (p) => p.length >= 8 },
  { label: "One uppercase letter (A–Z)",     test: (p) => /[A-Z]/.test(p) },
  { label: "One lowercase letter (a–z)",     test: (p) => /[a-z]/.test(p) },
  { label: "One number (0–9)",               test: (p) => /[0-9]/.test(p) },
  { label: "One special character (!@#$…)",  test: (p) => /[^A-Za-z0-9]/.test(p) },
]

export function passwordErrors(password) {
  return PASSWORD_RULES.filter((r) => !r.test(password || "")).map((r) => r.label)
}

export function isValidPassword(password) {
  return passwordErrors(password).length === 0
}
