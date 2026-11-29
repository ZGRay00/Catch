const {test}=require('node:test');
const assert=require('node:assert/strict');
const {candyPlan,DATA,DEFAULTS,simulatorBox}=require('../dist/pokecatch-helper.user.js');

const now=Date.parse('2026-11-29T08:00:00Z');
function state(){
    return {trainer:{id:'candy-test'},mons:[{uid:'private-charizard',id:6,level:100},{uid:'private-blastoise',id:9,level:100}],
        team:['private-charizard'],eventTeams:{candy:['private-charizard','private-blastoise']},travel:{to:[]},
        adv:{chapter:0,unlocked:65,badges:[],node:0,nodes:[]}};
}
test('factory compares enabled moves on multiple floors, with a higher horizon for an open goal',()=>{
    const save=state();
    const level50=candyPlan(save,{...DEFAULTS,candyFloor:50},'grass');
    assert.ok(level50.context.floors.length>1);
    save.mons[0].ban=['ember','incinerate','flamethrower','fire-blast','overheat','inferno','air-slash','hurricane'];
    const limited=candyPlan(save,{...DEFAULTS,candyFloor:50},'grass');
    assert.ok(limited.currentScore<level50.currentScore);
    save.candy={best:200};
    const open=candyPlan(save,{...DEFAULTS,candyFloor:0},'grass');
    assert.ok(open.context.floors.includes(210));
    assert.ok(open.context.foes.some(foe=>foe.rank===5&&foe.statMult>1));
    const highest=candyPlan(save,{...DEFAULTS,candyFloor:999},'grass');
    assert.equal(highest.context.floor,1000);
    assert.equal(highest.context.battleFloor,999);
});

test('Box exports a dated factory snapshot with alias order and historical rewards',async()=>{
    const save=state();
    save.autoSwitch=false;
    save.candy={played:'2026-11-29',run:{day:'2026-11-29',type:'water',from:1,floor:12,mons:[{src:'private-charizard'}],got:{'rare-candy':5}},
        last:{day:'2026-11-28',type:'fire',from:1,floor:25,team:['private-blastoise','unavailable-private'],got:{'exp-candy-xl':10,coin:100}}};
    const box=await simulatorBox(save,DEFAULTS,now,DATA.build,false,async()=>({scope:'example',secret:'example'}));
    const f=box.conditionsSnapshot.candyFactory;
    assert.deepEqual(f.team,box.members.map(mon=>mon.uid));
    assert.equal(f.theme,'water');
    assert.equal(f.source,'run');
    assert.equal(f.run.floor,12);
    assert.deepEqual(f.last.team,[box.members[1].uid,null]);
    assert.deepEqual(f.last.got,{'exp-candy-xl':10});
    assert.equal(box.conditionsSnapshot.nativeAutoSwitch,false);
    assert.equal(JSON.stringify(box).includes('private-charizard'),false);
    const stale=await simulatorBox({...save,candy:{last:save.candy.last}},DEFAULTS,now,DATA.build,false,async()=>({scope:'example',secret:'example'}));
    assert.equal(stale.conditionsSnapshot.candyFactory.theme,null);
});
