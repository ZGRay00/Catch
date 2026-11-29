'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const H=require('../dist/pokecatch-helper.user.js');

const now=Date.UTC(2026,10,29,10);
const caveId=83;
const leagueId=77;
const candyId='exp-candy-big';

function unovaTraining(){
    const mons=[150,382,383,384,493,25].map((id,i)=>({uid:'m'+i,id,level:i===5?30:100,rank:i===5?0:5,reg:'unova'}));
    const team=mons.map(mon=>mon.uid);
    const badges=H.DATA.chapters.filter(chapter=>chapter.league&&chapter.id<=82).flatMap(chapter=>chapter.badges);
    const s={trainer:{id:'test'},money:0,mons,team,road:team,travel:{to:['johto','hoenn','sinnoh','unova']},
        adv:{chapter:caveId,unlocked:caveId,badges,node:0,runs:0,gifts:{},speed:4},stats:{itemIn:{},itemOut:{}}};
    const cfg={...H.DEFAULTS,mode:'train',region:'current',trainUid:'m5',trainLevel:100,speed:4};
    return {s,cfg};
}

function compare(s,cfg,metrics={}){
    const rows=H.xpRanking(s,cfg,metrics,{},now);
    const [cave,league]=[caveId,leagueId].map(id=>rows.find(row=>row.id===id));
    assert.ok(cave?.trainingSafe&&league?.trainingSafe);
    return {cave,league,first:rows[0].id};
}

test('one Unova trainee can favor Giant Chasm with candy while three share the same drops',()=>{
    const {s,cfg}=unovaTraining();
    assert.equal(H.normalizeSettings(cfg).trainCandyYield,false);
    const pure=compare(s,cfg);
    assert.equal(pure.first,leagueId);
    assert.equal(pure.league.candyRate,0);
    const candy={...cfg,trainCandyYield:true};
    const single=compare(s,candy);
    assert.equal(single.first,caveId);
    assert.ok(single.cave.battleRate<single.league.battleRate);
    assert.equal(single.cave.rate,single.cave.battleRate+single.cave.candyRate);

    for(const mon of s.mons.slice(3,5))mon.level=80;
    const shared=compare(s,{...candy,trainUid:'selected',trainUids:['m3','m4','m5']});
    const sameParty=compare(s,candy);
    assert.ok(Math.abs(shared.cave.candyRate-sameParty.cave.candyRate)<0.001);
    assert.ok(shared.cave.battleRate>sameParty.cave.battleRate);
    assert.equal(shared.first,leagueId);
    const wholeParty=compare(s,{...candy,trainUid:'team'});
    assert.equal(wholeParty.cave.combinedRate,shared.cave.combinedRate);
});

test('candy cannot boost a route past remaining XP or inflate an ETA through legacy samples',()=>{
    const {s,cfg}=unovaTraining();
    cfg.trainCandyYield=true;
    const {cave}=compare(s,cfg);
    const baseKey=H.metricsKey(s,cave,cfg,now);
    const xpKey=baseKey+H.trainingXpSuffix(H.trainingXpTargets(s,cfg));
    const metrics={
        [baseKey]:{seconds:600,runs:2},
        [xpKey]:{xp:100_000_000,xpSeconds:600,xpRuns:2}
    };
    const legacy=compare(s,cfg,metrics).cave;
    assert.equal(legacy.battleSamples,0);
    assert.equal(legacy.candyMeasuredTime,true);
    assert.ok(legacy.rate<1_000_000);
    assert.ok(legacy.candyRate<cave.candyRate);
    assert.equal(H.trainingCompletionTime(s,[{mon:s.mons[5],level:100}],legacy).measured,false);

    Object.assign(metrics[xpKey],{battleXp:900_000,battleXpSeconds:600,battleXpRuns:2});
    const checked=compare(s,cfg,metrics).cave;
    assert.ok(Math.abs(checked.battleRate-900_000/600*60)<0.001);
    assert.equal(checked.candyRate,legacy.candyRate);
    assert.equal(H.trainingCompletionTime(s,[{mon:s.mons[5],level:100}],checked).measured,true);
    s.mons[5].level=99;
    s.mons[5].xp=H.DATA.xpThresholds.unova[0][99]-1;
    const near=compare(s,cfg,metrics).cave;
    assert.ok(near.rate<1);
    assert.equal(near.candyRate,0);
});

test('candy acquisition preserves full-loop timing while manual candy use excludes combat XP',()=>{
    const {s,cfg}=unovaTraining();
    const {cave}=compare(s,cfg);
    const telemetry=new H.Telemetry();
    const key=H.metricsKey(s,cave,cfg,now);
    const xpKey=key+H.trainingXpSuffix(H.trainingXpTargets(s,cfg));
    const finish=(step,xp)=>{
        s.adv.node=1;
        telemetry.observe(s,cave,cfg,now+step*30000-1000);
        s.mons[5].xp=(s.mons[5].xp||0)+xp;
        s.adv.node=0;s.adv.runs++;
        return telemetry.observe(s,cave,cfg,now+step*30000);
    };
    telemetry.begin(s,cave,cfg,now);
    assert.equal(finish(1,0).valid,false);
    s.stats.itemIn[candyId]=2;
    assert.equal(finish(2,1000).xp,1000);
    assert.equal(telemetry.metrics[xpKey].battleXp,1000);

    s.stats.itemOut[candyId]=1;
    s.stats.itemIn[candyId]=3;
    const used=finish(3,10000);
    assert.equal(used.valid,true);
    assert.equal(used.xp,null);
    assert.equal(telemetry.metrics[key].seconds,60);
    assert.equal(telemetry.metrics[key].itemCounts[candyId],3);
    assert.equal(telemetry.metrics[xpKey].battleXp,1000);
    assert.equal(telemetry.metrics[xpKey].xpRuns,1);
});
