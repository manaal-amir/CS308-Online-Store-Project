//same sign-up rules as the backend (auth.routes.js), so mistakes show before the form is sent

//names start with a letter, then letters, spaces, apostrophes and hyphens
//\p{L} covers turkish letters like ç, ğ, ı, ö, ş, ü
export const NAME_PATTERN = /^\p{L}[\p{L} '-]*$/u;

//names on cards may also have dots, e.g. "J. SMITH"
export const CARD_HOLDER_PATTERN = /^\p{L}[\p{L} '.-]*$/u;

//10 digit tax numbers and 11 digit turkish id numbers
export const TAX_ID_PATTERN = /^\d{10,11}$/;

export const MIN_PASSWORD_LENGTH = 8;
export const MIN_ADDRESS_LENGTH = 10;

//bcrypt only reads the first 72 bytes, and letters such as "ğ" or emoji take more than one byte each
export const MAX_PASSWORD_BYTES = 72;

//returns the first problem with the password, or an empty string if it is fine
export function passwordProblem(password) {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  if (new TextEncoder().encode(password).length > MAX_PASSWORD_BYTES) {
    return "Password is too long. Please use a shorter password.";
  }
  //checking the edges also catches a password made only of spaces
  if (/^\s|\s$/.test(password)) {
    return "Password can not start or end with a space.";
  }
  if (!/\p{L}/u.test(password) || !/\d/.test(password)) {
    return "Password must have at least one letter and one number.";
  }
  return "";
}

//checks the trimmed sign-up values, returns the first problem or an empty string
export function signUpProblem({ name, lastname, taxId, homeAddress }) {
  for (const [value, label] of [
    [name, "First name"],
    [lastname, "Last name"],
    [taxId, "Tax ID"],
    [homeAddress, "Home address"],
  ]) {
    if (!value) return `${label} is required.`;
  }
  if (!NAME_PATTERN.test(name)) {
    return "First name can only contain letters, spaces, apostrophes and hyphens.";
  }
  if (!NAME_PATTERN.test(lastname)) {
    return "Last name can only contain letters, spaces, apostrophes and hyphens.";
  }
  if (!TAX_ID_PATTERN.test(taxId)) {
    return "Tax ID must be 10 or 11 digits.";
  }
  if (homeAddress.length < MIN_ADDRESS_LENGTH) {
    return `Home address must be at least ${MIN_ADDRESS_LENGTH} characters.`;
  }
  return "";
}
