import React, {createContext,useContext} from 'react';
import { isolatedPreview } from './supabase';

// The original EPP league is still the only enabled entry point. Future
// league selection must validate membership before mounting a new scope.
export const LEGACY_LEAGUE_ID=isolatedPreview.enabled?isolatedPreview.leagueId:'58864905-5ba1-4a6c-83fb-5204b7879718';
const LeagueScope=createContext(null);
const isUuid=value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

export function LeagueScopeProvider({leagueId,children}){
 if(!isUuid(leagueId)) throw new Error('Geçerli lig kimliği gerekli.');
 // Changing the verified scope unmounts the complete subtree, including old
 // requests, listeners, administrative forms and page state.
 return <LeagueScope.Provider key={leagueId} value={leagueId}>{children}</LeagueScope.Provider>;
}
export function useLeagueId(){
 const leagueId=useContext(LeagueScope);
 if(!leagueId) throw new Error('Lig kapsamı eksik.');
 return leagueId;
}
