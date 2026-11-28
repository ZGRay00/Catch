    function copiedSimulatorTeam(text,box){
        const lines=text.trim().split(/\r?\n/);
        if(!text.trim()||lines.length>6||text.length>4096)throw Error('请粘贴模拟器「复制阵容」生成的 1 至 6 行文字');
        return lines.map((line,i)=>{
            const match=/^\s*(\d+)\. (.+?) · Lv\.(\d+) · (\d+)阶\s*$/.exec(line);
            if(!match||Number(match[1])!==i+1)throw Error('第 '+(i+1)+' 行格式或位置有误，请重新复制整支阵容');
            // Box numbering can change between exports. Resolve copies by profile, then ask for any ties.
            const label=match[2].replace(/ #\d+$/,''),shiny=label.endsWith(' ✦ 异色');
            const [name,form]=label.replace(/ ✦ 异色$/,'').split(' · ');
            const level=Number(match[3]),rank=Number(match[4]);
            const choices=box.members.filter(m=>m.name===name&&m.shiny===shiny&&m.level===level&&m.rank===rank&&
                (!form||form==='形态 '+m.id||MONS.get(m.id)?.name===form));
            return {m:{name,profile:{shiny,level,rank}},mon:choices.length===1?choices[0]:null,choices,differences:[]};
        });
    }

    async function applySimulatorTeam(e,account,zone,members,signal,progress){
        if(e.importingTeam||e.running||e.suspended)throw Error('请先停止当前助手任务');
        const driver=new DOMDriver(e),uids=members.map(m=>m.uid),teamKey='zone:'+zone.id;
        if(!uids.length||uids.length>6||new Set(uids).size!==uids.length)throw Error('阵容人数或个体重复');
        const task={type:'simulatorTeam',teamKey,uids},started=Date.now();
        let picker=null,opening=0,leased=false;
        driver.importTeam=true;e.importingTeam=true;
        try{
            for(;;){
                if(signal.aborted)throw Error('已取消，请在游戏中核对当前队伍');
                const s=e.read(),now=Date.now(),a=s?.adv;
                if(!a||e.account!==account||accountId(s)!==account)throw Error('当前存档已切换，请重新导入');
                if(pageHidden()||!e.ownsGameTab()||e.running||!e.acquire(now))throw Error('游戏标签页已失去控制，请返回后重试');
                leased=true;
                if(a.zone||a.league||a.tower||a.event||a.pending||visible($('#modal-root.open')))throw Error('请先结束特殊挑战或处理游戏弹窗，再应用阵容');
                if(now-started>120000)throw Error('游戏界面未响应，请核对当前队伍后重试');
                const roster=pokemonByUid(s),away=new Set((s.under?.slots||[]).flatMap(slot=>(slot?.mons||[]).map(m=>m.uid)));
                const checked=[];
                for(const m of members){
                    const mon=roster.get(m.uid);
                    if(!mon||mon.id!==m.id||!!mon.shiny!==m.shiny||away.has(m.uid)||!teamEligible(s,mon,zone.reg))
                        throw Error('第 '+(checked.length+1)+' 位成员已变化、被占用或不在可用地区');
                    if(!legendEliteCompatible(mon,checked))throw Error('阵容不符合精英战的物种或传说名额限制');
                    checked.push(mon);
                }
                const party=s.eventTeams?.[teamKey]||[],same=uids.length===party.length&&uids.every((uid,i)=>uid===party[i]);
                const live=$('#evt-pick');
                if(task.closed||!opening&&!picker&&same){
                    if(!same)throw Error('存档中的专属队伍发生变化，请重试');
                    return;
                }
                if(picker){
                    if(live!==picker||!visible(live))throw Error('配队窗口已关闭，请重新应用');
                    progress('正在配置'+zone.monName+'专属队伍 · '+uids.filter((uid,i)=>uid===party[i]).length+'/'+uids.length+' 个位置一致');
                    driver.factoryTeam(s,task);
                }else if(opening){
                    if(visible(live))picker=live;
                    else if(now-opening>5000)throw Error('游戏没有打开目标配队窗口');
                }else{
                    if(visible(live))throw Error('请关闭已打开的游戏选队窗口后重试');
                    progress('正在打开'+zone.monName+'的精英配队');
                    if(driver.nav('map')){
                        const reg=$('#map-root .rg.open[data-rg="'+zone.reg+'"]');
                        if(!enabled(reg))throw Error('目标地区尚未开放');
                        const row=$('#map-root .mp-row[data-ch="Z'+zone.id+'"]');
                        if(!reg.classList.contains('active'))driver.click(reg,'打开目标地区');
                        else if(!enabled(row))throw Error('地图中没有可用的目标首领入口');
                        else if(!row.classList.contains('sel'))driver.click(row,'选择目标精英首领');
                        else{
                            const tab=$('#map-root [data-lz-view="zone"]:not(.on)');
                            const edit=$('#map-root [data-lz-team="'+zone.id+'"][data-lz-tier]');
                            if(enabled(tab))driver.click(tab,'打开精英面板');
                            else if(enabled(edit)){if(driver.click(edit,'打开精英专属配队'))opening=now;}
                            else throw Error('目标首领尚无可用的精英配队入口');
                        }
                    }
                }
                await new Promise(resolve=>setTimeout(resolve,300));
            }
        }finally{driver.importTeam=false;e.importingTeam=false;if(leased&&e.account===account)e.release();}
    }
