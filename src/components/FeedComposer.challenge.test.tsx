import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { FeedComposer } from './FeedComposer';
import { demoChallenges } from '../data/challenges';
import { completeChallenge } from '../services/challengeCompletion';
import { uploadFeedPhotos } from '../services/feed';
vi.mock('../AppContext', () => ({ useCircles: () => ({ data: { organization:{id:'org'}, currentUser:{id:'person',personId:'person',fullName:'Member'}, group:{id:'circle'}, groups:[{id:'circle',name:'Our Circle'}] },demoMode:false }) }));
vi.mock('../lib/supabase', () => ({ supabase:{} }));
vi.mock('../services/challengeCompletion', () => ({ completeChallenge:vi.fn() }));
vi.mock('../services/feed', () => ({ createFeedPost:vi.fn(),uploadFeedPhotos:vi.fn() }));
function open(photo = false) { return render(<MemoryRouter><FeedComposer onCreated={vi.fn()} onPrayer={vi.fn()} challenge={{ mission:{...demoChallenges('org')[0],requiresPhoto:photo},circles:[{id:'circle',name:'Our Circle'}],now:Date.parse('2026-12-22T00:00Z') }} onChallengeCreated={vi.fn()} /></MemoryRouter>); }
beforeEach(() => { vi.clearAllMocks(); vi.mocked(uploadFeedPhotos).mockResolvedValue([]); vi.mocked(completeChallenge).mockResolvedValue({feedItemId:'feed',completedAt:'now',suspended:false,late:false}); });
it('attaches the challenge and defaults to its participating Circle without prefilled content', () => {
 open(); expect(screen.getByLabelText('Share an update')).toHaveValue('');
 expect(screen.getByLabelText('Post audience')).toHaveValue('circle');
 expect(screen.getByText(/Weekly Challenge · Week 01 · Hello, Circles!/)).toBeVisible();
 expect(completeChallenge).not.toHaveBeenCalled();
});
it('only publishes on submit and preserves the draft on failure for a safe retry', async () => {
 vi.mocked(completeChallenge).mockRejectedValueOnce(new Error('Network interrupted'));
 open(); fireEvent.change(screen.getByLabelText('Share an update'),{target:{value:'My introduction'}});
 fireEvent.click(screen.getByRole('button',{name:'Share & complete challenge'}));
 await screen.findByText('Network interrupted');
 expect(screen.getByLabelText('Share an update')).toHaveValue('My introduction');
 fireEvent.click(screen.getByRole('button',{name:'Share & complete challenge'}));
 await waitFor(() => expect(completeChallenge).toHaveBeenCalledTimes(2));
 expect(uploadFeedPhotos).toHaveBeenCalledOnce();
 expect(completeChallenge).toHaveBeenLastCalledWith(expect.anything(),expect.objectContaining({audience:'circle',participatingCircleId:'circle',body:'My introduction'}));
});
it('blocks a photo mission without a photo', async () => {
 open(true); fireEvent.change(screen.getByLabelText('Share an update'),{target:{value:'Hello'}});
 fireEvent.click(screen.getByRole('button',{name:'Share & complete challenge'}));
 await screen.findByText('Add a photo to complete this challenge.');
 expect(completeChallenge).not.toHaveBeenCalled();
});
