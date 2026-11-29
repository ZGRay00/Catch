const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {readFileSync}=require('node:fs');
const nativeRuntime=require('../tools/pokecatch-native-vm.cjs');
const {geodePreview,undergroundNextThemes}=require('../dist/pokecatch-helper.user.js');

const file=process.env.POKECATCH_GEODE_NATIVE_BUNDLE;
const bundle='e2eb68ec8c';

test('verified application matches interleaved geode upgrades and gem types across progress and roster states',{skip:!file},()=>{
    assert.equal(createHash('sha256').update(readFileSync(file)).digest('hex'),'e2eb68ec8c042db2bb628a380221d11623b83e29e8ea0f1c2bf0b087f73ec01d');
    const runtime=nativeRuntime(file);
    const groups=JSON.parse(runtime.run(`JSON.stringify((()=>{
        const {Game:G,Adventure:A,Underground:U}=__pcResearch;
        G.load();A.ensure();
        const base=structuredClone(G.S),groups=[];
        for(let unlocked=0;unlocked<=85;unlocked++)for(let mode=0;mode<3;mode++){
            G.S=structuredClone(base);
            const s=G.S;
            s.trainer={id:'geode-fixture-'+mode,since:98765432100+unlocked};
            s.adv.unlocked=unlocked;
            s.under={slots:[],opened:[13,21,71,28],geodes:[12,12,12,12],gems:{}};
            if(mode>0){
                s.mons=[{id:49303,uid:'box-mon',reg:'kanto'}];
                s.pension={mons:[{mon:{id:49305,uid:'parent',reg:'kanto'}}]};
            }
            if(mode===2){
                s.under.slots.push({bay:0,mons:[{id:49304,uid:'expedition-mon',reg:'kanto'}]});
                s.link={from:'kanto',to:'johto',side:'from',stash:{mons:[{id:49306,uid:'stored-mon',reg:'johto'}]}};
            }
            const save=structuredClone(s),actual=[[],[],[],[]];
            for(let n=0;n<12;n++)for(const tier of [3,0,2,1])actual[tier].push(U.openGeode(tier,true));
            groups.push({save,actual});
        }
        return groups;
    })())`));
    let checked=0,skippedStage=0;
    for(const {save,actual} of groups)for(const [tier,events] of actual.entries()){
        const model=geodePreview(save,tier,12,bundle);
        assert.equal(model.bundle,bundle);
        assert.equal(model.verified,true);
        assert.equal(model.stock,12);
        for(const [i,result] of events.entries()){
            assert.equal(model.rows[i].upgraded,result.to);
            assert.equal(model.rows[i].key,result.key);
            assert.equal(model.rows[i].type,result.type);
            if(result.to-tier>1)skippedStage++;
            checked++;
        }
    }
    assert.equal(checked,12384);
    assert.ok(skippedStage>0);

    const draw=JSON.parse(runtime.run(`JSON.stringify((()=>{
        const {Game:G,Underground:U}=__pcResearch;
        const start={extra:2,slots:[{bay:0,theme:'flooded'}],next:{0:'volcanic',1:'flooded'}};
        const sample=(bay,roll)=>{
            G.S.under=structuredClone(start);
            let calls=0;
            Math.random=()=>{calls++;return roll;};
            return {bay,key:U.theme(bay).key,calls};
        };
        return {start,rows:[sample(0,0),sample(1,0),sample(1,.99),sample(2,0),sample(2,.99)]};
    })())`));
    const themes=undergroundNextThemes({under:draw.start});
    assert.equal(themes[0].theme,draw.rows[0].key);
    assert.equal(draw.rows[0].calls,0);
    for(const [a,b,state] of [[1,2,'reroll'],[3,4,'pending']]){
        assert.equal(themes[draw.rows[a].bay].state,state);
        assert.notEqual(draw.rows[a].key,draw.rows[b].key);
        assert.ok(draw.rows[a].calls>0&&draw.rows[b].calls>0);
    }
});
