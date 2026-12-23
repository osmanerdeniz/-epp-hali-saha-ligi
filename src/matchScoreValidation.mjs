// Team totals include own goals scored by the opposition, never as player goals.
export function validateTeamGoalTotals(attendedA, attendedB, scoreA, scoreB) {
  const total = (players, field) => players.reduce((sum, item) => sum + Number(item[field] ?? 0), 0);
  const ownGoalsA = total(attendedA, 'ownGoals');
  const ownGoalsB = total(attendedB, 'ownGoals');
  if (total(attendedA, 'goals') + ownGoalsB > scoreA || total(attendedB, 'goals') + ownGoalsA > scoreB) {
    throw new Error('Normal goller ve rakibin kendi kalesine attığı gollerin toplamı takım skorunu aşamaz.');
  }
  if (total(attendedA, 'assists') > scoreA - ownGoalsB || total(attendedB, 'assists') > scoreB - ownGoalsA) {
    throw new Error('Asist toplamı, rakibin kendi kalesine attığı goller hariç takım skorunu aşamaz.');
  }
}
