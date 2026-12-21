// Current rosters never include archived or explicitly inactive records.
export const activePlayers = players => (players||[]).filter(p=>p.is_active===true);
export const activeRegularPlayers = players => activePlayers(players).filter(p=>!p.is_guest);
export const activePlayerIds = players => new Set(activePlayers(players).map(p=>p.id));
export const onlyActiveRows = (rows,ids) => (rows||[]).filter(r=>ids?.has(r.player_id));
