'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const nativeRuntime = require('./pokecatch-native-vm.cjs');

const bundle = process.argv[2];
assert.ok(bundle, 'Pass the public game application bundle');
const build = createHash('sha256').update(fs.readFileSync(bundle)).digest('hex').slice(0,10);
const runtime = nativeRuntime(bundle);
const data = runtime.run(`(()=>{
    const N=__pcResearch, {Game:G,Adventure:A,STORY:S,DAYTIME:D,WEATHER:W,CONFIG:C}=N;
    G.load(); A.ensure(); G.stopSaving(); G.S.adv.unlocked=S.CHAPTERS.length-1;
    const weather=['clear',...Object.keys(C.WEATHER.TYPES)];
    const phases=['morning','day','night'], seasons=['spring','summer','autumn','winter'];
    const chapters={}, timings={};
    for(const [id,chapter] of S.CHAPTERS.entries()){
        const routes=chapter.steps.filter(step=>step.kind==='route');
        // Roamers are checked separately against the live save. Routes with changing
        // wild-node counts or Unova phenomena cannot promise an entry ordinal.
        if(chapter.league||S.regionOf(id).key==='unova'||routes.some(step=>step.tide||step.day||step.night||step.phenom))continue;
        G.S.adv.chapter=id;
        const groups=[];
        for(const [i,step] of routes.entries()){
            if(!step.wild)continue;
            const node={...step,ch:id,lv:step.lv||S.routeBand(id,i,routes.length)};
            const habitat=A.habitatKey(node);
            let stable;
            if(!step.veil&&!C.DAILY_SPOTS.some(spot=>spot.zones.some(zone=>habitat===zone||habitat?.startsWith(zone+'|')))){
                for(const season of seasons)for(const phase of phases)for(const sky of weather){
                    D.forceSeason(season); D.force(phase); W.force(sky);
                    const ids=new Set(A.zonePool(node,id,false,null,true,false).filter(mon=>mon.on!==false&&mon.pct>0).map(mon=>mon.id));
                    stable=stable===undefined?ids:new Set([...stable].filter(mon=>ids.has(mon)));
                }
            }
            groups.push({site:[node.name,node.bg,node.areas||[],node.lv],count:step.wild,species:[...(stable||[])].sort((a,b)=>a-b)});
        }
        if(groups.length)chapters[id]=groups;
    }
    // Use many native steps, including deployment and post-KO actions that the
    // encounter schedule alone does not count. This is a relative route estimate.
    const state=G.S, time=Date.UTC(2026,10,29,2), sample=64;
    Date.now=()=>time;
    D.force('day'); D.forceSeason('autumn'); W.force('clear'); G.setClock(time);
    state.trainer={...state.trainer,id:'wild-test',since:123};
    state.travel={to:['johto','hoenn','sinnoh','unova']};
    state.adv.badges=['Maître','Maître Johto','Maître Hoenn','Maître Sinnoh','Maître Unys',
        ...S.CHAPTERS.flatMap(chapter=>chapter.steps.filter(step=>step.kind==='gym'&&step.badge).map(step=>step.badge))];
    for(const chapter of S.CHAPTERS)for(const step of chapter.steps){
        const gift=step.gift;
        if(gift?.key)state.adv.gifts[gift.key]=gift.key.startsWith('starter')?(gift.choices?.[0]??4):true;
    }
    state.adv.townAt=state.adv.townAny=time;
    state.mons=[G.makeMon(6,100,{shiny:false})];state.team=state.mons.map(mon=>mon.uid);
    for(const id of Object.keys(chapters).map(Number)){
        const copy=structuredClone(state);
        let seed=930+id;
        Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
        const actions=G.sandbox(copy,()=>{
            copy.adv.loops=[A.loopKey(id)];
            if(!A.setChapter(id))return null;
            let counter=10000+id*100;
            while(Array.from({length:sample},(_,i)=>G.fixedRoll('wild',counter+i)).some(roll=>roll<.001))counter+=sample;
            copy.wildN=counter;
            let ticks=0;
            while(copy.wildN<counter+sample&&ticks++<3000){
                A.step();
                const pending=copy.adv.pending;
                if(pending?.type==='gift')A.chooseGift((pending.gift.items||pending.gift.choices)[0]);
                if(copy.adv.pending||copy.adv.chapter!==id)return null;
            }
            return copy.wildN===counter+sample?+(ticks/sample).toFixed(3):null;
        });
        if(actions)timings[id]=actions;
    }
    return {build:${JSON.stringify(build)},chapters,timings};
})()`);
assert.ok(Object.keys(data.chapters).length > 10);
assert.ok(data.chapters[7][0].species.includes(129));
const out = process.argv[3] || path.join(__dirname,'../data/wild-handoff.json');
fs.writeFileSync(out,JSON.stringify(data,null,2)+'\n');
console.log(`Extracted stable wild slots for ${Object.keys(data.chapters).length} chapters (${build})`);
