// Competition ranks compare positions, not raw scores; ties share a rank.
export function rankMovement(previousRanks, playerId, currentRank) {
  if (!previousRanks || !Number.isInteger(currentRank) || currentRank<1) return null;
  const previous = previousRanks[playerId];
  if (previous == null) return {direction:'new',distance:0};
  const distance = Number(previous)-currentRank;
  return {direction:distance>0?'up':distance<0?'down':'same',distance:Math.abs(distance)};
}
// Profile ratings are stored on a 0–10 scale and displayed to two decimals on 0–100.
export function scoreMovement(initial,current) {
  if (initial == null || current == null || !Number.isFinite(Number(initial)) || !Number.isFinite(Number(current))) return null;
  const distance = Math.round(Number(current)*1000)-Math.round(Number(initial)*1000);
  return {direction:distance>0?'up':distance<0?'down':'same',distance:Math.abs(distance)/100};
}
