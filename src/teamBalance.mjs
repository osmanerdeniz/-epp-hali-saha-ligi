import { getPositions } from './positionScores.js';

const roles = ['KL', 'DF', 'OS', 'FV'];
const validScore = value => value != null && Number.isFinite(Number(value)) && Number(value) >= 1 && Number(value) <= 10 ? Number(value) : null;
const indexByPlayer = rows => new Map((rows || []).map(row => [row.player_id, row]));
const mean = values => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;

// Match the profile card's readiness gate, season progress and positional coefficients.
export function buildBalanceProfiles(players, { skills, categories, progress, preferences }) {
  const skillMap = indexByPlayer(skills), categoryMap = indexByPlayer(categories);
  const progressMap = indexByPlayer(progress), preferenceMap = indexByPlayer(preferences);
  const profiles = Object.fromEntries(players.map(player => {
    const id = player.id, skill = skillMap.get(id), season = progressMap.get(id);
    const rented = player.rented_keeper_slot != null;
    const initial = season?.initial_scores || categoryMap.get(id) || {};
    const current = season?.current_scores || initial;
    const preferred = preferenceMap.get(id)?.position;
    const ready = Boolean(skill?.is_ready) && !rented;
    const positions = ready ? getPositions(current, preferred) : [];
    const role = rented ? 'KL' : roles.includes(preferred) ? preferred : positions[0]?.code || null;
    const overall = ready ? validScore(season?.current_scores?.overall ?? season?.initial_scores?.overall ?? skill?.average_rating) : null;
    const rolePower = positions.find(position => position.code === role)?.fit ?? null;
    const positionPowers = Object.fromEntries(positions.map(position => [position.code, position.fit]));
    return [id, { id, role, overall, rolePower, positionPowers, rented }];
  }));
  return profiles;
}

 
// Use identical, league-scoped profile data in the balancing editor, saved formation
// and match promotion. The score readiness and coefficients remain unchanged.
export async function loadBalanceProfiles(client, leagueId, seasonId, players) {
  if (!players.length) return {};
  const [skills,categories,preferences,progress] = (await Promise.all([
    client.rpc('get_initial_rating_groups',{p_league_id:leagueId}),
    client.rpc('get_card_category_averages_v2',{p_league_id:leagueId}),
    client.from('player_preferred_positions').select('player_id,position,players!inner(league_id)').eq('players.league_id',leagueId),
    seasonId ? client.rpc('get_season_skill_progress',{p_league_id:leagueId,p_season_id:seasonId}) : Promise.resolve({data:[]})
  ])).map(result => { if (result.error) throw result.error; return result.data; });
  return buildBalanceProfiles(players,{skills,categories,preferences,progress});
}

// The rows are ordered from goalkeeper to attack (before they are reversed for display).
export function formationRowRole(rowIndex, rowCount) {
  return rowIndex === 0 ? 'KL' : rowIndex === rowCount-1 ? 'FV' : rowIndex === 1 ? 'DF' : 'OS';
}

export const formationRoleLabels = {KL:'Kaleci',DF:'Savunma',OS:'Orta saha',FV:'Forvet'};
export function positionPower(profile, role = profile?.role) {
  if (!profile || !role || profile.rented) return null;
  const value = profile.positionPowers?.[role] ?? (profile.role === role ? profile.rolePower : null);
  return value != null && Number.isFinite(Number(value)) && Number(value) >= 0 && Number(value) <= 10 ? Number(value) : null;
}

// Player cards use the 100-point scale; use one decimal consistently on lineups.
export function formatStrength(value) {
  return value == null || !Number.isFinite(Number(value)) ? '—' : (Number(value)*10).toLocaleString('tr-TR',{minimumFractionDigits:1,maximumFractionDigits:1});
}
export function teamStrengthText(summary) {
  return formatStrength(summary?.average)+(summary?.average!=null && summary.estimated>0?' (tahmini)':'');
}

