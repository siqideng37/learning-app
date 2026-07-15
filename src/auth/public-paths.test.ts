import { describe, it, expect } from "vitest";
import { isPublicPath } from "./public-paths";

describe("isPublicPath", () => {
  it("treats /login as public", () => {
    expect(isPublicPath("/login")).toBe(true);
  });
  it("treats /api/login as public", () => {
    expect(isPublicPath("/api/login")).toBe(true);
  });
  it("treats /login/ as public", () => {
    expect(isPublicPath("/login/")).toBe(true);
  });
  it("treats /login/reset as public", () => {
    expect(isPublicPath("/login/reset")).toBe(true);
  });
  it("treats /login-help as protected (prefix, not exact)", () => {
    expect(isPublicPath("/login-help")).toBe(false);
  });
  it("treats /loginadmin as protected", () => {
    expect(isPublicPath("/loginadmin")).toBe(false);
  });
  it("treats /api/logins as protected", () => {
    expect(isPublicPath("/api/logins")).toBe(false);
  });
  it("treats /api/login2 as protected", () => {
    expect(isPublicPath("/api/login2")).toBe(false);
  });
  it("treats / as protected", () => {
    expect(isPublicPath("/")).toBe(false);
  });
  it("treats /graph as protected", () => {
    expect(isPublicPath("/graph")).toBe(false);
  });
});
