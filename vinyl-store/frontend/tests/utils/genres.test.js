// Tests for the genre page helpers.
import { describe, expect, test } from "vitest";
import { MAX_GENRE_NAME_LENGTH, sortGenres, validateGenreName } from "../../src/utils/genres.js";

const genres = [
  { id: 1, name: "Rock" },
  { id: 2, name: "Jazz" },
  { id: 3, name: "Hip-Hop/Rap" },
];

describe("sortGenres", () => {
  test("sorts by name without changing the original list", () => {
    const sorted = sortGenres(genres);

    expect(sorted.map((genre) => genre.name)).toEqual(["Hip-Hop/Rap", "Jazz", "Rock"]);
    expect(genres.map((genre) => genre.name)).toEqual(["Rock", "Jazz", "Hip-Hop/Rap"]);
  });
});

describe("validateGenreName", () => {
  test("accepts a new name", () => {
    expect(validateGenreName("Blues", genres)).toBe("");
  });

  test("asks for a name when it is empty or only spaces", () => {
    expect(validateGenreName("", genres)).toBe("Enter a genre name.");
    expect(validateGenreName("   ", genres)).toBe("Enter a genre name.");
  });

  test("refuses a name that exists, in any letter case and ignoring spaces", () => {
    expect(validateGenreName("Jazz", genres)).toMatch(/already exists/);
    expect(validateGenreName("jAZZ", genres)).toMatch(/already exists/);
    expect(validateGenreName("  jazz  ", genres)).toMatch(/already exists/);
  });

  test("names the genre that already exists", () => {
    expect(validateGenreName(" rock ", genres)).toBe("A genre called “rock” already exists.");
  });

  test("accepts a name of exactly the longest length and refuses one character more", () => {
    expect(validateGenreName("a".repeat(MAX_GENRE_NAME_LENGTH), genres)).toBe("");
    expect(validateGenreName("a".repeat(MAX_GENRE_NAME_LENGTH + 1), genres)).toMatch(/at most 50 characters/);
  });

  test("counts the length after trimming", () => {
    expect(validateGenreName(`  ${"a".repeat(MAX_GENRE_NAME_LENGTH)}  `, genres)).toBe("");
  });

  test("accepts a first genre when the list is empty", () => {
    expect(validateGenreName("Blues", [])).toBe("");
  });

  test("a name that only contains an existing name is fine", () => {
    expect(validateGenreName("Jazz Fusion", genres)).toBe("");
  });
});