// Unrated players are not given fake permanent ratings. The available participants'
// mean is used as a neutral estimate during balancing only.
function prepare(ids, profiles) {
  const entries = ids.map(id => profiles[id] || { id, role: null, overall: null, rolePower: null, rented: false });
  const average = mean(entries.flatMap(p => p.overall == null ? [] : [p.overall]));
  const roleMeans = Object.fromEntries(roles.map(role => [role, mean(entries.flatMap(p => p.role === role && p.rolePower != null ? [p.rolePower] : []))]));
  return entries.map(p => ({
    ...p, estimatedOverall: p.overall ?? average,
    estimatedRolePower: p.rolePower ?? roleMeans[p.role] ?? average,
  }));
}

export function teamBalanceSummary(draft, profiles) {
  const entries = prepare(Object.keys(draft), profiles);
  return Object.fromEntries(['A','B'].map(team => {
    const members = entries.filter(p => draft[p.id] === team);
    return [team, {
      count: members.length,
      roles: Object.fromEntries(roles.map(role => [role, members.filter(p=>p.role===role).length])),
      unknownRole: members.filter(p => !p.role).length,
      average: mean(members.flatMap(p => p.estimatedOverall == null ? [] : [p.estimatedOverall])),
      estimated: members.filter(p=>p.overall == null).length,
    }];
  }));
}

// Keep non-poll/attendance-locked members in their assigned team. Choose the closest
// feasible sizes and split goalkeepers first. Optimize general strength, role strength,
// role counts and the distribution of unmeasured players across the remaining slots.
function partitionKey(draft, ids) {
  if (!ids.every(id => ['A','B'].includes(draft[id]))) return null;
  return ['A','B'].map(team => ids.filter(id=>draft[id]===team).join(',')).sort().join('|');
}

