import {fireEvent,render,screen} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import {ProfileAchievements} from './ProfileAchievements';
import {demoChallenges} from '../data/challenges';
const fixture=vi.hoisted(()=>({feedItemId:null as string|null}));
vi.mock('../hooks/useChallengeSchedule',()=>({useChallengeSchedule:()=>({enabled:true,now:Date.parse('2026-12-22T00:00Z'),challenges:demoChallenges('org')})}));
vi.mock('../hooks/useChallengeProgress',()=>({useChallengeProgress:()=>({progress:{earned:1,released:1,achievements:[{challengeId:'demo-challenge-1',completedAt:'2026-12-21T16:30:00Z',feedItemId:fixture.feedItemId,late:false}],circleCounts:[]},loading:false})}));
it('shows earned and locked badges with a Manila earned date',()=>{
 render(<MemoryRouter><ProfileAchievements personId="person"/></MemoryRouter>);
 expect(screen.getByText('1 weekly challenges completed')).toBeVisible();expect(screen.getByText('Dec 22, 2026')).toBeVisible();expect(screen.getAllByText('Locked')).toHaveLength(4);
 fireEvent.click(screen.getByRole('link',{name:/Hello, Circles!/}));
 expect(screen.getByRole('dialog')).toBeVisible();expect(screen.getByText('This submission is private or hidden from your feed.')).toBeVisible();expect(screen.queryByRole('link',{name:'View submission'})).not.toBeInTheDocument();
});
