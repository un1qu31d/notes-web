import type { ErrorResponse } from "@un1qu31d/notes-sdk"

export const UNREACHABLE = "Couldn't reach the notes API. Try again."
export const UNEXPECTED = "The notes API sent an unexpected response. Check NEXT_PUBLIC_API_URL."

export function isErrorResponse(error: unknown): error is ErrorResponse {
  return typeof error === "object" && error !== null && "statusCode" in error && "message" in error
}

// The SDK doesn't throw: a network failure comes back as `error` with no `response`,
// and a non-JSON error body (e.g. a proxy's 502 page) comes back as a string.
export function messageFor(
  error: unknown,
  response: Response | undefined,
  byStatus: Partial<Record<number, string>> = {},
): string {
  if (!response) return UNREACHABLE
  if (!isErrorResponse(error)) return `The notes API returned an error (${response.status}). Try again.`
  const override = byStatus[error.statusCode]
  if (override) return override
  if (error.statusCode === 400 && error.issues?.length) {
    return error.issues.map((issue) => issue.message).join(". ")
  }
  return error.message
}
