import { cleanupChallengeUploads } from './challengeCleanup';
afterEach(()=>vi.unstubAllGlobals());
it('removes only maintenance candidates and reports a count',async()=>{
 const path='41000000-0000-4000-8000-000000000010/41000000-0000-4000-8000-000000000102/challenges/photo.webp';
 const request=vi.fn().mockResolvedValueOnce(Response.json([{storage_path:path}])).mockResolvedValueOnce(Response.json([]));vi.stubGlobal('fetch',request);
 expect(await cleanupChallengeUploads({SUPABASE_URL:'https://example.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'test-key'})).toBe(1);
 expect(JSON.parse(request.mock.calls[1][1].body)).toEqual({prefixes:[path]});
});
it('does not delete when the server cannot confirm candidates',async()=>{
 const request=vi.fn().mockResolvedValue(new Response(null,{status:503}));vi.stubGlobal('fetch',request);
 await expect(cleanupChallengeUploads({SUPABASE_URL:'https://example.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'test-key'})).rejects.toThrow('listing failed');expect(request).toHaveBeenCalledTimes(1);
});
it('refuses unexpected storage paths',async()=>{
 vi.stubGlobal('fetch',vi.fn().mockResolvedValue(Response.json([{storage_path:'other-bucket/file'}])));
 await expect(cleanupChallengeUploads({SUPABASE_URL:'https://example.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'test-key'})).rejects.toThrow('unexpected path');
});
