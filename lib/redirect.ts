/**
 * Called from the browser, a server action that ends in `redirect()` still navigates, but its promise
 * rejects with Next's redirect error. That isn't a failure: the action did what it should.
 */
export function isRedirect(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "digest" in error &&
    typeof error.digest === "string" &&
    error.digest.startsWith("NEXT_REDIRECT")
  )
}
