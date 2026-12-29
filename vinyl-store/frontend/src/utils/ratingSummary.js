// The sentence under the stars, e.g. "Average 4.3 out of 5 from 7 ratings."
export function ratingSummaryText({ averageRating, ratingCount }) {
  if (averageRating == null || !ratingCount) return "No ratings yet.";
  return `Average ${averageRating} out of 5 from ${ratingCount} ${ratingCount === 1 ? "rating" : "ratings"}.`;
}
