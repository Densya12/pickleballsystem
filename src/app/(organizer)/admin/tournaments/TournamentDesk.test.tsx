import {fireEvent,render,screen,waitFor} from '@testing-library/react';
import {beforeEach,describe,expect,it,vi} from 'vitest';
import type {DeskState} from '@/lib/tournament/desk';
import {TournamentDesk} from './TournamentDesk';
const mock=vi.hoisted(()=>({state:null as DeskState|null,desk:vi.fn(async()=>true),score:vi.fn(),discard:vi.fn()}));
vi.mock('@/lib/tournament/useTournamentDesk',()=>({useTournamentDesk:()=>({...mock,items:[],online:true,error:'',busy:false,refresh:async()=>mock.state})}));
function state(admin=false):DeskState{return {id:'event',name:'Dummy event',revision:4,admin,court_count:1,rest:0,points:11,margin:2,needed:2,format:'side_out',confirmed:true,teams:[],assignments:[{court:1,user:'scorer'}],audit:[],fixtures:[{id:'match',team_a:'a',team_b:'b',name_a:'North',name_b:'South',pool_number:1,round_number:1,status:'playing',court_number:1,score_revision:2,games:[{a:0,b:0}],scoring_rules:{points:11,margin:2,games:2,format:'side_out'},winner:null,finished_at:null,ineligible:null}]};}
beforeEach(()=>{vi.clearAllMocks();mock.state=state();});
describe('T3 court and desk boundaries',()=>{
 it('offers assigned scorers labeled points and current game without desk controls',()=>{
  mock.state!.fixtures[0].games=[{a:0,b:1}];
  render(<TournamentDesk initial={mock.state!} userId="scorer"/>);
  expect(screen.queryByRole('region',{name:'Event operations'})).not.toBeInTheDocument();
  expect(screen.queryByRole('region',{name:'Arrival check-in'})).not.toBeInTheDocument();
  expect(screen.getByTestId('score-match-0')).toHaveTextContent('Game 1: 0 – 1');
  fireEvent.click(screen.getByRole('button',{name:'Add 1 point: North'}));expect(mock.score).toHaveBeenCalledWith(mock.state!.fixtures[0],'point',{side:'a',delta:1});
  fireEvent.click(screen.getByRole('button',{name:'Correct −1 point: South'}));expect(mock.score).toHaveBeenLastCalledWith(mock.state!.fixtures[0],'point',{side:'b',delta:-1});
 });
 it('distinguishes a completed game from a completed match and asks before finalizing',()=>{
  mock.state!.fixtures[0].games=[{a:11,b:0}];const {rerender}=render(<TournamentDesk initial={mock.state!} userId="scorer"/>);
  expect(screen.getByRole('button',{name:'Start next game'})).toBeInTheDocument();expect(screen.queryByRole('button',{name:'Finalize match and release court'})).not.toBeInTheDocument();
  mock.state={...mock.state!,fixtures:[{...mock.state!.fixtures[0],games:[{a:11,b:0},{a:11,b:9}]}]};rerender(<TournamentDesk initial={mock.state} userId="scorer"/>);
  const confirm=vi.spyOn(window,'confirm').mockReturnValue(false);fireEvent.click(screen.getByRole('button',{name:'Finalize match and release court'}));expect(mock.score).not.toHaveBeenCalled();
  confirm.mockReturnValue(true);fireEvent.click(screen.getByRole('button',{name:'Finalize match and release court'}));expect(mock.score).toHaveBeenCalledWith(mock.state.fixtures[0],'finalize');confirm.mockRestore();
 });
 it('settings keep the form revision when polling receives a later desk snapshot',async()=>{
  mock.state=state(true);const initial=mock.state;const {rerender}=render(<TournamentDesk initial={initial} userId="admin"/>);
  mock.state={...initial,revision:9,points:15};rerender(<TournamentDesk initial={initial} userId="admin"/>);
  expect(screen.getByLabelText('Points to win a game')).toHaveValue(11);
  fireEvent.change(screen.getByLabelText('Points to win a game'),{target:{value:'13'}});fireEvent.click(screen.getByRole('button',{name:'Save settings'}));
  await waitFor(()=>expect(mock.desk).toHaveBeenCalledWith('settings',expect.objectContaining({points:13}),4));
 });
});
