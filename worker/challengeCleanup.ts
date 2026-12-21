interface CleanupEnv {SUPABASE_URL?:string;SUPABASE_SERVICE_ROLE_KEY?:string}
export async function cleanupChallengeUploads(env:CleanupEnv):Promise<number> {
 if(!env.SUPABASE_URL||!env.SUPABASE_SERVICE_ROLE_KEY)throw new Error('Challenge cleanup configuration missing');
 const headers={apikey:env.SUPABASE_SERVICE_ROLE_KEY,authorization:`Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,'content-type':'application/json'};
 const base=env.SUPABASE_URL.replace(/\/$/,'');
 const response=await fetch(`${base}/rest/v1/rpc/get_abandoned_circle_challenge_uploads`,{method:'POST',headers,body:JSON.stringify({p_limit:100}),signal:AbortSignal.timeout(20_000)});
 if(!response.ok)throw new Error(`Challenge cleanup listing failed (${response.status})`);
 const rows:unknown=await response.json();
 if(!Array.isArray(rows)||rows.length>100)throw new Error('Challenge cleanup response invalid');
 const paths=rows.map(row=>row.storage_path as unknown);
 if(paths.some(path=>typeof path!=='string'||!/^[a-f\d-]{36}\/[a-f\d-]{36}\/challenges\/[A-Za-z\d-]+\.webp$/i.test(path)))throw new Error('Challenge cleanup unexpected path');
 if(!paths.length)return 0;
 const removed=await fetch(`${base}/storage/v1/object/circle-feed-media`,{method:'DELETE',headers,body:JSON.stringify({prefixes:paths}),signal:AbortSignal.timeout(20_000)});
 if(!removed.ok)throw new Error(`Challenge cleanup removal failed (${removed.status})`);
 return paths.length;
}
