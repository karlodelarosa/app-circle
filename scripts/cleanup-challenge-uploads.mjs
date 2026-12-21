// Server-side maintenance only. Never use a browser-visible key for this worker.
import { createClient } from '@supabase/supabase-js';
const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the server environment.');
const client = createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
const {data,error} = await client.rpc('get_abandoned_circle_challenge_uploads',{p_limit:100});
if (error) throw new Error(`Upload cleanup listing failed (${error.code}).`);
const paths = (data ?? []).map((row) => row.storage_path);
if (paths.length) {
  const {error:removeError} = await client.storage.from('circle-feed-media').remove(paths);
  if (removeError) throw new Error('Upload cleanup could not remove the abandoned objects.');
}
console.log(`Removed ${paths.length} abandoned challenge uploads.`);
