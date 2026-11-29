    const WILD_HANDOFF_TRAVEL_SECONDS=12;
    const WILD_HANDOFF_STAGE_ROLLS=4;

    function wildHandoffBuild(){
        const hashes=gameBundleHashes();
        return hashes.size===1&&hashes.has(WILD_HANDOFF_DATA.build)?WILD_HANDOFF_DATA.build:null;
    }

    function wildHandoffGroups(row){
        return !row.league&&row.members?.length===1&&row.members[0]===row.id&&WILD_HANDOFF_DATA.chapters[row.id]||null;
    }

    function wildHandoffEnvironment(s,row,now){
        const weather=chapterWeather(s,row.id,now);
        return JSON.stringify([weather.key,weather.source,phaseAt(s,now,row.id),weatherSeason(now)]);
    }

    function wildHandoffRoamer(s,row,now){
        return Object.entries(s.roam?.at||{}).some(([id,pos])=>pos?.ch===row.id&&pos.until>now&&!s.roam?.caught?.includes(+id));
    }

    function wildHandoffCells(s,row){
        const groups=wildHandoffGroups(row),a=s.adv;
        if(!groups||a.chapter!==row.id||!Array.isArray(a.nodes)||!Number.isInteger(a.node))return null;
        const expected=groups.flatMap(group=>Array(group.count).fill(group));
        const wild=a.nodes.flatMap((node,index)=>node?.type==='wild'?[{node,index}]:[]);
        if(wild.length!==expected.length)return null;
        for(const [i,{node}] of wild.entries()){
            if(node.roamer||node.phenom||node.event||node.way||node.veil?.length||node.veilIds?.length||
                JSON.stringify([node.name,node.bg,node.areas||[],node.lv])!==JSON.stringify(expected[i].site))return null;
        }
        return wild.map((entry,i)=>({...entry,species:expected[i].species}));
    }

    function wildHandoffCell(s,row,hit,targets){
        if(!Number.isSafeInteger(s.wildN)||s.wildN>hit)return null;
        const a=s.adv,cells=wildHandoffCells(s,row);
        const next=cells?.filter(cell=>cell.index>=a.node+(a.battle?1:0))[hit-s.wildN];
        return next?.species.some(id=>targets.includes(id))?next:null;
    }

    function wildHandoffWindow(cells,targets){
        let first=0;
        for(const [i,cell] of cells.entries()){
            if(!cell.species.some(id=>targets.includes(id))){
                if(first&&i-first>=1)return {first,last:i};
                first=0;
            }else if(!first)first=i+1;
        }
        return first&&cells.length-first>=1?{first,last:cells.length}:null;
    }

    function planWildHandoff(s,settings,target,targets,now,bundle,cache,secondsPerRoll,berries,cooldowns={}){
        if(!settings.shinyFastRoute||settings.mode!=='shiny'||bundle!==WILD_HANDOFF_DATA.build||!targets.length||
            !Number.isSafeInteger(s.wildN)||activeYieldBuff(s,'shiny',now)||wildHandoffRoamer(s,target,now))return null;
        const cells=wildHandoffCells(s,target),window=cells&&wildHandoffWindow(cells,targets);
        if(!window)return null;
        const forecast=wildShinyForecast(s,bundle,now,cache),distance=forecast.natural;
        if(!distance||distance<=window.last+WILD_HANDOFF_STAGE_ROLLS||
            berries&&s.items?.['starf-berry']>0&&forecast.berryOnly!==null&&forecast.berryOnly<distance)return null;
        const timing=wildRouteTiming(s,target),toHit=wildTargetSeconds(timing,distance);
        const targetActions=WILD_HANDOFF_DATA.timings[target.id];
        if(!targetActions||!timing||!Number.isFinite(toHit)||!timing.positions.length)return null;

        // Scale route actions to the observed target pace when a sample is available.
        // Without a sample, use the native visible-step floor and require a net gain.
        const routeScale=targetActions*timing.positions.length/timing.lap;
        const floor=.325/(s.adv.speed===4?2.5:1);
        const pace=Number.isFinite(secondsPerRoll)?clamp(secondsPerRoll/targetActions,floor,timing.step,floor):floor;
        const rollsAtFastMap=distance-window.last;
        const directSeconds=toHit/timing.step*routeScale*pace;
        const targetSeconds=timing.positions[window.last-1]*routeScale*pace;
        const faster=candidates(s,settings,true).flatMap(row=>{
            const measured=WILD_HANDOFF_DATA.timings[row.id],groups=wildHandoffGroups(row);
            if(!measured||!groups||row.id===target.id||row.reg!==target.reg||cooldowns[row.key]>now||wildHandoffRoamer(s,row,now))return [];
            const rolls=groups.reduce((n,group)=>n+group.count,0);
            // A fully unlocked synthetic roster may clear fights sooner than this save.
            const actions=Math.max(measured,row.units/rolls);
            const staging=WILD_HANDOFF_STAGE_ROLLS*actions*Math.max(0,timing.step-pace);
            const seconds=rollsAtFastMap*actions*pace*1.02+targetSeconds+WILD_HANDOFF_TRAVEL_SECONDS+staging;
            return seconds<directSeconds?[{row,seconds}]:[];
        }).sort((a,b)=>a.seconds-b.seconds)[0];
        if(!faster)return null;
        return {target,fast:faster.row,targets,hit:s.wildN+distance-1,window,
            environment:wildHandoffEnvironment(s,target,now),saving:directSeconds-faster.seconds,targetPace:targetActions*pace};
    }
