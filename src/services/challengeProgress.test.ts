import type { SupabaseClient } from '@supabase/supabase-js';
import { loadChallengeProgress } from './challengeProgress';
it('loads authorized achievements and Circle aggregates without client-supplied awards', async () => {
 const payload={earned:1,released:2,achievements:[],circleCounts:[]};
 const rpc=vi.fn().mockResolvedValue({data:payload,error:null});
 expect(await loadChallengeProgress({rpc} as unknown as SupabaseClient,'person','circle')).toEqual(payload);
 expect(rpc).toHaveBeenCalledWith('get_circle_weekly_challenge_progress',{p_person_id:'person',p_circle_id:'circle'});
});
it('propagates denied profile and Circle access', async () => {
 const rpc=vi.fn().mockResolvedValue({data:null,error:new Error('Access denied')});
 await expect(loadChallengeProgress({rpc} as unknown as SupabaseClient,'other','private')).rejects.toThrow('Access denied');
});
