const assert=require('node:assert/strict');
module.exports=async evaluate=>{
    await evaluate(`(()=>{
        const root=document.querySelector('#pokecatch-auto-helper').shadowRoot,q=s=>root.querySelector(s);
        window.importQ=q;mock.state.dex[145]={caught:1};mock.state.eventTeams={'zone:145':['a'],'zone:144':['a']};mock.save();
        q('[data-workspace=settings]').click();q('#simulator-paste-open').click();
        q('#simulator-team-zone').value='145';
        q('#simulator-team-text').value='1. 水箭龟 · Lv.100 · 0阶\\n2. 喷火龙 · Lv.100 · 0阶';
        q('#simulator-paste-review').click();
    })()`);
    const wait=async expr=>{
        for(let i=0;i<120;i++){if(await evaluate(expr))return;await new Promise(r=>setTimeout(r,200));}
        assert.fail(await evaluate("importQ('#simulator-review').textContent"));
    };
    await wait("importQ('#simulator-review').textContent.includes('成员已匹配')");
    await evaluate("Array.from(importQ('#simulator-review').querySelectorAll('button')).find(b=>b.textContent==='应用到游戏队伍').click()");
    await wait("importQ('#simulator-review').textContent.includes('已应用 ·')");
    assert.deepEqual(await evaluate("mock.state.eventTeams"),{'zone:145':['b','a'],'zone:144':['a']});
    assert.deepEqual(await evaluate("mock.state.team"),['a','b']);
    assert.equal(await evaluate("!!mock.state.adv.zone||__pcTest.engine.running"),false);
    await evaluate(`(async()=>{
        const create=URL.createObjectURL,click=HTMLAnchorElement.prototype.click;
        let capture;
        try{
            URL.createObjectURL=blob=>{capture=blob;return create.call(URL,blob);};
            HTMLAnchorElement.prototype.click=()=>{};
            await importQ('#simulator-export').onclick();
        }finally{URL.createObjectURL=create;HTMLAnchorElement.prototype.click=click;}
        const box=JSON.parse(await capture.text()),fields=['level','rank','shiny','bannedMoves','taste','statMult','hpMult','damageMult'];
        const canonical=o=>Array.isArray(o)?'['+o.map(canonical)+']':o&&typeof o==='object'?'{'+Object.keys(o).sort().map(k=>JSON.stringify(k)+':'+canonical(o[k])).join(',')+'}':JSON.stringify(o);
        const team=await Promise.all(box.members.map(async m=>{
            const profile=Object.fromEntries(['id','reg',...fields].map(key=>[key,m[key]??null]));
            const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical(profile)));
            return {name:m.name,stableId:m.stableId,profile,fingerprint:Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join(''),
                sources:Object.fromEntries(fields.map(k=>[k,'raw']))};
        }));
        const hash='0'.repeat(64);
        const plan={format:'pokecatch-team-plan',schema:2,target:'145/145/1',team,sourceBoxHash:hash,identityScope:box.identityScope,
            conditions:{weather:'neutral',phase:'night',factors:{},maxRounds:50,strategy:'native-priority',seed:1,rng:'fixed'},
            engine:'test',rules:hash,policy:'test',sample:{wins:1,trials:1,interval:[0,1]},confirmedAt:new Date().toISOString(),
            training:{actions:[],resourceKnowledge:'unknown'}};
        const input=importQ('#simulator-plan-file'),dt=new DataTransfer();dt.items.add(new File([JSON.stringify(plan)],'plan.json'));
        input.files=dt.files;input.dispatchEvent(new Event('change'));
    })()`);
    await wait("importQ('#simulator-review').textContent.includes('成员已匹配')");
    await evaluate("Array.from(importQ('#simulator-review').querySelectorAll('button')).find(b=>b.textContent==='应用到游戏队伍').click()");
    await wait("importQ('#simulator-review').textContent.includes('已应用 ·')");
    assert.deepEqual(await evaluate("mock.state.eventTeams"),{'zone:145':['a','b'],'zone:144':['a']});
    assert.equal(await evaluate("!!mock.state.adv.zone||__pcTest.engine.running"),false);
    await evaluate(`(()=>{
        mock.state.mons.push({...mock.state.mons[0],uid:'duplicate'});mock.save();
        importQ('#simulator-team-text').value='1. 喷火龙 #1 · Lv.100 · 0阶';
        importQ('#simulator-paste-review').click();
    })()`);
    await wait("!!importQ('#simulator-review select')");
    assert.equal(await evaluate("Array.from(importQ('#simulator-review').querySelectorAll('button')).find(b=>b.textContent==='应用到游戏队伍').disabled"),true);
    assert.equal(await evaluate("importQ('#simulator-review select').options.length"),3);
    const cancel="Array.from(importQ('#simulator-review').querySelectorAll('button')).find(b=>b.textContent==='取消导入')";
    assert.equal(await evaluate(cancel+".getClientRects().length>0"),true);
    await evaluate(cancel+'.click()');
    assert.equal(await evaluate("importQ('#simulator-review').childElementCount"),0);
    const resetState="(()=>[importQ('#simulator-paste').hidden,importQ('#simulator-team-text').value,importQ('#simulator-team-zone').value,importQ('#simulator-review').childElementCount])()";
    assert.deepEqual(await evaluate(resetState),[true,'','',0]);
    const openMissing="importQ('#simulator-paste-open').click();importQ('#simulator-team-zone').value='145';importQ('#simulator-team-text').value='1. 超甲狂犀 ✦ 异色 · Lv.100 · 0阶';";
    await evaluate(openMissing+"Array.from(importQ('#simulator-paste').querySelectorAll('button')).find(b=>b.textContent==='取消').click()");
    assert.deepEqual(await evaluate(resetState),[true,'','',0]);
    await evaluate(openMissing+"importQ('#simulator-paste-review').click()");
    await wait("importQ('#simulator-review').textContent.includes('存档中没有此成员')");
    await evaluate(cancel+'.click()');
    assert.deepEqual(await evaluate(resetState),[true,'','',0]);
    await evaluate(openMissing+"importQ('#simulator-paste-review').click();"+cancel+'.click()');
    await new Promise(r=>setTimeout(r,500));
    assert.deepEqual(await evaluate(resetState),[true,'','',0]);
    assert.deepEqual(await evaluate("mock.state.eventTeams"),{'zone:145':['a','b'],'zone:144':['a']});
};
