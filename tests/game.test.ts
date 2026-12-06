import test from 'node:test';
import assert from 'node:assert/strict';
import { makeDeck, createState, reduce, toView, botAction, type Card, type State, type Value } from '../supabase/functions/_shared/game';

const card = (id:string, color:Card['color'], value:Value):Card=>({id,color,value});
function setup(count=3) {
  let s=createState('ABC123','a','Ada',{decks:1,startingCards:7,targetScore:0});
  for(let i=1;i<count;i++)s=reduce(s,String.fromCharCode(97+i),{type:'join',name:`Oyuncu ${i}`});
  s.players.forEach(p=>{p.ready=true;});return s;
}
function playing(count=3):State {
  const s=setup(count);s.phase='playing';s.activeColor='red';s.turn=0;
  s.discard=[card('top','red',5)];s.deck=[card('d1','green',8),card('d2','blue',9),card('d3','green',3),card('d4','yellow',7),card('d5','blue',6),card('d6','green',6),card('d7','yellow',9)];
  s.players[0].hand=[card('a1','red',8),card('a2','yellow',2)];
  s.players[1].hand=[card('b1','blue',5),card('b2','yellow',3)];
  if(count>2)s.players[2].hand=[card('c1','green',5),card('c2','yellow',4)];
  return s;
}
test('classic deck composition; double deck has unique IDs',()=>{
  const d=makeDeck();assert.equal(d.length,108);assert.equal(d.filter(c=>c.value===0).length,4);assert.equal(d.filter(c=>c.value==='draw4').length,4);assert.equal(d.filter(c=>c.color==='red').length,25);
  const double=makeDeck(2);assert.equal(double.length,216);assert.equal(new Set(double.map(c=>c.id)).size,216);
});
test('11 players are supported; manager does not consume a seat',()=>{
  let s=createState('ABC123','host',null,{decks:1,startingCards:7,targetScore:0});
  for(let i=0;i<11;i++)s=reduce(s,`p${i}`,{type:'join',name:`P${i}`});
  assert.equal(s.players.length,11);assert.equal(toView(s,'host').me,null);
  assert.throws(()=>reduce(s,'extra',{type:'join',name:'Extra'}),/Masa dolu/);
});
test('start enforces host, readiness and minimum players',()=>{
  const s=setup();s.players[1].ready=false;
  assert.throws(()=>reduce(s,'a',{type:'start'}),/hazır/);s.players[1].ready=true;
  assert.throws(()=>reduce(s,'b',{type:'start'}),/yöneticisi/);
  const next=reduce(s,'a',{type:'start'});assert.equal(next.phase,'playing');assert.ok(next.players.every(p=>p.hand.length===7||p.hand.length===9));assert.notEqual(next.discard[0].value,'draw4');
});
test('views never contain opponents hands, deck order or hidden +4 legality',()=>{
  const s=playing();s.pending={actor:'a',target:'b',illegal:true,evidence:s.players[0].hand};
  const a=toView(s,'a');assert.ok(a.me?.hand);assert.equal('hand' in a.players[1],false);assert.equal('deck' in a,false);assert.equal('illegal' in a.pending!,false);assert.equal('evidence' in a.pending!,false);
  assert.throws(()=>toView(s,'outsider'),/üye/);
});
test('matching rules, immutable input and out-of-turn rejection',()=>{
  const s=playing();assert.throws(()=>reduce(s,'b',{type:'play',cardId:'b1'}),/sıra/);
  assert.throws(()=>reduce(s,'a',{type:'play',cardId:'a2'}),/oynanamıyor/);
  const n=reduce(s,'a',{type:'play',cardId:'a1',uno:true});assert.equal(n.turn,1);assert.equal(s.players[0].hand.length,2);assert.equal(n.players[0].hand.length,1);assert.equal(n.vulnerable,null);
});
test('draws exactly one; only newly drawn card can be played, or passed',()=>{
  const s=playing();s.deck.push(card('new','red',7));
  const n=reduce(s,'a',{type:'draw'});assert.equal(n.drawnId,'new');assert.equal(n.players[0].hand.length,3);
  assert.throws(()=>reduce(n,'a',{type:'draw'}),/zaten/);assert.throws(()=>reduce(n,'a',{type:'play',cardId:'a1'}),/çektiğin/);
  assert.equal(reduce(n,'a',{type:'pass'}).turn,1);assert.equal(reduce(n,'a',{type:'play',cardId:'new'}).turn,1);
});
test('unplayable drawn card ends turn immediately',()=>{const n=reduce(playing(),'a',{type:'draw'});assert.equal(n.turn,1);assert.equal(n.drawnId,null);});
test('+2 draws two and skips, with no stacking window',()=>{
  const s=playing();s.players[0].hand[0]=card('a1','red','draw2');
  const n=reduce(s,'a',{type:'play',cardId:'a1'});assert.equal(n.players[1].hand.length,4);assert.equal(n.turn,2);assert.throws(()=>reduce(n,'b',{type:'draw'}),/sıra/);
});
test('two-player reverse and skip return play to actor',()=>{
  for(const value of ['reverse','skip'] as const){const s=playing(2);s.players[0].hand[0]=card('a1','red',value);assert.equal(reduce(s,'a',{type:'play',cardId:'a1'}).turn,0);}
});
test('successful +4 challenge penalizes offender and preserves challenger turn',()=>{
  const s=playing();s.players[0].hand.push(card('four','wild','draw4'));
  const n=reduce(s,'a',{type:'play',cardId:'four',color:'blue'});assert.equal(n.pending?.illegal,true);assert.equal(n.turn,1);
  const result=reduce(n,'b',{type:'resolve4',challenge:true});assert.equal(result.players[0].hand.length,6);assert.equal(result.players[1].hand.length,2);assert.equal(result.turn,1);
  assert.equal(toView(result,'b').challengeEvidence?.length,3);assert.equal(toView(result,'a').challengeEvidence,null);
});
test('failed +4 challenge draws six and skips; accepts draws four',()=>{
  const s=playing();s.players[0].hand=[card('other','yellow',2),card('four','wild','draw4')];
  const n=reduce(s,'a',{type:'play',cardId:'four',color:'blue'});
  const fail=reduce(n,'b',{type:'resolve4',challenge:true});assert.equal(fail.players[1].hand.length,8);assert.equal(fail.turn,2);
  assert.equal(reduce(n,'b',{type:'resolve4',challenge:false}).players[1].hand.length,6);
});
test('a final +4 resolves penalties before scoring',()=>{
  const s=playing();s.players[0].hand=[card('four','wild','draw4')];
  const n=reduce(s,'a',{type:'play',cardId:'four',color:'blue'});assert.equal(n.phase,'playing');
  const end=reduce(n,'b',{type:'resolve4',challenge:false});assert.equal(end.phase,'finished');assert.equal(end.winner,'a');assert.ok(end.players[0].score>0);
});
test('UNO catch window closes when next player begins a move',()=>{
  const n=reduce(playing(),'a',{type:'play',cardId:'a1'});assert.equal(n.vulnerable,'a');
  const caught=reduce(n,'c',{type:'catch'});assert.equal(caught.players[0].hand.length,3);assert.equal(caught.vulnerable,null);
  const after=reduce(n,'b',{type:'draw'});assert.equal(after.vulnerable,null);assert.throws(()=>reduce(after,'c',{type:'catch'}),/yakalanabilecek/);
});
test('UNO may be declared before being caught',()=>{const n=reduce(playing(),'a',{type:'play',cardId:'a1'});assert.equal(reduce(n,'a',{type:'uno'}).vulnerable,null);});
test('deck recycling preserves top discard and all card identities',()=>{
  const s=playing();s.deck=[];s.discard=[card('old1','green',2),card('old2','blue',4),card('top','red',5)];
  const n=reduce(s,'a',{type:'draw'});assert.equal(n.discard.length,1);assert.equal(n.discard[0].id,'top');assert.equal(n.deck.length,1);assert.equal(n.players[0].hand.length,3);
});
test('character claim conflicts are rejected atomically by state reduction',()=>{
  let s=setup();s=reduce(s,'a',{type:'photos',ids:['portrait-1'],epoch:'session-1'},1000);
  s=reduce(s,'a',{type:'character',id:'portrait-1'},1100);
  assert.throws(()=>reduce(s,'b',{type:'character',id:'portrait-1'},1100),/seçildi/);
  assert.throws(()=>reduce(s,'b',{type:'character',id:'portrait-1'},20000),/kullanılamıyor/);
  s=reduce(s,'a',{type:'character',id:null},1200);assert.equal(reduce(s,'b',{type:'character',id:'portrait-1'},1200).players[1].characterId,'portrait-1');
});
test('photos cannot be uploaded by players or changed after start',()=>{
  assert.throws(()=>reduce(setup(),'b',{type:'photos',ids:[],epoch:'e'}),/lobide/);
  assert.throws(()=>reduce(playing(),'a',{type:'photos',ids:[],epoch:'e'}),/lobide/);
});
test('random bot matches terminate without losing cards or leaking state',()=>{
  for(let run=0;run<20;run++){
    let s=reduce(setup(run%2?2:5),'a',{type:'start'});
    for(let step=0;s.phase==='playing'&&step<4000;step++){
      s=reduce(s,s.players[s.turn].id,botAction(s));
      assert.equal(s.deck.length+s.discard.length+s.players.reduce((n,p)=>n+p.hand.length,0),108);
      const all=[...s.deck,...s.discard,...s.players.flatMap(p=>p.hand)];assert.equal(new Set(all.map(c=>c.id)).size,108);
    }
    assert.equal(s.phase,'finished');assert.ok(s.winner);
  }
});
