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

export const formationOptions = ['1-3-2-1','1-2-3-1','1-3-1-2','1-2-2-2','1-1-3-2'];
const defaultFormation = formationOptions[0];
export function normalizeStyle(n, style) {
  return n===7 ? (formationOptions.includes(style)?style:defaultFormation) : null;
}

// From goalkeeper towards attack. Seven-player matches use the approved 1-3-2-1.
export function rowSizes(n,style) {
  if (n===0) return [];
  if (n===1) return [1];
  if (n===2) return [1,1];
  if (n===3) return [1,1,1];
  if (n===4) return [1,1,1,1];
  if (n===5) return [1,2,1,1];
  if (n===6) return [1,2,2,1];
  if (n===7) return normalizeStyle(n,style).split('-').map(Number);
  if (n===8) return [1,3,3,1];
  const left=n-1;
  const attack=Math.max(1,Math.floor(left/4));
  const defense=Math.ceil((left-attack)/2);
  return [1,defense,left-attack-defense,attack].filter(Boolean);
}

// The rows are ordered from goalkeeper to attack (before they are reversed for display).
export function formationRowRole(rowIndex, rowCount) {
  return rowIndex === 0 ? 'KL' : rowIndex === rowCount-1 ? 'FV' : rowIndex === 1 ? 'DF' : 'OS';
}

