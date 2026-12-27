import { describe, expect, it } from "vitest";
import { COUNTRIES, countryName } from "@/lib/countries";
import { checkNewPassword, checkSignIn, checkSignUp, safeNext } from "./validate";

describe("checkSignUp", () => {
  const good = {
    name: "Anna",
    email: " anna@example.com ",
    country: "",
    password: "password1",
    confirm: "password1",
  };

  it("accepts a good form, the country being optional", () => {
    expect(checkSignUp(good)).toEqual({});
    expect(checkSignUp({ ...good, country: "FR" })).toEqual({});
  });

  it("says what is wrong with each field", () => {
    expect(
      checkSignUp({ name: " ", email: "anna@", country: "XX", password: "short", confirm: "other" }),
    ).toEqual({
      name: "Enter your name",
      email: "Enter a valid email address",
      country: "Choose a country from the list",
      password: "Use at least 8 characters",
      confirm: "The passwords don’t match",
    });
    expect(checkSignUp({ ...good, name: "é".repeat(81) }).name).toBe("Use at most 80 characters");
    expect(checkSignUp({ ...good, email: "" }).email).toBe("Enter your email");
    const long = "p".repeat(129);
    expect(checkSignUp({ ...good, password: long, confirm: long }).password).toBe(
      "Use at most 128 characters",
    );
  });
});

describe("checkSignIn and checkNewPassword", () => {
  it("needs an address and a password", () => {
    expect(checkSignIn({ email: "a@b.co", password: "x" })).toEqual({});
    expect(checkSignIn({ email: "a@b.co", password: "" })).toEqual({
      password: "Enter your password",
    });
    expect(checkNewPassword({ password: "password1", confirm: "password1" })).toEqual({});
    expect(checkNewPassword({ password: "password1", confirm: "password2" })).toEqual({
      confirm: "The passwords don’t match",
    });
  });
});

describe("safeNext", () => {
  it("keeps paths on this site only", () => {
    expect(safeNext("/paintings?page=2")).toBe("/paintings?page=2");
    expect(safeNext("//evil.example")).toBe("/");
    expect(safeNext("/\\evil.example")).toBe("/");
    expect(safeNext("https://evil.example")).toBe("/");
    expect(safeNext(null)).toBe("/");
  });
});

describe("countries", () => {
  it("are named in English and sorted by name", () => {
    expect(countryName("GB")).toBe("United Kingdom");
    expect(countryName(null)).toBeNull();
    const names = COUNTRIES.map((c) => c.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, "en")));
    expect(COUNTRIES.length).toBeGreaterThan(240);
  });
});

describe("initials", async () => {
  const { initials } = await import("./avatar");
  it("takes the first and last words", () => {
    expect(initials("Anna Pavlova")).toBe("AP");
    expect(initials("  anna  ")).toBe("A");
    expect(initials("Jean Baptiste Camille Corot")).toBe("JC");
    expect(initials("Élodie")).toBe("É");
    expect(initials("")).toBe("?");
  });
});
