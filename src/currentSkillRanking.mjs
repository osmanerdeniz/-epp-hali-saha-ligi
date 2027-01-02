// Keep the ranking score identical to the current overall value on PlayerCards.
// Readiness, initial vote count and initial star group are preserved.
export function currentSkillRating(rating, progress) {
  return {
    ...rating,
    average_rating: progress?.current_scores?.overall ?? progress?.initial_scores?.overall ?? rating.average_rating
  };
}
