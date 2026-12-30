// Completed matches use actual participants, matching the performance board.
export function canEditMatchFormation(status, editable) {
  return Boolean(editable) && (status === 'planned' || status === 'completed');
}
export function formationRoster(status, members) {
  const roster = {A:[],B:[]};
  if (status !== 'planned' && status !== 'completed') return roster;
  for (const member of members || []) {
    if ((member.team === 'A' || member.team === 'B') &&
        (status === 'planned' || member.attendance_status === 'attended')) {
      roster[member.team].push(member.player_id);
    }
  }
  return roster;
}
