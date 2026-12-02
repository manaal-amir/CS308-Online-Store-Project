// Helpers for the product manager's genre page.
export const MAX_GENRE_NAME_LENGTH = 50;
export const MAX_GENRE_DESCRIPTION_LENGTH = 1000;

export function sortGenres(genres) {
  return [...genres].sort((first, second) => first.name.localeCompare(second.name));
}

// Returns an error message for a new genre name, or "" when it can be added.
// The API refuses a name that exists in any letter case, so the check ignores case too.
export function validateGenreName(name, genres) {
  const trimmed = name.trim();
  if (!trimmed) return "Enter a genre name.";
  if (trimmed.length > MAX_GENRE_NAME_LENGTH) {
    return `The name can be at most ${MAX_GENRE_NAME_LENGTH} characters.`;
  }
  if (genres.some((genre) => genre.name.toLowerCase() === trimmed.toLowerCase())) {
    return `A genre called “${trimmed}” already exists.`;
  }
  return "";
}
