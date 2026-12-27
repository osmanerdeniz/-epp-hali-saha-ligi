// A browser preference is never permission. Only a fresh server directory can
// authorize a scope; unknown, removed or malformed IDs are ignored.
export const isLeagueUuid=value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
export function normalizeLeagueDirectory(rows){
 if(!Array.isArray(rows))throw new Error('Lig listesi doğrulanamadı.');
 const result=[],seen=new Set();
 for(const row of rows){
  if(!isLeagueUuid(row?.league_id)||typeof row.league_name!=='string'||!['main_admin','assistant_admin','member'].includes(row.role))throw new Error('Lig listesi doğrulanamadı.');
  if(seen.has(row.league_id))continue;
  seen.add(row.league_id);result.push(row);
 }
 return result;
}
export function chooseLeague(rows,...preferences){
 for(const id of preferences)if(rows.some(row=>row.league_id===id))return id;
 return rows[0]?.league_id??null;
}
