import { describe, expect, it } from "vitest";
import { parseSetCookie } from "./session";

describe("parseSetCookie", () => {
  it("reads the session cookie the API sets", () => {
    expect(
      parseSetCookie(
        "__Host-sid=abc%3D; Path=/; Max-Age=2592000; Expires=Tue, 26 Jan 2027 00:00:00 GMT; HttpOnly; Secure; SameSite=Lax",
      ),
    ).toEqual({
      name: "__Host-sid",
      value: "abc=",
      path: "/",
      maxAge: 2592000,
      expires: new Date("Tue, 26 Jan 2027 00:00:00 GMT"),
      httpOnly: true,
      secure: true,
      sameSite: "lax",
    });
  });

  it("keeps a cookie without expiry a session cookie, and ignores nonsense", () => {
    expect(parseSetCookie("__Host-sid=x; Path=/; Secure")).toEqual({
      name: "__Host-sid",
      value: "x",
      path: "/",
      httpOnly: false,
      secure: true,
    });
    expect(parseSetCookie("")).toBeNull();
    expect(parseSetCookie("=x")).toBeNull();
  });
});