export function balanceTeams(candidates, original, profiles, previousDrafts = []) {
  const accepted = new Set(candidates.map(p => p.id));
  const locked = new Map(original.filter(m => !accepted.has(m.player_id) || m.attendance_status !== 'pending')
    .map(m => [m.player_id, m.team]));
  const ids = [...new Set([...accepted, ...original.map(m=>m.player_id)])].sort();
  if (ids.length < 2) throw new Error('Takım oluşturmak için en az 2 oyuncu gerekli.');
  const entries = prepare(ids, profiles);
  const recentKeys = new Set(previousDrafts.map(draft=>partitionKey(draft,ids)).filter(Boolean));
  const lastKey = previousDrafts.length ? partitionKey(previousDrafts[previousDrafts.length-1],ids) : null;
  const movable = entries.filter(p => !locked.has(p.id));
  const fixed = entries.filter(p => locked.has(p.id));
  const fixedA = fixed.filter(p => locked.get(p.id) === 'A').length;
  const fixedB = fixed.length - fixedA;
  if (fixedA===ids.length || fixedB===ids.length) throw new Error('Kilitli kadro nedeniyle iki takım oluşturulamıyor.');
  const targets = [...new Set([Math.floor(ids.length/2),Math.ceil(ids.length/2)].map(n => Math.max(fixedA, Math.min(ids.length-fixedB,n))))];
  const vector = p => {
    const index = roles.indexOf(p.role);
    return [1, Number(p.role==='KL'), p.estimatedOverall ?? 0, Number(p.overall==null),
      ...roles.map((_,i)=>Number(index===i)), ...roles.map((_,i)=>index===i ? (p.estimatedRolePower ?? 0) : 0), Number(p.rented)];
  };
  const vectors = movable.map(vector);
  const total = Array(13).fill(0), start = Array(13).fill(0);
  const add = (into, from, sign=1) => { for(let i=0;i<into.length;i++) into[i] += from[i]*sign; };
  entries.forEach(p=>add(total,vector(p)));
  fixed.filter(p=>locked.get(p.id)==='A').forEach(p=>add(start,vector(p)));
  function objective(a) {
    const bCount = total[0]-a[0];
    const diff = i => Math.abs(a[i]*2-total[i]);
    const size = diff(0), keeper = diff(1);
    const general = a[0] && bCount ? Math.abs(a[2]/a[0]-(total[2]-a[2])/bCount)*Math.min(a[0],bCount) : Infinity;
    const roleCount = [5,6,7].reduce((sum,i)=>sum+diff(i),0);
    const rolePower = [8,9,10,11].reduce((sum,i)=>sum+Math.abs(a[i]/Math.max(1,a[0])-(total[i]-a[i])/Math.max(1,bCount))*Math.min(a[0],bCount),0);
    return [size, diff(12), keeper, general + 0.5*rolePower + 4*roleCount + diff(3)];
  }
  function better(a,b) {
    if(!b)return true;
    for(let i=0;i<a.length;i++) { if(a[i]<b[i]-1e-9)return true; if(a[i]>b[i]+1e-9)return false; }
    return false;
  }
  let best = null, bestCost = null, fresh = null, freshCost = null, different = null, differentCost = null;
  const makeDraft = selected => {
    const chosen = new Set(selected);
    return Object.fromEntries([...locked, ...movable.map((p,i)=>[p.id,chosen.has(i)?'A':'B'])]);
  };
  function consider(selected, a) {
    const cost=objective(a);
    if (better(cost,bestCost)) { bestCost=cost; best=[...selected]; }
    if (!recentKeys.size) return;
    // Avoid constructing candidate objects unless they might improve a result.
    if (!better(cost,freshCost) && !better(cost,differentCost)) return;
    const key = partitionKey(makeDraft(selected),ids);
    if (!recentKeys.has(key) && better(cost,freshCost)) {freshCost=cost;fresh=[...selected];}
    if (key!==lastKey && better(cost,differentCost)) {differentCost=cost;different=[...selected];}
  }
  for (const target of targets) {
    const need = target - fixedA;
    if (movable.length <= 20) {
      // Exhaustive search for normal 7v7/8v8 rosters; no random allocation.
      const a = start.slice(), selected = [];
      function visit(i,left) {
        if (left===0) {consider(selected,a);return;}
        if(movable.length-i<left)return;
        selected.push(i);add(a,vectors[i]);visit(i+1,left-1);add(a,vectors[i],-1);selected.pop();
        visit(i+1,left);
      }
      visit(0,need);
    } else {
      // Bounded deterministic greedy + pairwise swaps for unusually large squads.
      const a = start.slice(), selected = new Set();
      while(selected.size<need) {
        let bestIndex=-1, cost=null;
        for(let i=0;i<movable.length;i++) if(!selected.has(i)) {
          add(a,vectors[i]);const next=objective(a);add(a,vectors[i],-1);
          if(better(next,cost)){bestIndex=i;cost=next;}
        }
        selected.add(bestIndex);add(a,vectors[bestIndex]);
      }
      for(let pass=0;pass<40;pass++) {
        let cost=objective(a), swap=null;
        for(const i of selected) for(let j=0;j<movable.length;j++) if(!selected.has(j)) {
          add(a,vectors[i],-1);add(a,vectors[j]);const next=objective(a);
          add(a,vectors[j],-1);add(a,vectors[i]);
          if(better(next,cost)){cost=next;swap=[i,j];}
        }
        if(!swap)break;
        selected.delete(swap[0]);selected.add(swap[1]);
        add(a,vectors[swap[0]],-1);add(a,vectors[swap[1]]);
      }
      consider(selected,a);
    }
  }
  const sameHardBalance = cost => cost && cost.slice(0,3).every((value,i)=>value===bestCost[i]);
  const picked = sameHardBalance(freshCost) ? fresh : sameHardBalance(differentCost) ? different : best;
  return makeDraft(picked);
}
