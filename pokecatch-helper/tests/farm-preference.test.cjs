'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const H=require('../dist/pokecatch-helper.user.js');

const now=Date.UTC(2026,10,29,10);
const normal=id=>{
    const chapter=H.DATA.chapters.find(c=>c.id===id);
    return {...chapter,key:String(chapter.loop),members:[id],trainingSafe:true};
};
const preferred={...normal(0),rate:100};
const faster={...normal(1),rate:200};
const nodes=[{type:'wild'},{type:'trainer'},{type:'heal'},{type:'wild'}];

function fixture(mode){
    const s={trainer:{id:'farm'},money:0,mons:[{uid:'a',id:6,level:40}],team:['a'],travel:{to:[]},
        adv:{chapter:0,unlocked:8,loops:[0],node:0,nodes,runs:6,deaths:{}}};
    const storage={getItem:()=>null,setItem:()=>{},removeItem:()=>{}};
    const e=new H.Engine(storage,{mode,[mode+'Map']:preferred.key,[mode+'Node']:2,autoTeam:false});
    e.account='farm';
    e.running=true;
    e.read=()=>s;
    e.automation.autoBuff=()=>false;
    e.automation.autoBuddy=()=>false;
    const moves=[];
    e.travel=row=>moves.push(row.key);
    e.driver.nav=()=>true;
    return {s,e,moves};
}

test('map and node preferences are independent for money, training and saved jobs',()=>{
    const defaults=H.normalizeSettings({});
    assert.equal(defaults.moneyMap,'');
    assert.equal(defaults.trainNode,0);
    const cfg=H.normalizeSettings({moneyMap:preferred.key,moneyNode:2,trainMap:faster.key,trainNode:4});
    const job=H.normalizeJobs([{settings:{...cfg,mode:'train'}}])[0];
    assert.deepEqual([job.settings.moneyMap,job.settings.moneyNode,job.settings.trainMap,job.settings.trainNode],[preferred.key,2,faster.key,4]);
    const league=String(H.DATA.chapters.find(c=>c.league).loop);
    assert.equal(H.normalizeSettings({trainMap:league,trainNode:2}).trainNode,0);
    assert.equal(H.normalizeSettings({moneyMap:'submitted',moneyNode:2}).moneyMap,'');
    assert.equal(H.normalizeSettings({moneyMap:preferred.key,moneyNode:2.5}).moneyNode,0);
});

for(const mode of ['money','train']){
    const farm=(e,s,time=now)=>mode==='money'?e.money(s,time):e.farm(s,time,'train');

    test(`${mode} selects the preferred map over a higher yield and falls back during cooldown`,()=>{
        const {e,s,moves}=fixture(mode);
        s.adv.chapter=2;
        s.adv.loops=[2];
        e.rankedYieldRoutes=(state,kind,cooldowns,time)=>[faster,preferred].filter(row=>!(cooldowns[row.key]>time));
        farm(e,s);
        assert.deepEqual(moves,[preferred.key]);
        e.cooldowns[preferred.key]=now+2000;
        farm(e,s,now+1000);
        assert.deepEqual(moves,[preferred.key,faster.key]);
        s.adv.chapter=faster.id;s.adv.loops=[faster.loop];
        if(mode==='train')e.confirmMapArrival(s,{row:faster},now+1000);
        farm(e,s,now+1200);
        assert.equal(e.visit.farmPlan,undefined,'fallback does not hold past the preferred map cooldown');
        farm(e,s,now+2100);
        assert.deepEqual(moves,[preferred.key,faster.key,preferred.key]);
    });

    test(`${mode} restarts only after the chosen node settles and verifies the native reset`,()=>{
        const {e,s}=fixture(mode);
        e.confirmMapArrival(s,{row:preferred},now);
        e.rankedYieldRoutes=()=>[faster,preferred];
        const visit=e.visit,calls=[];
        e.driver.map=(row,state,options)=>{calls.push([row.key,state.adv.node,options.farmSegment]);return true;};
        s.adv.node=1;
        farm(e,s);
        s.adv.node=2;s.adv.battle={kind:'wild'};
        farm(e,s,now+1000);
        delete s.adv.battle;s.adv.pending={type:'reward'};
        farm(e,s,now+2000);
        assert.deepEqual(calls,[]);
        delete s.adv.pending;
        farm(e,s,now+3000);
        const pending=e.driver.pendingMap;
        assert.deepEqual(calls,[[preferred.key,2,2]]);
        assert.equal(pending.arrival.node,2);
        e.followFarmSegment(s,pending,now+4000);
        assert.equal(calls.length,1,'waiting for the save cannot click restart twice');
        s.adv.node=0;
        e.followFarmSegment(s,pending,now+5000);
        assert.equal(e.driver.pendingMap,null);
        assert.equal(e.visit,visit,'the early loop retains visits and defeat limits');
        assert.equal(e.telemetry.sample,null,'partial loops stay out of full-route yield history');
    });
}

test('short generated layouts and unavailable restart controls allow the original full loop',()=>{
    const {e,s}=fixture('money');
    e.confirmMapArrival(s,{row:preferred},now);
    s.adv.nodes=nodes.slice(0,2);
    s.adv.node=2;
    assert.equal(e.restartFarmSegment(s,preferred,now),false);
    s.adv.nodes=nodes;
    e.driver.map=()=>false;
    assert.equal(e.restartFarmSegment(s,preferred,now),true);
    e.followFarmSegment(s,e.driver.pendingMap,now+8000);
    assert.equal(e.driver.pendingMap,null);
    assert.equal(e.restartFarmSegment(s,preferred,now+9000),false);
    assert.match(e.farmSegmentLabel(s,preferred),/继续|完整轮/);
});
