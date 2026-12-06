import { describe, expect, it } from "vitest"
import { isRedirect } from "@/lib/redirect"

describe("isRedirect", () => {
  it("recognises Next's redirect error", () =>
    expect(isRedirect(Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;push;/x;307;" }))).toBe(true))
  it("is false for other errors", () => {
    expect(isRedirect(new Error("x"))).toBe(false)
    expect(isRedirect(Object.assign(new Error("x"), { digest: "123" }))).toBe(false)
    expect(isRedirect(null)).toBe(false)
    expect(isRedirect("NEXT_REDIRECT")).toBe(false)
  })
})
