    function startWildHandoff(engine,s,row,targets,now){
        if(!engine.settings.shinyFastRoute||!wildHandoffGroups(row)||!Number.isSafeInteger(s.wildN)||
            s.adv.chapter!==row.id||!engine.routeReached(s,row))return false;
        const bundle=wildHandoffBuild();
        if(!bundle)return false;
        const key=JSON.stringify([row.id,s.adv.speed,wildHandoffEnvironment(s,row,now),s.team]);
        let sample=engine.wildHandoffSample;
        if(!sample||sample.key!==key||s.wildN<sample.counter||now-sample.at>180000||now-sample.last>6000){
            sample=engine.wildHandoffSample={key,counter:s.wildN,at:now,last:now,checkAt:now,forecast:{}};
        }
        sample.last=now;
        if(s.adv.battle||s.adv.pending||now<sample.checkAt)return false;
        sample.checkAt=now+4000;
        const rolls=s.wildN-sample.counter;
        const pace=rolls>=12?(now-sample.at)/1000/rolls:undefined;
        const plan=planWildHandoff(s,engine.settings,row,targets,now,bundle,sample.forecast,pace,
            engine.nurseryAssist.prefs.routeBerries,engine.cooldowns);
        if(!plan||engine.wildHandoffAttempt?.row===row.id&&engine.wildHandoffAttempt.hit===plan.hit)return false;
        engine.wildHandoffAttempt={row:row.id,hit:plan.hit};
        engine.wildHandoff={...plan,bundle,stage:'outbound',stageAt:now,lastAdvance:now,counter:s.wildN};
        engine.telemetry.sample=null;
        engine.log(`快图攒次数 · ${plan.fast.name} → ${row.name} · 预计净省 ${Math.ceil(plan.saving)} 秒`);
        return stepWildHandoff(engine,s,now);
    }

    function finishWildHandoff(engine,s,plan,now,reason){
        engine.wildHandoff=null;
        engine.wildHandoffSample=null;
        engine.driver.navigation=null;
        if(engine.routeReached(s,plan.target))engine.confirmMapArrival(s,{row:plan.target},now);
        else engine.target=engine.visit=null;
        if(reason)engine.log('快图回切 · '+reason);
        return false;
    }

    function stepWildHandoff(engine,s,now){
        const plan=engine.wildHandoff,a=s.adv,d=engine.driver;
        const {target,fast,hit,window}=plan;
        if(!engine.settings.shinyFastRoute||engine.settings.mode!=='shiny'||wildHandoffBuild()!==plan.bundle||
            a.event||a.zone||a.tower||a.league||a.chapter!==target.id&&a.chapter!==fast.id||
            !huntRouteMatches(s,engine.settings,target,now)||!plan.targets.some(id=>missingShinies(s,engine.settings).includes(id))){
            return finishWildHandoff(engine,s,plan,now,'任务或地图条件已变化，恢复原刷闪');
        }
        const atTarget=a.chapter===target.id,remaining=hit-s.wildN+1;
        const forecast=wildShinyForecast(s,plan.bundle,now,plan.forecast??={});
        const invalid=forecast.natural!==remaining||s.wildN<plan.counter||
            plan.environment!==wildHandoffEnvironment(s,target,now)||activeYieldBuff(s,'shiny',now)||
            wildHandoffRoamer(s,target,now)||wildHandoffRoamer(s,fast,now);
        if(invalid||!atTarget&&remaining<window.first||now-plan.lastAdvance>60000)plan.fallback=true;
        if(s.wildN>plan.counter){plan.counter=s.wildN;plan.lastAdvance=now;}

        if(plan.stage==='outbound'&&!atTarget){
            plan.stage='count';plan.stageAt=now;plan.clickedAt=null;
            plan.fastStart=s.wildN;
            if(!wildHandoffCells(s,fast))plan.fallback=true;
        }
        if(plan.stage==='outbound'&&(plan.fallback||remaining<=window.last+18)){
            return finishWildHandoff(engine,s,plan,now,'出发前余量或条件变化，留在目标图');
        }
        if(plan.stage==='count'){
            const rolls=s.wildN-plan.fastStart;
            if(rolls>=12&&(now-plan.stageAt)/1000/rolls>=plan.targetPace)plan.fallback=true;
            if(!plan.fallback&&remaining>window.last+WILD_HANDOFF_STAGE_ROLLS){
                engine.status=`快图攒次数 · ${fast.name} · 距闪点还有 ${remaining} 次遭遇`;
                d.nav('adventure');return true;
            }
            plan.stage='return';plan.stageAt=now;
        }
        if(atTarget&&(plan.stage==='return'||plan.stage==='target')){
            plan.stage='target';plan.clickedAt=null;
            // The saved node list can differ from the preflight route. Only hold the
            // target for the flash if its live cell still admits a selected species.
            const cell=plan.fallback?null:wildHandoffCell(s,target,hit,plan.targets);
            if(!cell)plan.fallback=true;
            if(!d.clearLoops(s,target.key)||!d.nav('adventure')){
                if(now-plan.stageAt>30000)return finishWildHandoff(engine,s,plan,now,'回图确认超时，恢复原刷闪');
                engine.status=`已回 ${target.name} · 正在确认路线`;return true;
            }
            if(!cell)return finishWildHandoff(engine,s,plan,now,remaining<=0?'闪点已结算，重新选图':'实际落点或计数有变化，恢复原刷闪');
            engine.status=`已回 ${target.name} · ${cell.node.name}有目标 · 距闪点还有 ${remaining} 次遭遇`;
            return true;
        }

        if(now-plan.stageAt>60000||plan.clickedAt!=null&&now-plan.clickedAt>15000){
            return finishWildHandoff(engine,s,plan,now,'切图未获游戏确认，恢复原刷闪');
        }
        const returning=plan.stage==='return',row=returning?target:fast;
        engine.status=returning?`准备回 ${target.name} · 距闪点还有 ${Math.max(0,remaining)} 次遭遇`:`前往快图 · ${fast.name}`;
        if(plan.clickedAt!=null||a.pending)return true;
        const allowGo=()=>{
            const live=engine.read();
            if(!live?.adv||accountId(live)!==engine.account||live.adv.battle||live.adv.pending||live.adv.chapter!==a.chapter||
                !Number.isSafeInteger(live.wildN))return false;
            const left=hit-live.wildN+1;
            if(returning&&left<window.first)plan.fallback=true;
            return returning?(plan.fallback||left<=window.last):left>window.last+18;
        };
        if(d.map(row,s,{keepSourceLoop:returning,allowGo}))plan.clickedAt=now;
        return true;
    }
