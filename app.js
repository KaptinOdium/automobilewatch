(() => {
  'use strict';
  const $=id=>document.getElementById(id), esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const core=window.StrikeCore;
  const regions=['Europe','North America','South America','Asia','Africa','Australia / Oceania'];
  const relevanceNames={vw:'VW-related',supplier:'Automotive supplier',industry:'Wider automotive',nationwide:'Nationwide / general',logistics:'Logistics'};
  const typeNames={strike:'Strike call',milestone:'Negotiation / milestone',risk:'Risk window',watch:'Undated watch'};
  const stateNames={announced:'Announced',ongoing:'Reported ongoing',suspended:'Suspended',cancelled:'Cancelled',postponed:'Postponed',ended:'Ended',milestone:'Milestone',risk:'Risk / no action called',unverified:'Needs confirmation',past:'Past date / outcome unverified'};
  const dateObject=iso=>new Date(String(iso).slice(0,10)+'T12:00:00Z');
  const validDate=iso=>/^\d{4}-\d{2}-\d{2}$/.test(String(iso))&&!Number.isNaN(dateObject(iso).valueOf());
  const fmt=(iso,opts={day:'numeric',month:'short',year:'numeric'})=>validDate(String(iso).slice(0,10))?new Intl.DateTimeFormat('en-GB',{...opts,timeZone:'UTC'}).format(dateObject(iso)):'Not recorded';
  const isoDate=d=>d.toISOString().slice(0,10);
  const currentDay=()=>{const p=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Prague',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());return ['year','month','day'].map(k=>p.find(x=>x.type===k).value).join('-');};
  const monthStart=iso=>new Date(Date.UTC(+iso.slice(0,4),+iso.slice(5,7)-1,1,12));
  const defaultEnd=iso=>{const d=dateObject(iso);d.setUTCMonth(d.getUTCMonth()+3);d.setUTCDate(d.getUTCDate()-1);return isoDate(d);};
  let data={events:[],watchlist:[],coverage:[],changes:[]}, events=[],watchlist=[], month, minMonth,maxMonth,view='map',toastTimer,loading=false,refreshUnavailable=false,offline=location.protocol==='file:',hasPublishedData=false;
  let timelineDay=null,timelineCursor=null,timelineTimer=0;
  let monthChosenByUser=false;
  function timestamp(value){if(!value)return 'Not recorded';const d=new Date(value);return Number.isNaN(d.valueOf())?fmt(value):new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Prague'}).format(d)+' Prague';}
  function regionFor(e){if(regions.includes(e.region))return e.region;if(e.region==='Australia/Oceania'||e.region==='Oceania'||e.region==='Australia')return 'Australia / Oceania';return ({Mexico:'North America',Canada:'North America','United States':'North America',USA:'North America',Brazil:'South America',Argentina:'South America',Chile:'South America',Australia:'Australia / Oceania','New Zealand':'Australia / Oceania','South Africa':'Africa',India:'Asia',China:'Asia','South Korea':'Asia'})[e.country]||e.region||'Unspecified';}
  function stateOf(e){return core.status(e,currentDay());}
  const isActive=e=>!['cancelled','suspended','postponed','ended','past','unverified'].includes(stateOf(e));
  function dateRange(e){return fmt(e.date)+(e.endDate&&e.endDate!==e.date?' – '+fmt(e.endDate):(stateOf(e)==='ongoing'?' · end not confirmed':''));}
  function visibleWindow(e){return validDate(e.date)&&e.date<=data.rangeEnd&&((e.endDate||e.date)>=data.rangeStart||stateOf(e)==='ongoing');}
  function filters(){return {q:$('search').value.trim().toLowerCase(),region:$('region').value,relevance:$('relevance').value,country:$('country').value,category:$('category').value,state:$('state').value,screening:$('screening').value};}
  function matches(e,undated=false){const f=filters(),s=stateOf(e);return (f.region==='all'||regionFor(e)===f.region)&&(f.relevance==='all'||e.relevance===f.relevance||(f.relevance==='nationwide'&&e.scope==='nationwide'))&&(f.country==='all'||e.country===f.country)&&(f.category==='all'||(undated?f.category==='risk':e.category===f.category))&&(f.screening==='all'||core.screening(e,currentDay()).decision===f.screening)&&(f.state==='all'||(f.state==='active'?isActive(e):s===f.state))&&(!f.q||[e.title,e.company,e.country,e.site,e.summary,e.impact].join(' ').toLowerCase().includes(f.q));}
  function eventOccursOn(e,day,today=currentDay()){
    if(!validDate(e.date)||!validDate(day))return false;
    if(validDate(e.endDate)&&e.endDate>=e.date)return e.date<=day&&day<=e.endDate;
    return day===e.date||(stateOf(e)==='ongoing'&&e.date<=today&&day===today);
  }
  function selectedEvents(){return events.filter(e=>visibleWindow(e)&&matches(e)&&(!timelineDay||eventOccursOn(e,timelineDay)));}
  function selectedWatch(){return watchlist.filter(e=>matches(e,true));}
  function timelineLength(){return Math.max(0,Math.round((dateObject(data.rangeEnd)-dateObject(data.rangeStart))/86400000));}
  function timelineDateAt(index){const date=dateObject(data.rangeStart);date.setUTCDate(date.getUTCDate()+Math.max(0,Math.min(timelineLength(),Number(index)||0)));return isoDate(date);}
  function timelineIndex(day){return Math.max(0,Math.min(timelineLength(),Math.round((dateObject(day)-dateObject(data.rangeStart))/86400000)));}
  function syncTimelineBounds(){
    if(timelineCursor)timelineCursor=timelineDateAt(timelineIndex(timelineCursor));
    if(timelineDay){timelineDay=timelineDateAt(timelineIndex(timelineDay));timelineCursor=timelineDay;month=monthStart(timelineDay);}
    if(timelineTimer&&timelineCursor>=data.rangeEnd)pauseTimeline();
  }
  function updateTimelinePlayback(){
    const playing=!!timelineTimer;
    if($('timeline-play')){$('timeline-play').setAttribute('aria-label',playing?'Pause timeline playback':'Play timeline day by day');$('timeline-play').setAttribute('aria-pressed',String(playing));}
    if($('timeline'))$('timeline').classList.toggle('is-playing',playing);
  }
  function pauseTimeline(){clearInterval(timelineTimer);timelineTimer=0;updateTimelinePlayback();}
  function selectTimelineDay(day){
    timelineDay=timelineDateAt(timelineIndex(day));
    timelineCursor=timelineDay;
    month=monthStart(timelineDay);
    monthChosenByUser=true;
    render();
  }
  function renderTimeline(selected){
    if(!$('timeline-date'))return;
    const length=timelineLength(),index=timelineIndex(timelineCursor||currentDay()),slider=$('timeline-date');
    slider.min='0';slider.max=String(length);slider.step='1';slider.value=String(index);slider.disabled=false;
    slider.style.setProperty('--timeline-progress',(length?index/length*100:0)+'%');
    slider.setAttribute('aria-valuetext',timelineDay?fmt(timelineDay):fmt(timelineDateAt(index))+' — all dates shown; move to filter');
    $('timeline-current').textContent=timelineDay?fmt(timelineDay,{weekday:'short',day:'numeric',month:'short',year:'numeric'}):'All dates';
    $('timeline-start').textContent=fmt(data.rangeStart,{day:'numeric',month:'short'});$('timeline-end').textContent=fmt(data.rangeEnd,{day:'numeric',month:'short'});
    $('timeline-all').setAttribute('aria-pressed',String(!timelineDay));$('timeline-all').classList.toggle('active',!timelineDay);
    $('timeline').classList.toggle('is-date-selected',!!timelineDay);
    if($('timeline-prev'))$('timeline-prev').disabled=index<=0;
    if($('timeline-next'))$('timeline-next').disabled=index>=length;
    $('timeline-play').disabled=length===0;
    const active=selected.filter(isActive),strikes=active.filter(e=>e.category==='strike').length,other=active.filter(e=>e.category==='milestone'||e.category==='risk').length,inactive=selected.length-active.length;
    $('timeline-summary').textContent=strikes+' strike '+(strikes===1?'call':'calls')+' · '+other+' milestones / risks'+(inactive?' · '+inactive+' inactive / unverified':'');
    $('timeline-note').textContent='Published dates and known ranges only. Unknown end dates are not extended; reported ongoing strikes also appear today. Undated watch items stay separate.';
    const ticks=new Map();
    events.filter(e=>visibleWindow(e)&&matches(e)&&e.date>=data.rangeStart&&e.date<=data.rangeEnd).forEach(e=>{if(!ticks.has(e.date))ticks.set(e.date,[]);ticks.get(e.date).push(e);});
    $('timeline-ticks').innerHTML=[...ticks].sort((a,b)=>a[0].localeCompare(b[0])).map(([day,list])=>{
      const position=length?timelineIndex(day)/length*100:0;
      const height=Math.min(17,4+list.length*3);
      return '<span class="timeline-tick '+markerKind(list)+'" style="height:'+height+'px;left:'+position+'%"></span>';
    }).join('');
    updateTimelinePlayback();
  }
  if($('timeline-date')){
    $('timeline-date').addEventListener('input',()=>{pauseTimeline();selectTimelineDay(timelineDateAt($('timeline-date').value));});
    $('timeline-all').addEventListener('click',()=>{pauseTimeline();timelineDay=null;render();});
    $('timeline-play').addEventListener('click',()=>{
      if(timelineTimer){pauseTimeline();return;}
      if(!month||timelineLength()===0)return;
      if(!timelineDay)timelineDay=timelineDateAt(timelineIndex(currentDay()));
      else if(timelineDay>=data.rangeEnd)timelineDay=data.rangeStart;
      timelineTimer=setInterval(()=>{
        const next=timelineIndex(timelineDay)+1;
        if(next>timelineLength()){pauseTimeline();return;}
        if(next===timelineLength())pauseTimeline();
        selectTimelineDay(timelineDateAt(next));
      },1100);
      selectTimelineDay(timelineDay);
    });
    [['timeline-prev',-1],['timeline-next',1]].forEach(([id,step])=>{if($(id))$(id).addEventListener('click',()=>{pauseTimeline();selectTimelineDay(timelineDateAt(timelineIndex(timelineCursor||currentDay())+step));});});
  }
  function screeningBadge(e){const s=core.screening(e,currentDay());return '<span class="screening-badge '+esc(s.decision)+'">'+esc(core.names[s.decision])+'</span>';}
  function badge(e,undated=false){const s=stateOf(e),inactive=['cancelled','suspended','postponed','ended','past','unverified'].includes(s);return '<span class="badge '+(inactive?'inactive':esc(undated?'watch':e.category))+'">'+esc(inactive?stateNames[s]:(s==='ongoing'?stateNames[s]:e.label||typeNames[undated?'watch':e.category]))+'</span>'+screeningBadge(e);}
  function renderHeader(){
    $('as-of').textContent=timestamp(data.updatedAt||data.asOf);
    $('refresh-label').textContent=offline?'Portable snapshot':data.refreshStatus?.type==='targeted-reconciliation'?'Reconciliation saved':data.refreshStatus==='daily'?'Last successful update':'Saved data updated';
    $('planning-window').textContent=fmt(data.rangeStart)+' → '+fmt(data.rangeEnd);
    $('schedule-note').textContent=(data.refreshStatus?.type==='targeted-reconciliation'?'Latest save: targeted reconciliation of the existing list and selected source checks. The timestamp is the save time; each record keeps its own evidence date. ':data.refreshStatus==='daily'?'Scheduled daily review: '+(data.dailyTime||'07:00 Europe/Prague')+'. ':'Research schedule status is not supplied. ')+(offline?'This portable copy does not fetch later changes.':'The open dashboard checks for saved updates every five minutes. This display check is separate from research.');
    $('screening-rules').textContent=data.screeningRules?.summary||'Confirm continuous duration and actual impact, then check the exact supplier site and internal exposure. Calendar inclusion is not alert eligibility.';
    $('coverage-note').textContent=data.coverageNote||'Primary union, company and public-authority sources are preferred. Wider disruptions are labelled separately from verified VW impacts.';
    const elapsed=data.updatedAt?Date.now()-new Date(data.updatedAt).valueOf():Date.now()-dateObject(data.asOf||currentDay()).valueOf();
    const warnings=[];
    if(offline)warnings.push('Portable snapshot — this saved copy does not update automatically.');
    if(refreshUnavailable)warnings.push(hasPublishedData?'The latest refresh is unavailable. Showing the last verified calendar.':'Calendar updates are unavailable. Showing the bundled screening snapshot.');
    if(Number.isFinite(elapsed)&&elapsed>36*3600000)warnings.push('Research is more than 36 hours old. Check sources for subsequent changes.');
    if(!data.updatedAt)warnings.push('Exact refresh time has not been recorded.');
    $('refresh-banner').textContent=warnings.join(' ');$('refresh-banner').hidden=!warnings.length;
  }
  function applyData(payload){
    const next=core.merge(payload,window.STRIKE_DATA);
    if(!next||!Array.isArray(next.events)||!Array.isArray(next.watchlist))throw new Error('Invalid calendar data');
    data={...next,asOf:validDate(next.asOf)?next.asOf:currentDay(),rangeStart:validDate(next.rangeStart)?next.rangeStart:currentDay(),rangeEnd:validDate(next.rangeEnd)?next.rangeEnd:defaultEnd(currentDay())};
    events=data.events.filter(e=>e&&e.id&&e.title&&validDate(e.date)).map(e=>({...e,region:regionFor(e)})).sort((a,b)=>a.date.localeCompare(b.date)||a.title.localeCompare(b.title));
    watchlist=data.watchlist.filter(e=>e&&e.id&&e.title).map(e=>({...e,region:regionFor(e)}));
    minMonth=monthStart(data.rangeStart);maxMonth=monthStart(data.rangeEnd);
    if(!monthChosenByUser)month=monthStart(data.asOf);
    if(month<minMonth)month=new Date(minMonth);
    if(month>maxMonth)month=new Date(maxMonth);
    const existing=$('country').value;$('country').innerHTML='<option value="all">All countries</option>';
    [...new Set([...events,...watchlist].map(e=>e.country).filter(Boolean))].sort().forEach(c=>{const o=document.createElement('option');o.value=c;o.textContent=c;$('country').append(o);});if([...$('country').options].some(o=>o.value===existing))$('country').value=existing;
    syncTimelineBounds();
    render();
  }
  const refreshCalendar=core.createCalendarRefresh(window.STRIKE_DATA, next=>{
    applyData(next);
    hasPublishedData=true;
    refreshUnavailable=false;
    renderHeader();
  });
  async function readCalendar(url){
    const response=await fetch(url,{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(15000)});
    if(!response.ok)throw new Error('Calendar request failed: '+response.status);
    return response.json();
  }
  async function refresh(){
    if(offline||loading)return;
    loading=true;
    try{
      refreshUnavailable=!(await refreshCalendar([
        readCalendar('./latest-calendar.json'),
        readCalendar('https://auto-strike-watch-vw-oct-2026.speedycomet512.chatgpt.site/api/calendar')
      ]));
      renderHeader();
    }finally{loading=false;}
  }
  // Geographic markers represent the country named in a record, never a precise plant.
  let mapExtent='world', mapReady=false, mapFailed=false, mapCountries=[], countryLookup=new Map(), mapGroups=new Map();
  let camera=[0,0,1000,450], cameraFrame=0, tooltipMarker=null, tooltipTimer=0, mapDrag=null, suppressMapClick=false;
  const reducedMapMotion=matchMedia('(prefers-reduced-motion: reduce)');
  const markerColors={strike:'var(--strike)',milestone:'var(--milestone)',risk:'var(--risk)',inactive:'var(--muted)'};
  const normalizeCountry=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
  const countryAliases={'usa':'United States of America','us':'United States of America','unitedstates':'United States of America','uk':'United Kingdom','greatbritain':'United Kingdom','czechrepublic':'Czechia','southkorea':'South Korea','republicofkorea':'South Korea','northkorea':'North Korea','turkey':'Turkey','turkiye':'Turkey','russia':'Russia','russianfederation':'Russia','vietnam':'Vietnam','ivorycoast':"Ivory Coast",'cotedivoire':"Ivory Coast",'congodrc':'Democratic Republic of the Congo','drcongo':'Democratic Republic of the Congo','serbia':'Republic of Serbia','eswatini':'eSwatini','swaziland':'eSwatini'};
  function lookupCountry(name){
    const key=normalizeCountry(name);
    return countryLookup.get(key)||countryLookup.get(normalizeCountry(countryAliases[key]));
  }
  function markerKind(list){
    const active=list.filter(isActive);
    return ['strike','milestone','risk'].find(kind=>active.some(e=>e.category===kind))||'inactive';
  }
  function clampCamera(bounds){
    const width=Math.max(110,Math.min(1000,bounds[2])),height=width*.45;
    return [Math.max(0,Math.min(1000-width,bounds[0])),Math.max(0,Math.min(450-height,bounds[1])),width,height];
  }
  // Keep markers legible at different zoom levels and separate close neighbours.
  // A line connects displaced markers to their original country coordinates.
  function positionMarkers(svg){
    const units=Math.min(svg.clientWidth/camera[2],svg.clientHeight/camera[3])||1;
    const size=svg.clientWidth<540 ? .83 : 1;
    const scale=size/units, gap=25*scale;
    const points=[];
    $('map-markers').querySelectorAll('[data-map-country]').forEach(marker=>{
      const x=+marker.dataset.x,y=+marker.dataset.y;
      const inView=x>=camera[0]&&x<=camera[0]+camera[2]&&y>=camera[1]&&y<=camera[1]+camera[3];
      marker.setAttribute('tabindex',inView?'0':'-1');
      marker.style.display=inView?'':'none';
      if(inView){
        marker.removeAttribute('aria-hidden');
        points.push({marker,x,y});
      }else marker.setAttribute('aria-hidden','true');
    });
    for(let pass=0;pass<12;pass++){
      let overlaps=false;
      for(let i=0;i<points.length;i++){
        for(let j=0;j<i;j++){
          const a=points[i],b=points[j];
          const x=a.x-b.x,y=a.y-b.y,distance=Math.hypot(x,y);
          if(distance>=gap-.01)continue;
          overlaps=true;
          const push=(gap-distance)/2;
          const dx=distance?x/distance*push:push,dy=distance?y/distance*push:0;
          a.x+=dx;a.y+=dy;b.x-=dx;b.y-=dy;
        }
      }
      if(!overlaps)break;
    }
    for(const {marker,x,y} of points){
      marker.setAttribute('transform','translate('+x+' '+y+') scale('+scale+')');
      const line=marker.querySelector('.map-line');
      line.setAttribute('x2',(+marker.dataset.x-x)/scale);
      line.setAttribute('y2',(+marker.dataset.y-y)/scale);
    }
    return points.length;
  }
  if(typeof ResizeObserver!=='undefined'){
    new ResizeObserver(()=>positionMarkers($('world-map'))).observe($('world-map'));
  }
  function updateMapCamera(announce=false){
    const svg=$('world-map');
    svg.setAttribute('viewBox',camera.map(n=>n.toFixed(3)).join(' '));
    svg.classList.toggle('is-zoomed',camera[2]<999);
    const visible=positionMarkers(svg);
    ['world','europe'].forEach(mode=>{$('map-'+mode).classList.toggle('active',mapExtent===mode);$('map-'+mode).setAttribute('aria-pressed',String(mapExtent===mode));});
    if($('map-zoom-level'))$('map-zoom-level').textContent=(1000/camera[2]).toFixed(1)+'×';
    if($('map-zoom-in'))$('map-zoom-in').disabled=camera[2]<=110.1;
    if($('map-zoom-out'))$('map-zoom-out').disabled=camera[2]>=999.9;
    if(announce){
      const total=$('map-markers').children.length,count=[...mapGroups.values()].reduce((n,list)=>n+list.length,0);
      const label=(mapExtent==='world'?total:visible+' of '+total)+' '+(total===1?'country':'countries');
      $('map-summary').textContent=label+' · '+count+' dated '+(count===1?'entry':'entries');
      const unmapped=[...mapGroups].reduce((n,[country,list])=>{const point=lookupCountry(country);return n+(!point||!Number.isFinite(point.lon)||!Number.isFinite(point.lat)?list.length:0);},0);
      let note='';
      if(mapFailed)note='Map could not load. All matching entries remain available in the list.';
      else if(!mapReady)note='Loading world map…';
      else if(unmapped)note=unmapped+' '+(unmapped===1?'entry has':'entries have')+' no map location; '+(unmapped===1?'it is':'they are')+' included in the list.';
      else if(total>visible)note='The list includes entries outside this zoom. Select World to see every mapped country.';
      $('map-unmapped').textContent=note;$('map-unmapped').hidden=!note;
    }
  }
  function hideMapTooltip(){
    clearTimeout(tooltipTimer);
    if(tooltipMarker)tooltipMarker.removeAttribute('aria-describedby');
    tooltipMarker=null;
    if($('map-tooltip'))$('map-tooltip').hidden=true;
  }
  function moveMapCamera(bounds,extent='custom',animate=true){
    cancelAnimationFrame(cameraFrame);hideMapTooltip();mapExtent=extent;
    const target=clampCamera(bounds),start=camera.slice();
    if(!animate||reducedMapMotion.matches){camera=target;updateMapCamera(true);return;}
    const began=performance.now();
    function frame(now){
      const progress=Math.min(1,(now-began)/520),ease=1-Math.pow(1-progress,3);
      camera=start.map((value,i)=>value+(target[i]-value)*ease);updateMapCamera(progress===1);
      if(progress<1)cameraFrame=requestAnimationFrame(frame);
    }
    cameraFrame=requestAnimationFrame(frame);
  }
  function zoomMap(factor){
    const width=Math.max(110,Math.min(1000,camera[2]*factor)),height=width*.45;
    moveMapCamera([camera[0]+(camera[2]-width)/2,camera[1]+(camera[3]-height)/2,width,height],width===1000?'world':'custom');
  }
  function focusMapCountry(name){
    const point=lookupCountry(name);if(!point)return;
    const record=(mapGroups.get(name)||[])[0],width=regionFor(record||{})==='Europe'?180:300;
    moveMapCamera([(point.lon+180)*1000/360-width/2,(90-point.lat)*1000/360-width*.225,width,width*.45],'country');
  }
  function showMapTooltip(marker){
    const tip=$('map-tooltip'),list=mapGroups.get(marker.dataset.mapCountry);
    if(!tip||!list||mapDrag)return;
    hideMapTooltip();tooltipMarker=marker;
    const active=list.filter(isActive),ongoing=active.filter(e=>e.category==='strike'&&stateOf(e)==='ongoing').length;
    const strikes=active.filter(e=>e.category==='strike').length,risks=active.filter(e=>e.category==='risk').length,milestones=active.filter(e=>e.category==='milestone').length;
    const next=active.filter(e=>e.category==='strike'&&stateOf(e)!=='ongoing'&&e.date>=currentDay()).sort((a,b)=>a.date.localeCompare(b.date))[0];
    const groups=[...new Set(list.map(e=>e.company).filter(Boolean))];
    const counts=[strikes+' strike '+(strikes===1?'call':'calls'),risks?risks+' risk '+(risks===1?'window':'windows'):'',milestones?milestones+' '+(milestones===1?'milestone':'milestones'):''].filter(Boolean);
    tip.innerHTML='<span class="map-tooltip-eyebrow">COUNTRY PREVIEW</span><strong class="map-tooltip-title">'+esc(marker.dataset.mapCountry)+'</strong><div class="map-tooltip-counts">'+counts.map(t=>'<span>'+esc(t)+'</span>').join('')+'</div><p class="map-tooltip-date">'+(ongoing?'<span class="map-tooltip-live">'+ongoing+' reported ongoing</span>':'')+(next?'<span>Next strike call · '+esc(fmt(next.date))+'</span>':!ongoing?'<span>No upcoming strike call in this selection</span>':'')+'</p><p class="map-tooltip-sectors"><span>Affected groups</span>'+esc(groups.slice(0,2).join(' · ')||'See source brief')+(groups.length>2?' <small>+'+(groups.length-2)+' more</small>':'')+'</p><span class="map-tooltip-hint">Select dot to zoom and explore · Country-level location</span>';
    tip.hidden=false;tip.style.maxHeight='';
    marker.setAttribute('aria-describedby','map-tooltip');
    const viewport=tip.parentElement.getBoundingClientRect(),anchor=marker.getBoundingClientRect();
    const width=tip.offsetWidth,height=tip.offsetHeight;
    const leftSpace=anchor.left-viewport.left-12,rightSpace=viewport.right-anchor.right-12;
    const above=anchor.top-viewport.top-12,below=viewport.bottom-anchor.bottom-12;
    let left=anchor.left-viewport.left+(anchor.width-width)/2,top;
    if(Math.max(leftSpace,rightSpace)>=width+8){
      left=rightSpace>leftSpace?viewport.width-rightSpace:leftSpace-width;
      top=anchor.top-viewport.top+(anchor.height-height)/2;
    }else{
      tip.style.maxHeight=Math.max(0,Math.max(above,below)-8)+'px';
      top=above>below?above-tip.offsetHeight:viewport.height-below;
    }
    tip.style.left=Math.max(8,Math.min(viewport.width-width-8,left))+'px';
    tip.style.top=Math.max(8,Math.min(viewport.height-tip.offsetHeight-8,top))+'px';
  }
  function renderMap(selected){
    hideMapTooltip();
    const chosen=$('country').value, groups=new Map();
    selected.forEach(e=>{if(!groups.has(e.country))groups.set(e.country,[]);groups.get(e.country).push(e);});
    mapGroups=groups;
    const geometryWithEvents=new Set(),chosenGeometry=lookupCountry(chosen);
    const markers=[...groups].sort((a,b)=>a[0].localeCompare(b[0])).map(([country,list])=>{
      const point=lookupCountry(country);
      if(!point||!Number.isFinite(point.lon)||!Number.isFinite(point.lat))return '';
      geometryWithEvents.add(point.code);
      const x=(point.lon+180)*1000/360,y=(90-point.lat)*1000/360;
      const kind=markerKind(list),ongoing=list.some(e=>e.category==='strike'&&stateOf(e)==='ongoing');
      const strikes=list.filter(e=>e.category==='strike'&&isActive(e)).length;
      const description=country+': '+list.length+' dated '+(list.length===1?'entry':'entries')+', '+strikes+' active strike '+(strikes===1?'call':'calls')+'. Select to filter. Approximate country marker.';
      return '<g class="map-marker '+kind+(ongoing?' is-ongoing':'')+(chosen===country?' is-selected':'')+'"'+
        ' data-map-country="'+esc(country)+'" data-x="'+x.toFixed(2)+'" data-y="'+y.toFixed(2)+'" role="button"'+
        ' aria-label="'+esc(description)+(ongoing?' Reported ongoing strike.':'')+'" aria-pressed="'+String(chosen===country)+'" style="--marker-color:'+markerColors[kind]+'">'+
        '<line class="map-line"/><circle class="map-hit" r="13" fill="transparent"/>'+
        (ongoing?'<circle class="map-pulse" r="14" aria-hidden="true"/>':'')+
        '<circle class="map-halo" r="15"/><circle class="map-dot" r="'+(list.length>1?'10':'7')+'"/>'+
        (list.length>1?'<text class="map-dot-count">'+list.length+'</text>':'')+'</g>';
    }).join('');
    $('map-markers').innerHTML=markers;
    $('country-paths').querySelectorAll('[data-country-code]').forEach(path=>{
      path.classList.toggle('has-events',geometryWithEvents.has(path.dataset.countryCode));
      path.classList.toggle('is-selected',chosenGeometry?.code===path.dataset.countryCode);
    });
    updateMapCamera(true);
    $('map-description').textContent='Dots group dated entries by approximate country location, not exact plants. Color shows strike calls first, then milestones, then risk windows. Only reported ongoing strikes pulse. Hover or focus a dot for a preview; select to zoom and filter. Use plus and minus to zoom and arrow keys or drag to pan. A dot does not confirm production loss.';
    $('map-selection-title').textContent=chosen==='all'?($('state').value==='active'?'Upcoming & ongoing':'Event feed'):chosen;
    $('feed-count').textContent=selected.length;
    $('clear-map-selection').hidden=chosen==='all';
    $('map-events').innerHTML=selected.length?selected.map(e=>{
      const kind=isActive(e)?e.category:'inactive';
      return '<button type="button" class="map-event '+esc(kind)+'" data-event="'+esc(e.id)+'">'+
        '<span class="map-event-top"><span><svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.8"/></svg>'+esc(e.country)+'</span>'+
        '<time datetime="'+esc(e.date)+'">'+esc(fmt(e.date,{day:'numeric',month:'short'}))+'</time></span>'+
        '<strong class="map-event-title">'+esc(e.title)+'</strong>'+
        '<span class="map-event-meta"><i class="swatch" aria-hidden="true"></i>'+esc(stateNames[stateOf(e)]||typeNames[e.category])+'</span>'+
        '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg></button>';
    }).join(''):'<div class="empty"><strong>'+(timelineDay?'No dated entries on '+esc(fmt(timelineDay))+'.':'No dated entries match.')+'</strong>'+(timelineDay?'Choose another date or All dates, or adjust your filters.':'Try another country or reset your filters.')+' An empty result does not establish that there is no strike risk.</div>';
  }
  async function loadMap(){
    try{
      const response=await fetch('world-map.json',{cache:'force-cache',signal:AbortSignal.timeout(15000)});
      if(!response.ok)throw new Error('Map unavailable');
      const countries=await response.json();
      if(!Array.isArray(countries))throw new Error('Invalid map');
      mapCountries=countries.filter(c=>c&&typeof c.d==='string'&&typeof c.name==='string');
      mapCountries.forEach(c=>{
        const names=[c.name,c.code,c.iso2,c.iso3,...(Array.isArray(c.aliases)?c.aliases:[])];
        names.filter(Boolean).forEach(name=>countryLookup.set(normalizeCountry(name),c));
      });
      $('country-paths').setAttribute('aria-hidden','true');
      $('country-paths').innerHTML=mapCountries.map(c=>'<path class="map-country" data-country-code="'+esc(c.code)+'" d="'+esc(c.d)+'"><title>'+esc(c.name)+'</title></path>').join('');
      mapReady=true;
    }catch{mapFailed=true;}
    if(month)renderMap(selectedEvents());
  }
  function selectMapCountry(element){
    pauseTimeline();
    const name=element.dataset.mapCountry;
    if([...$('country').options].some(option=>option.value===name)){$('country').value=name;render();focusMapCountry(name);$('clear-map-selection').focus({preventScroll:true});}
  }
  $('map-markers').addEventListener('click',event=>{if(suppressMapClick){suppressMapClick=false;return;}const marker=event.target.closest('[data-map-country]');if(marker)selectMapCountry(marker);});
  $('map-markers').addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){const marker=event.target.closest('[data-map-country]');if(marker){event.preventDefault();selectMapCountry(marker);}}});
  $('map-markers').addEventListener('pointerover',event=>{const marker=event.target.closest('[data-map-country]');if(marker&&event.pointerType!=='touch'&&!marker.contains(event.relatedTarget))showMapTooltip(marker);});
  $('map-markers').addEventListener('pointerout',event=>{const marker=event.target.closest('[data-map-country]');if(marker&&document.activeElement!==marker&&!marker.contains(event.relatedTarget))tooltipTimer=setTimeout(hideMapTooltip,180);});
  $('map-markers').addEventListener('focusin',event=>{const marker=event.target.closest('[data-map-country]');if(marker)showMapTooltip(marker);});
  $('map-markers').addEventListener('focusout',hideMapTooltip);
  if($('map-tooltip')){
    $('map-tooltip').addEventListener('pointerenter',()=>clearTimeout(tooltipTimer));
    $('map-tooltip').addEventListener('pointerleave',()=>{if(document.activeElement!==tooltipMarker)tooltipTimer=setTimeout(hideMapTooltip,180);});
  }
  document.addEventListener('keydown',event=>{if(event.key==='Escape')hideMapTooltip();});
  window.addEventListener('resize',hideMapTooltip);
  $('clear-map-selection').addEventListener('click',()=>{pauseTimeline();$('country').value='all';render();moveMapCamera([0,0,1000,450],'world');$('map-world').focus({preventScroll:true});});
  ['world','europe'].forEach(mode=>$('map-'+mode).addEventListener('click',()=>{moveMapCamera(mode==='europe'?[410,45,280,126]:[0,0,1000,450],mode);}));
  if($('map-zoom-in'))$('map-zoom-in').addEventListener('click',()=>zoomMap(1/1.45));
  if($('map-zoom-out'))$('map-zoom-out').addEventListener('click',()=>zoomMap(1.45));
  if($('map-reset-view'))$('map-reset-view').addEventListener('click',()=>moveMapCamera([0,0,1000,450],'world'));
  $('world-map').addEventListener('keydown',event=>{
    if(event.target!==$('world-map'))return;
    const directions={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
    if(directions[event.key]){event.preventDefault();const [x,y]=directions[event.key];moveMapCamera([camera[0]+x*camera[2]*.18,camera[1]+y*camera[3]*.18,camera[2],camera[3]],camera[2]>=999?'world':'custom');}
    else if(event.key==='+'||event.key==='='){event.preventDefault();zoomMap(1/1.45);}
    else if(event.key==='-'){event.preventDefault();zoomMap(1.45);}
    else if(event.key==='Home'){event.preventDefault();moveMapCamera([0,0,1000,450],'world');}
  });
  $('world-map').addEventListener('pointerdown',event=>{
    suppressMapClick=false;
    if(camera[2]>=999||event.button!==0||!event.isPrimary)return;
    cancelAnimationFrame(cameraFrame);hideMapTooltip();
    const rect=$('world-map').getBoundingClientRect(),unit=Math.min(rect.width/camera[2],rect.height/camera[3]);
    mapDrag={id:event.pointerId,x:event.clientX,y:event.clientY,bounds:camera.slice(),unit,moved:false};
  });
  $('world-map').addEventListener('pointermove',event=>{
    if(!mapDrag||event.pointerId!==mapDrag.id)return;
    const dx=event.clientX-mapDrag.x,dy=event.clientY-mapDrag.y;
    if(!mapDrag.moved&&Math.hypot(dx,dy)<5)return;
    if(!mapDrag.moved){mapDrag.moved=true;$('world-map').setPointerCapture(event.pointerId);$('world-map').classList.add('is-panning');}
    mapExtent='custom';camera=clampCamera([mapDrag.bounds[0]-dx/mapDrag.unit,mapDrag.bounds[1]-dy/mapDrag.unit,mapDrag.bounds[2],mapDrag.bounds[3]]);updateMapCamera();
  });
  function finishMapDrag(event){
    if(!mapDrag||event.pointerId!==mapDrag.id)return;
    suppressMapClick=mapDrag.moved;
    if($('world-map').hasPointerCapture(event.pointerId))$('world-map').releasePointerCapture(event.pointerId);
    mapDrag=null;$('world-map').classList.remove('is-panning');updateMapCamera(true);
  }
  $('world-map').addEventListener('pointerup',finishMapDrag);
  $('world-map').addEventListener('pointercancel',finishMapDrag);
  window.addEventListener('pointerup',finishMapDrag);
  window.addEventListener('pointercancel',finishMapDrag);
  function setTheme(theme){
    const next=theme==='light'?'light':'dark';document.documentElement.dataset.theme=next;
    $('theme-toggle').setAttribute('aria-label',next==='dark'?'Switch to light mode':'Switch to dark mode');
    $('theme-toggle').setAttribute('aria-pressed',String(next==='light'));
    $('theme-label').textContent=next==='dark'?'Light mode':'Dark mode';
    try{localStorage.setItem('auto-strike-watch-theme',next);}catch{}
  }
  let savedTheme='dark';try{savedTheme=localStorage.getItem('auto-strike-watch-theme')||'dark';}catch{}
  setTheme(savedTheme);
  $('theme-toggle').addEventListener('click',()=>setTheme(document.documentElement.dataset.theme==='dark'?'light':'dark'));
  function closeMenu(menu){
    menu.open=false;
    menu.querySelector('summary').focus({preventScroll:true});
  }
  document.addEventListener('click',event=>{
    const target=event.target;
    document.querySelectorAll('.menu[open]').forEach(menu=>{
      if(!menu.contains(target))menu.open=false;
      else if(target.closest('.popover button'))closeMenu(menu);
    });
    const link=target.closest('a[href="#watch-section"], a[href="#research"]');
    if(link)document.querySelector(link.hash+' details').open=true;
  });
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape')document.querySelectorAll('.menu[open]').forEach(closeMenu);
  });
  function followSection(){
    const hash=location.hash;
    if(hash==='#watch-section'||hash==='#research')document.querySelector(hash+' details').open=true;
    document.querySelectorAll('.site-header nav a').forEach(link=>{
      if(link.hash===(hash||'#dashboard'))link.setAttribute('aria-current','location');
      else link.removeAttribute('aria-current');
    });
  }
  window.addEventListener('hashchange',followSection);
  if(location.hash)followSection();
  function eventButton(e){const s=stateOf(e),inactive=!isActive(e),kind=s==='ongoing'?'ONGOING':inactive?stateNames[s].toUpperCase():typeNames[e.category].toUpperCase();return '<button class="calendar-event '+esc(inactive?'inactive':e.category)+'" data-event="'+esc(e.id)+'" aria-label="'+esc(dateRange(e)+', '+stateNames[s]+': '+e.title)+'"><span class="event-type">'+esc(kind)+'</span><span class="event-title">'+esc(e.title)+'</span><span class="event-country">'+esc(e.country)+'</span></button>';}
  function renderCalendar(selected){
    $('month-title').textContent=new Intl.DateTimeFormat('en-GB',{month:'long',year:'numeric',timeZone:'UTC'}).format(month);$('prev-month').disabled=!!timelineDay||month<=minMonth;$('next-month').disabled=!!timelineDay||month>=maxMonth;
    const first=new Date(month);first.setUTCDate(1-((first.getUTCDay()+6)%7));const last=new Date(Date.UTC(month.getUTCFullYear(),month.getUTCMonth()+1,0,12)),cells=Math.ceil((((month.getUTCDay()+6)%7)+last.getUTCDate())/7)*7;
    let html=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(day=>'<div class="weekday">'+day+'</div>').join(''),count=0;
    for(let i=0;i<cells;i++){const d=new Date(first);d.setUTCDate(first.getUTCDate()+i);const iso=isoDate(d),outside=d.getUTCMonth()!==month.getUTCMonth(),unavailable=iso<data.rangeStart||iso>data.rangeEnd,entries=unavailable||(timelineDay&&iso!==timelineDay)?[]:selected.filter(e=>eventOccursOn(e,iso));if(!outside)count+=entries.length;
      const dayClass='day'+(outside?' outside':'')+(unavailable?' unavailable':'')+(iso===currentDay()?' today':'')+(timelineDay?(iso===timelineDay?' timeline-selected':' timeline-muted'):'');
      const dayLabel=fmt(iso)+(unavailable?' — outside planning window':'')+(timelineDay===iso?' — selected timeline date':'');
      const dayNumber='<span class="day-number">'+d.getUTCDate()+'</span>';
      const compact=entries.length?
        '<button class="day-focus" data-day="'+iso+'" aria-label="'+esc(dayLabel)+', '+entries.length+' entries">'+
          dayNumber+'<span class="day-total '+markerKind(entries)+'">'+entries.length+'</span></button>':'';
      html+='<div class="'+dayClass+'" aria-label="'+esc(dayLabel)+'">'+compact+dayNumber+entries.map(eventButton).join('')+'</div>';
    }
    if(!count)html+='<div class="empty"><strong>'+(timelineDay?'No dated entries match '+esc(fmt(timelineDay))+'.':'No dated entries in this month for these filters.')+'</strong>'+(timelineDay?'Choose another date or All dates.':'Use List for matching entries across the planning window.')+' An empty result does not establish that there is no strike risk.</div>';
    if(count){
      html+='<div class="compact-events">'+(timelineDay?
        '<h3>'+esc(fmt(timelineDay))+'</h3>'+selected.map(eventButton).join(''):
        '<p>Select a date with entries to see the events.</p>')+'</div>';
    }
    $('calendar').innerHTML=html;
  }
  $('calendar').addEventListener('click',event=>{
    const day=event.target.closest('[data-day]');
    if(!day)return;
    pauseTimeline();
    selectTimelineDay(day.dataset.day);
    const first=$('calendar').querySelector('.compact-events .calendar-event');
    first?.focus();
  });
  function renderAgenda(selected){let previous='';$('agenda').innerHTML=selected.length?selected.map(e=>{const key=e.date.slice(0,7),heading=key!==previous?'<h4 class="agenda-month">'+esc(fmt(e.date,{month:'long',year:'numeric'}))+'</h4>':'';previous=key;return heading+'<button class="agenda-row" data-event="'+esc(e.id)+'"><span class="agenda-date">'+esc(e.date.slice(8,10))+'<small>'+esc(fmt(e.date,{month:'short'}))+'</small></span><span class="agenda-main">'+badge(e)+'<strong>'+esc(e.title)+'</strong><small>'+esc(e.company)+(e.site?' · '+esc(e.site):'')+' · '+esc(stateNames[stateOf(e)])+'</small></span><span class="agenda-country">'+esc(e.country)+'</span><span aria-hidden="true">↗</span></button>';}).join(''):'<div class="empty"><strong>No dated entries match these filters.</strong>Choose All dates or adjust your filters.</div>';}
  function renderWatch(selected){$('watchlist').innerHTML=selected.length?selected.map(e=>'<button class="watch-card" data-watch="'+esc(e.id)+'"><div class="watch-top"><span>'+esc(e.company)+'</span><span>'+esc(e.country)+'</span></div><h3>'+esc(e.title)+'</h3><p>'+esc(e.summary)+'</p><span class="read-brief">Read source brief ↗</span></button>').join(''):'<div class="empty"><strong>No undated watch items match these filters.</strong>Unscheduled signals are kept separate from dated strikes.</div>';}
  function renderChanges(){const changes=Array.isArray(data.changes)?data.changes.slice(0,12):[];$('recent-changes').innerHTML=changes.length?changes.map(c=>'<article class="change-item"><div><span class="change-date">'+esc(fmt(c.date))+'</span>'+(c.state?'<span class="change-state">'+esc(stateNames[c.state]||c.state)+'</span>':'')+'</div><strong>'+esc(c.title)+'</strong><p>'+esc(c.description)+'</p></article>').join(''):'<p class="panel-empty">No change log is available yet. New calls, date changes, cancellations and ended action will appear here after a verified update.</p>';
    const coverage=Array.isArray(data.coverage)?data.coverage:[];$('region-coverage').innerHTML=regions.map(region=>{const c=coverage.find(x=>x.region===region||(region==='Australia / Oceania'&&['Australia/Oceania','Oceania','Australia'].includes(x.region)));return '<article class="coverage-item"><div><strong>'+esc(region)+'</strong><small>'+(c?.checkedAt?'Checked '+esc(fmt(c.checkedAt)):'Review not recorded')+'</small></div><p>'+esc(c?.note||'No regional review has been recorded. No conclusion about strike activity can be drawn.')+'</p></article>';}).join('');}
  function render(){
    if(!month)return;
    const selected=selectedEvents(),undated=selectedWatch();
    const extras=['country','category','state','screening'].filter(id=>$(id).value!=='all').length;
    $('filter-count').hidden=!extras;
    $('filter-count').textContent=extras;
    $('reset').hidden=!(extras||timelineDay||$('search').value||$('region').value!=='all'||$('relevance').value!=='all');
    $('nav-count').textContent=undated.length;
    $('strike-count').textContent=selected.filter(e=>e.category==='strike'&&isActive(e)).length;
    $('watch-count').textContent=selected.filter(e=>e.category!=='strike'&&isActive(e)).length;
    $('undated-count').textContent=undated.length;
    $('vw-count').textContent=[...selected,...undated].filter(e=>e.relevance==='vw'&&isActive(e)).length;
    $('result-count').textContent=selected.length+' dated '+(selected.length===1?'entry':'entries')+' · '+($('region').value==='all'?'Worldwide':$('region').value)+' · '+(timelineDay?fmt(timelineDay):fmt(data.rangeStart)+' – '+fmt(data.rangeEnd));
    $('calendar').hidden=view!=='month';$('agenda').hidden=view!=='agenda';$('map-panel').hidden=view!=='map';
    ['map','month','agenda'].forEach(v=>{$(v+'-view').classList.toggle('active',view===v);$(v+'-view').setAttribute('aria-pressed',String(view===v));});
    document.querySelector('.month-navigation').hidden=view!=='month';
    if($('calendar-tools'))$('calendar-tools').hidden=view!=='month';
    renderHeader();renderTimeline(selected);renderMap(selected);renderCalendar(selected);renderAgenda(selected);renderWatch(undated);renderChanges();
    $('export-ics').disabled=!selected.length;$('export-csv').disabled=!selected.length;
  }
  function sourceList(sources){return (sources||[]).map(s=>{let url;try{url=new URL(s.url);if(!['https:','http:'].includes(url.protocol))return '';}catch{return '';}return '<li><a href="'+esc(url.href)+'" target="_blank" rel="noopener noreferrer">'+esc(s.name||url.hostname)+' ↗</a><small>'+(s.published?'Published / updated '+esc(fmt(s.published))+' · ':'')+esc(url.hostname)+'</small></li>';}).join('');}
  function showDetail(e,undated=false){pauseTimeline();const s=stateOf(e);$('detail-content').innerHTML=badge(e,undated)+'<h2 id="detail-title">'+esc(e.title)+'</h2><div class="detail-date">'+(undated?'No action date confirmed':esc(dateRange(e)))+(e.time?' · '+esc(e.time):'')+'</div><dl class="detail-facts"><div><dt>Company / exposure</dt><dd>'+esc(e.company||'—')+'</dd></div><div><dt>Location</dt><dd>'+esc([e.site,e.country,regionFor(e)].filter(Boolean).join(', '))+'</dd></div><div><dt>Current status</dt><dd>'+esc(stateNames[s]||s)+' · '+esc(e.status||'')+'</dd></div><div><dt>Relevance</dt><dd>'+esc(relevanceNames[e.relevance]||'General disruption')+'</dd></div><div><dt>Last checked</dt><dd>'+esc(fmt(e.lastChecked||data.asOf))+'</dd></div>'+(e.scope?'<div><dt>Scope</dt><dd>'+esc(e.scope)+'</dd></div>':'')+'</dl><div class="detail-section"><h3>What is known</h3><p>'+esc(e.summary)+'</p></div>'+(e.impact?'<div class="detail-section"><h3>Production / supply-chain relevance</h3><p>'+esc(e.impact)+'</p></div>':'')+'<div class="detail-section screening-detail"><h3>FWS screening</h3><p><strong>'+esc(core.names[core.screening(e,currentDay()).decision])+'</strong> — '+esc(core.screening(e,currentDay()).reason)+'</p>'+(e.screening?.check?'<p>'+esc(e.screening.check)+'</p>':'')+'<p>Internal supplier exposure is unverified. Match the exact legal entity/site; country or group coverage does not prove affected deliveries.</p></div><div class="detail-section"><h3>Original sources</h3><ul class="source-list">'+sourceList(e.sources)+'</ul></div><div class="dialog-note">Last saved research: '+esc(timestamp(data.updatedAt||data.asOf))+'. A call does not confirm participation or lost production. Unknown end dates are not shown as an assumed continuous shutdown.</div>';$('detail-dialog').showModal();$('close-dialog').focus();}
  document.addEventListener('click',event=>{const b=event.target.closest('[data-event]'),w=event.target.closest('[data-watch]');if(b){const e=events.find(e=>e.id===b.dataset.event);if(e)showDetail(e);}if(w){const e=watchlist.find(e=>e.id===w.dataset.watch);if(e)showDetail(e,true);}});
  $('close-dialog').addEventListener('click',()=>$('detail-dialog').close());$('detail-dialog').addEventListener('click',event=>{if(event.target===$('detail-dialog')){const r=event.target.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)event.target.close();}});
  ['region','country','category','relevance','state','screening'].forEach(id=>$(id).addEventListener('change',()=>{pauseTimeline();render();if(id==='country'){if($('country').value==='all')moveMapCamera([0,0,1000,450],'world');else focusMapCountry($('country').value);}}));$('search').addEventListener('input',()=>{pauseTimeline();render();});$('reset').addEventListener('click',()=>{pauseTimeline();timelineDay=null;timelineCursor=null;$('search').value='';['region','country','category','relevance','screening'].forEach(id=>$(id).value='all');$('state').value='all';render();moveMapCamera([0,0,1000,450],'world');});
  function browseMonth(offset){
    const next=new Date(Date.UTC(month.getUTCFullYear(),month.getUTCMonth()+offset,1,12));
    if(timelineDay||next<minMonth||next>maxMonth)return;
    month=next;
    monthChosenByUser=true;
    render();
  }
  $('prev-month').addEventListener('click',()=>browseMonth(-1));
  $('next-month').addEventListener('click',()=>browseMonth(1));
  ['map','month','agenda'].forEach(v=>$(v+'-view').addEventListener('click',()=>{view=v;render();}));
  function download(filename,content,type){const url=URL.createObjectURL(new Blob([content],{type})),link=document.createElement('a');link.href=url;link.download=filename;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  function toast(message){clearTimeout(toastTimer);$('toast').textContent=message;$('toast').hidden=false;toastTimer=setTimeout(()=>$('toast').hidden=true,7000);}
  const icsEscape=v=>String(v??'').replace(/\\/g,'\\\\').replace(/\r?\n/g,'\\n').replace(/;/g,'\\;').replace(/,/g,'\\,');
  function foldLine(line){const parts=[];let segment='',size=0;for(const character of line){const bytes=new TextEncoder().encode(character).length;if(size+bytes>74){parts.push(segment);segment=' ';size=1;}segment+=character;size+=bytes;}parts.push(segment);return parts.join('\r\n');}
  function sourceDescription(e){return (e.sources||[]).map(s=>(s.name||'Source')+(s.published?' (published/updated '+s.published+')':'')+': '+s.url);}
  $('export-ics').addEventListener('click',()=>{const selected=selectedEvents();if(!selected.length)return;const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Auto Strike Watch//Worldwide Calendar//EN','CALSCALE:GREGORIAN','METHOD:PUBLISH','X-WR-CALNAME:Auto Strike Watch — snapshot '+data.asOf],stamp=new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z');
    selected.forEach(e=>{const end=dateObject(e.endDate||e.date);end.setUTCDate(end.getUTCDate()+1);const s=stateOf(e),description=[typeNames[e.category],stateNames[s],e.status,e.summary,e.impact,e.time?'Published time: '+e.time:'','Last checked: '+(e.lastChecked||data.asOf),'Snapshot only. No subscription to later changes. All-day placement does not establish duration or production loss.',...sourceDescription(e)].filter(Boolean).join('\n\n');const status=['cancelled','suspended'].includes(s)?'CANCELLED':(['risk','postponed','past','unverified'].includes(s)||e.status==='Conditional deadline'?'TENTATIVE':'CONFIRMED');lines.push('BEGIN:VEVENT','UID:'+icsEscape(e.id)+'@auto-strike-watch.local','DTSTAMP:'+stamp,'SEQUENCE:'+(Number(data.revision)||0),'DTSTART;VALUE=DATE:'+e.date.replaceAll('-',''),'DTEND;VALUE=DATE:'+isoDate(end).replaceAll('-',''),'SUMMARY:'+icsEscape('['+stateNames[s]+'] '+e.title),'DESCRIPTION:'+icsEscape(description),'LOCATION:'+icsEscape([e.site,e.country].filter(Boolean).join(', ')),'TRANSP:TRANSPARENT','STATUS:'+status);if(e.sources?.[0]?.url)lines.push('URL:'+e.sources[0].url);lines.push('END:VEVENT');});
    lines.push('END:VCALENDAR');download('auto-strike-watch-'+data.asOf+'.ics',lines.map(foldLine).join('\r\n')+'\r\n','text/calendar;charset=utf-8');toast('Filtered calendar snapshot downloaded. Future changes are not subscribed.');});
  $('export-csv').addEventListener('click',()=>{const selected=selectedEvents();if(!selected.length)return;const columns=['Start date','End date','Entry type','State','Title','Company','Region','Country','Site','Relevance','Scope','Status detail','Summary','Impact / uncertainty','Published time','Last checked','FWS decision','FWS rationale','Sources with dates','Snapshot date','Revision'];const safe=value=>{let s=String(value??'');if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};const rows=[columns,...selected.map(e=>[e.date,e.endDate||'',typeNames[e.category],stateNames[stateOf(e)],e.title,e.company,regionFor(e),e.country,e.site,relevanceNames[e.relevance],e.scope,e.status,e.summary,e.impact,e.time,e.lastChecked||data.asOf,core.names[core.screening(e,currentDay()).decision],core.screening(e,currentDay()).reason,sourceDescription(e).join(' | '),data.asOf,data.revision])];download('auto-strike-watch-'+data.asOf+'.csv','\uFEFF'+rows.map(row=>row.map(safe).join(',')).join('\r\n'),'text/csv;charset=utf-8');toast('Filtered CSV downloaded with status, source dates and last-checked dates.');});
  applyData(window.STRIKE_DATA||{events:[],watchlist:[]});loadMap();refresh();setInterval(()=>{if(!document.hidden)refresh();},5*60*1000);document.addEventListener('visibilitychange',()=>{if(document.hidden)pauseTimeline();else refresh();});
})();

