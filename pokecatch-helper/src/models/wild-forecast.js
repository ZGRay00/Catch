    // Game.tierOf(id).key === rare in app.a736e7726c (includes alternate forms).
    const RARE_WILD_SPECIES=new Set([1,2,3,4,5,6,7,8,9,12,15,18,31,34,36,38,45,55,59,62,65,68,71,73,76,78,83,85,89,91,94,95,103,106,107,108,113,114,115,121,122,123,124,125,126,127,128,130,131,132,133,134,135,136,137,138,139,140,141,142,143,147,148,149,152,153,154,155,156,157,158,159,160,169,176,181,182,186,189,190,196,197,198,200,202,208,211,212,213,214,217,225,226,227,229,230,232,233,234,235,237,238,239,240,241,242,246,247,248,252,253,254,255,256,257,258,259,260,267,269,272,275,277,279,282,289,292,295,302,303,306,310,321,330,334,337,338,344,345,346,347,348,349,350,351,354,358,359,365,369,371,372,373,374,375,376,387,388,389,390,391,392,393,394,395,398,402,405,407,408,409,410,411,413,414,416,424,429,430,437,441,442,443,444,445,448,450,452,458,461,462,463,464,465,466,467,468,469,470,471,472,473,474,475,476,477,479,495,496,497,498,499,500,501,502,503,508,511,512,513,514,515,516,521,526,528,529,530,531,534,537,538,539,542,545,550,553,561,564,565,566,567,570,571,576,579,580,581,584,587,594,601,604,609,610,611,612,614,615,620,621,625,626,628,630,633,634,635,636,637,35101,35102,35103,41301,41302,47901,47902,47903,47904,47905]);
    const WILD_FORECAST_LIMIT=30000;
    function taskBerryChoices(s,now,mode,targets=[],timedShiny=false){
        const ordinary=s.adv&&!s.adv.zone&&!s.adv.event&&!s.adv.tower&&!s.adv.league;
        let keys;
        if(mode==='dex'||mode==='shiny'){
            if(!ordinary)return [];
            keys=mode==='dex'?['enigma-berry','golden-razz-berry']:timedShiny?[]:['starf-berry'];
            if(targets.some(id=>RARE_WILD_SPECIES.has(id))){
                const pool=currentWildPool(s,s.adv.chapter,now);
                if(targets.some(id=>RARE_WILD_SPECIES.has(id)&&pool.get(id)>0))keys.push('nanab-berry');
            }
        }else keys=({money:['lansat-berry'],train:['pinap-berry'],roam:['rowap-berry'],roamCapture:['golden-razz-berry','razz-berry']})[mode]||[];
        return keys.filter(key=>{
            const active=activeYieldBuff(s,DATA.automation.buffs[key].family,now);
            return !active||key==='golden-razz-berry'&&mode==='dex'&&active!==DATA.automation.buffs[key];
        });
    }
    function nextRouteBerry(s,forecast,now){
        const eta=forecast.times?.berryOnly;
        if(!forecast.verified||forecast.legacyCounter||!Number.isFinite(eta)||eta<0||eta>120)return null;
        if(!activeYieldBuff(s,'shiny',now))return s.items?.['starf-berry']>0?'starf-berry':null;
        return activeYieldBuff(s,'capture',now)!==DATA.automation.buffs['golden-razz-berry']&&s.items?.['golden-razz-berry']>0?'golden-razz-berry':null;
    }
    const WILD_COUNTER_BUNDLES=new Set(['f467030697','6e904dfeb4','a736e7726c']);

    function rollsWildShiny(s,node){
        if(node.type!=='wild')return false;
        const group=node.roamer&&!node.event&&ROAMING_DATA.groups.find(g=>g.ids.includes(node.roamer));
        return !group||!s.adv.badges?.includes(group.badge)||!!s.roam?.caught?.includes(node.roamer);
    }

    // Estimate one repeated lap of the generated route. Entering a battle and
    // each one-hit knockout cost one action each. Other stops and the lap
    // transition also take a step. Live animation and capture time can vary.
    function wildRouteTiming(s,chapter){
        const {nodes,speed,node:cursor=0,battle}=s.adv;
        if(!Array.isArray(nodes)||![1,4].includes(speed))return null;
        const positions=[];
        let actions=0,elapsed=null;
        for(const [index,node] of nodes.entries()){
            if(!node?.type)return null;
            const start=actions++;
            let enemies=0;
            if(node.type==='wild'){
                if(rollsWildShiny(s,node))positions.push(actions);
                enemies=1;
            }else if(node.type==='static')enemies=1;
            else if(node.type==='trainer'||node.type==='gym'){
                const typical=node.type==='gym'?chapter.gymFoes?.length:node.gymTrainer?1:
                    1+Math.min(2,Math.floor((chapter.id-(DATA.regions.find(r=>r.key===chapter.reg)?.start||0))/2)+1)/2;
                enemies=node.team?.length||node.size||typical||1;
            }
            if(index===cursor){
                if(battle&&battle.enemies?.length)enemies=battle.enemies.length;
                // A live battle has already consumed its encounter roll.
                elapsed=battle?start+1+(battle.enemies||[]).filter(e=>e?.hp===0).length:start;
            }
            actions+=enemies;
        }
        if(cursor===nodes.length)elapsed=actions;
        const step=2.8/(speed===4?2.5:1);
        return {positions,elapsed,lap:actions+1,step};
    }
    function wildTargetSeconds(route,n){
        if(!route||n===null||!route.positions.length)return null;
        const {positions,elapsed,lap,step}=route;
        if(elapsed===null)return n*lap*step/positions.length;
        // Locate the Nth future spawn, including the partial current lap.
        const index=positions.filter(at=>at<=elapsed).length+n-1;
        return (Math.floor(index/positions.length)*lap+positions[index%positions.length]-elapsed)*step;
    }

    function wildShinyForecast(s,bundle,now=Date.now(),cache={}){
        const adv=s?.adv,chapter=CHAPTERS.get(adv?.chapter);
        if(!adv)return {error:'等待读取游戏存档'};
        if(!chapter||adv.event||adv.zone||adv.tower||adv.league||chapter.league)return {error:'回到普通冒险路线后可查看路闪预测'};
        if(bundle==='e2eb68ec8c')return {error:'此旧版游戏在遇敌时随机判定，无法按序号预测'};
        const verified=WILD_COUNTER_BUNDLES.has(bundle);
        const seed=nurserySeed(s);
        if(seed===null||!s.dex)return {error:'等待训练家信息和地区图鉴'};
        // nextWild() reads the old counter before incrementing. The native
        // initializer uses battles only until the first wild counter is saved.
        const counter=s.wildN??Math.max(0,Math.floor(Number(s.stats?.battles??0)));
        if(!Number.isSafeInteger(counter)||counter<0||counter>Number.MAX_SAFE_INTEGER-WILD_FORECAST_LIMIT)return {error:'野生遭遇序号异常'};
        const odds=shinyOdds(s,{region:chapter.reg},now);
        const berryRate=Math.min(1,odds.baseRate*DATA.automation.buffs['starf-berry'].mult);
        const key=JSON.stringify([seed,chapter.reg,odds.baseRate,bundle]);
        // Keep absolute indices. At normal polling frequency most renders only
        // subtract the new counter. A rewind or passed hit needs a fresh scan.
        if(cache.key!==key||counter<cache.start||counter!==cache.start&&
            [cache.natural,cache.berryOnly].some(hit=>hit===null||hit<counter)){
            Object.assign(cache,{key,start:counter,natural:null,berryOnly:null});
            const prefix=seed+'|wild|';
            for(let i=counter;i<counter+WILD_FORECAST_LIMIT;i++){
                const roll=nurseryHash(prefix+i+'|0');
                if(roll<odds.baseRate)cache.natural??=i;
                else if(roll<berryRate)cache.berryOnly??=i;
                if(cache.natural!==null&&cache.berryOnly!==null)break;
            }
        }
        const distance=hit=>hit===null?null:hit-counter+1;
        const natural=distance(cache.natural),berryOnly=distance(cache.berryOnly);
        const berry=natural===null?berryOnly:berryOnly===null?natural:Math.min(natural,berryOnly);
        const remainingMs=activeYieldBuff(s,'shiny',now)&&s.buffs.shiny.key==='starf-berry'?s.buffs.shiny.until-now:0;
        const route=wildRouteTiming(s,chapter),wildPerLap=route?.positions.length??null;
        const times={natural:wildTargetSeconds(route,natural),berry:wildTargetSeconds(route,berry),berryOnly:wildTargetSeconds(route,berryOnly)};
        return {region:chapter.reg,complete:odds.complete,natural,berry,berryOnly,remainingMs,verified,legacyCounter:s.wildN==null,
            seconds:wildPerLap?route.lap*route.step/wildPerLap:null,wildPerLap,times,wildFightSeconds:route?2*route.step:null};
    }
