'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const H=require('../../Pokecatch自动助手.user.js');
const data=require('../data/wild-handoff.json');

const now=Date.UTC(2026,10,29,2);
const build=data.build;
const hit=3327;
const row=id=>({...H.DATA.chapters[id],key:String(id),members:[id]});
const target=row(7);
const targets=[129,130];
const enabled=H.normalizeSettings({mode:'shiny',shinySpecies:targets,shinyFastRoute:true});

function nodes(id){
    return data.chapters[id].flatMap(({site:[name,bg,areas,lv],count})=>[
        {type:'item'},...Array.from({length:count},()=>({type:'wild',name,bg,areas,lv})),
    ]);
}

function state(wildN=1000){
    return {trainer:{id:'wild-test',since:123},dex:{},team:[],mons:[],wildN,
        adv:{chapter:7,node:0,speed:4,unlocked:8,nodes:nodes(7),loops:[7]}};
}

test('the detour is opt-in, and refuses unknown bundles, legacy counters and unsupported encounter slots',()=>{
    assert.equal(H.DEFAULTS.shinyFastRoute,false);
    assert.equal(H.normalizeSettings({shinyFastRoute:'true'}).shinyFastRoute,false);
    const s=state();
    const plan=(settings,bundle=build)=>H.planWildHandoff(s,settings,target,targets,now,bundle,{},1.5,false);
    assert.equal(plan(H.normalizeSettings({mode:'shiny'})),null);
    assert.equal(plan(enabled,'deadbeef00'),null);
    s.wildN=undefined;
    assert.equal(plan(enabled),null);
    s.wildN=1000;
    s.adv.nodes.find(n=>n.type==='wild').phenom=true;
    assert.equal(plan(enabled),null);
});

test('the target counter is matched against the actual generated cell and cursor',()=>{
    const s=state(hit-2);
    assert.equal(H.wildHandoffCell(s,target,hit,targets)?.node.name,'Route 21');
    s.wildN--;
    assert.equal(H.wildHandoffCell(s,target,hit,targets),null,'fourth encounter belongs to Route 1');
    s.wildN++;
    s.adv.node=1;
    s.adv.battle={kind:'wild'};
    assert.equal(H.wildHandoffCell(s,target,hit,targets),null,'the present battle has already consumed its roll');
});

test('a modest step gain near the flash does not outweigh the map transfer and staging',()=>{
    const s=state(hit-100);
    assert.equal(H.planWildHandoff(s,enabled,target,targets,now,build,{},undefined,false),null);
    s.wildN=1000;
    const plan=H.planWildHandoff(s,enabled,target,targets,now,build,{},3,false);
    assert.equal(plan?.fast.id,0);
    assert.deepEqual(plan.window,{first:1,last:3});
    assert.ok(plan.saving>0);
});

test('return staging keeps the fast loop and waits for the aligned counter and a settled battle',t=>{
    const original=global.document;
    global.document={querySelectorAll:()=>[{getAttribute:()=>`/bundle/app.${build}.js`}]};
    t.after(()=>{if(original===undefined)delete global.document;else global.document=original;});
    const s=state(), fast=row(0), logs=[], visits=[];
    const engine={settings:enabled,account:s.trainer.id,cooldowns:{},telemetry:{},
        read:()=>s, routeReached:(save,r)=>save.adv.chapter===r.id&&save.adv.loops.length===1&&save.adv.loops[0]===r.id,
        confirmMapArrival:(_s,{row:arrived})=>visits.push(arrived.id),log:text=>logs.push(text)};
    engine.driver={nav:()=>true,clearLoops:()=>{s.adv.loops=[7];return true;},map(next,_state,options){
        if(!options.allowGo())return false;
        visits.push(next.id);
        assert.equal(options.keepSourceLoop,next.id===7);
        return true;
    }};
    engine.wildHandoff={bundle:build,target,fast,targets,hit,window:{first:1,last:3},environment:'',
        stage:'outbound',stageAt:now,lastAdvance:now,counter:s.wildN};
    const p=H.planWildHandoff(s,enabled,target,targets,now,build,{},3,false);
    assert.ok(p,'a distant flash has a route to compare');
    engine.wildHandoff.environment=p.environment;
    assert.equal(H.stepWildHandoff(engine,s,now),true);
    assert.deepEqual(visits,[0]);
    s.adv={...s.adv,chapter:0,nodes:nodes(0),loops:[0]};
    s.wildN=hit-5;
    assert.equal(H.stepWildHandoff(engine,s,now+1000),true);
    assert.deepEqual(visits,[0],'return preparation has not clicked Go');
    s.wildN=hit-2;
    s.adv.battle={kind:'wild'};
    assert.equal(H.stepWildHandoff(engine,s,now+2000),true);
    assert.deepEqual(visits,[0]);
    s.adv.battle=null;
    assert.equal(H.stepWildHandoff(engine,s,now+3000),true);
    assert.deepEqual(visits,[0,7]);
    s.adv={...s.adv,chapter:7,nodes:nodes(7),loops:[0,7]};
    assert.equal(H.stepWildHandoff(engine,s,now+4000),true);
    assert.match(engine.status,/Route 21/);
    s.wildN=hit+1;
    assert.equal(H.stepWildHandoff(engine,s,now+5000),false);
    assert.equal(engine.wildHandoff,null);
    assert.deepEqual(visits,[0,7,7]);
});
