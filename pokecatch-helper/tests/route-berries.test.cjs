const test=require('node:test'),assert=require('node:assert/strict');
const H=require('../../Pokecatch自动助手.user.js');
const starf='starf-berry',gold='golden-razz-berry',rare='nanab-berry',dex='enigma-berry';
const save=()=>({trainer:{id:'wild-test',since:123},items:{[starf]:2,[gold]:2},dex:{},mons:[],team:[],buffs:{},wildN:282,
    adv:{chapter:0,layout:H.DATA.layout,node:0,speed:4,nodes:[{type:'wild'}]}});

test('berry-only ETA window and active item identity',()=>{
    const s=save(),f={verified:true,times:{natural:1,berry:1,berryOnly:121}};
    assert.equal(H.nextRouteBerry(s,f,0),null);
    f.times.berryOnly=120;assert.equal(H.nextRouteBerry(s,f,0),starf);
    s.buffs.shiny={key:starf,until:1000};s.buffs.capture={key:'razz-berry',until:1000};
    assert.equal(H.nextRouteBerry(s,f,0),gold);
    s.buffs.capture.key=gold;assert.equal(H.nextRouteBerry(s,f,0),null);
    assert.equal(H.nextRouteBerry(s,{...f,verified:false},2000),null);
    assert.equal(H.nextRouteBerry(s,{...f,legacyCounter:true},2000),null);
});
test('task berries use the target species and current pool; a timed hunt saves its starf berry',()=>{
    const s=save();
    assert.deepEqual(H.taskBerryChoices(s,0,'dex',[12]),[dex,gold,rare]);
    assert.deepEqual(H.taskBerryChoices(s,0,'shiny',[12],true),[rare]);
    assert.deepEqual(H.taskBerryChoices(s,0,'shiny',[12],false),[starf,rare]);
    assert.deepEqual(H.taskBerryChoices(s,0,'dex',[19,248]),[dex,gold]);
    s.buffs.capture={key:gold,until:5};assert.deepEqual(H.taskBerryChoices(s,0,'dex',[19]),[dex]);
});
test('checked standby feeds each native bag item once across stale saves without starting a task',t=>{
    const s=save(),values=new Map(),storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
    const e=new H.Engine(storage),refresh=()=>storage.setItem('gachamon-save-v1',JSON.stringify(s));refresh();e.loadAccount(s);
    e.read=()=>{e.raw=storage.getItem('gachamon-save-v1');return s;};e.ownsGameTab=()=>true;
    const a=e.nurseryAssist;a.blocked=()=>false;e.driver.nav=()=>true;
    const clicked=[];e.driver.click=el=>{assert.equal(a.idleAccess,true);clicked.push(el.key);return true;};
    const old=global.document,style=global.getComputedStyle;
    t.after(()=>{global.document=old;global.getComputedStyle=style;});
    global.document={hidden:false,querySelectorAll:q=>q.includes('script')?[{getAttribute:()=>'/bundle/app.a736e7726c.js'}]:[],
      querySelector:q=>{const key=q.match(/bag-cell\[data-k="([^"]+)"/)?.[1];return key?{key,isConnected:true,getClientRects:()=>[{}],closest:()=>null,getAttribute:()=>null}:null;}};
    global.getComputedStyle=()=>({display:'block',visibility:'visible',opacity:'1'});
    a.idleStep(100);assert.deepEqual(clicked,[]);
    a.prefs.routeBerries=true;a.idleStep(100);a.idleStep(200);assert.deepEqual(clicked,[starf]);
    s.buffs.shiny={key:starf,until:5000};refresh();a.idleStep(400);a.idleStep(500);
    assert.deepEqual(clicked,[starf,gold]);assert.equal(e.running,false);assert.equal(a.idleAccess,false);
});
