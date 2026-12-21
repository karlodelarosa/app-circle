import type { SupabaseClient } from '@supabase/supabase-js';
export interface ChallengeAchievement { challengeId:string; completedAt:string; feedItemId:string|null; late:boolean }
export interface ChallengeProgress { earned:number; released:number; achievements:ChallengeAchievement[]; circleCounts:Array<{challengeId:string;count:number}> }
export async function loadChallengeProgress(client:SupabaseClient,personId?:string,circleId?:string):Promise<ChallengeProgress> {
 const {data,error}=await client.rpc('get_circle_weekly_challenge_progress',{p_person_id:personId??null,p_circle_id:circleId??null});
 if(error) throw error;
 return data as ChallengeProgress;
}
