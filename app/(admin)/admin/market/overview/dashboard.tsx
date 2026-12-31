import React from 'react';
import {groups,snapshot,queue,display,delta,periods,referencePhotos,bucketLabel,type Period,type Report,type Window,type Shoe,type TrendKey,type TrendBucket,type Traffic} from '@/lib/market/owner-dashboard';

function Change({name,value,prior}:{name:string;value:number|null|undefined;prior:number|null|undefined}) {
 const d=delta(name,value,prior);
 return <span className={'gm-change '+d.direction}>{d.direction==='up'?'↑ ':d.direction==='down'?'↓ ':''}{d.label}{d.absolute&&name!=='conversion'?' · '+d.absolute:''}</span>;
}
function Photo({name,fixture,url}:{name:string;fixture:boolean;url?:string}){
 const photo=fixture?referencePhotos[name]:url?{url,alt:name+" listing cover"}:undefined;
 return <div className="gm-thumb"><span role="img" aria-hidden={!!photo} aria-label="No verified listing photo">{name?.split(' ')[0]?.slice(0,2).toUpperCase()||'—'}</span>{photo&&<img src={photo.url} alt={photo.alt} width="76" height="64" loading="lazy"/>}</div>;
}
function Ranking({title,rows,subtitle,fixture}:{title:string;rows:Shoe[]|null;subtitle:string;fixture:boolean}) {
 return <section className="gm-ranking"><div className="gm-section-head"><h3>{title}</h3><p>{subtitle}</p></div>
 {rows===null?<p className="gm-empty">Unavailable</p>:!rows.length?<p className="gm-empty">No matching activity.</p>:<ol className="gm-rank">{rows.map((r,i)=><li key={i}><span className="gm-rank-number">{String(i+1).padStart(2,'0')}</span><Photo name={r.name} fixture={fixture} url={r.photo}/><div className="gm-shoe-info"><strong>{r.name||'Unspecified model'}</strong><small>{[r.size && 'Size '+r.size,r.segment].filter(Boolean).join(' · ')}</small>{fixture&&referencePhotos[r.name]&&<small className="gm-reference">Reference photo · sample metrics</small>}{r.cash!==undefined&&<small>Cash {r.cash} · Trade {r.trade} · Both {r.both}</small>}</div><b>{r.value.toLocaleString('en-US')}</b></li>)}</ol>}
 </section>;
}
const charts:{key:TrendKey;title:string;description:string}[]=[
 {key:'gmv',title:'GMV',description:'Paid item value, not revenue'},
 {key:'fees',title:'Fees',description:'Gross recorded selling fees, not reconciled revenue'},
 {key:'orders',title:'Orders',description:'Cash orders created, including cash-and-trade'},
 {key:'offers',title:'Offers',description:'Cash, trade and cash-and-trade offers'},
 {key:'messages',title:'Messages',description:'Market-thread messages by timestamp'}];
const shortLabel=(b:TrendBucket,p:Period)=>bucketLabel(b,p).replace(/\s(?:EST|EDT)$/,'');
function Series({keyName,description,report,period}:{keyName:TrendKey;description:string;report:Report|null;period:Period}){
 const current=report?.trend?.current??[],prior=report?.trend?.previous??[];
 const n=Math.max(current.length,prior.length),money=keyName==='gmv'||keyName==='fees';
 const cumulative=(rows:TrendBucket[])=>{let sum=0,known=true;return rows.map(b=>{if(b[keyName]==null)known=false;else sum+=b[keyName]!;return known?sum:null})};
 const c=cumulative(current),p=cumulative(prior);
 const unit=money?100:1;
 const step=Math.max(unit,Math.ceil(Math.max(unit,...c.map(v=>v??0),...p.map(v=>v??0))/4/unit)*unit),max=step*4;
 const width=720,height=225, x=(i:number)=>i/Math.max(1,n)*width,y=(v:number)=>height-v/max*height;
 const line=(values:(number|null)[])=>{let out='M 0 '+height;for(let i=0;i<values.length;i++){const v=values[i];if(v==null)break;out+=' L '+x(i+1)+' '+y(v)}return out};
 const valid=c.filter(v=>v!==null).length;
 const tick=(v:number)=>money?'$'+(v/100).toLocaleString('en-US'):v.toLocaleString('en-US');
 return <div className="gm-series" data-series={keyName}>
 <div className="gm-chart-summary"><div><strong>{display(keyName,report?.current[keyName])}</strong><Change name={keyName} value={report?.current[keyName]} prior={report?.previous[keyName]}/></div><small>{description} · cumulative</small></div>
 {!n||(!c.some(v=>v!==null)&&!p.some(v=>v!==null))?<p className="gm-empty">Trend data unavailable.</p>:<><div className="gm-area"><div className="gm-y-axis" aria-hidden="true">{[4,3,2,1,0].map(i=><span key={i}>{tick(i*step)}</span>)}</div><div className="gm-graph"><div className="gm-plot">
 <svg viewBox={'0 0 '+width+' '+height} preserveAspectRatio="none" aria-label="Cumulative current and comparable prior values" role="img">
 <defs><linearGradient id={'fill-'+keyName} x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#d9b675" stopOpacity=".32"/><stop offset="100%" stopColor="#d9b675" stopOpacity=".015"/></linearGradient></defs>
 {[0,1,2,3,4].map(i=><line key={i} x1="0" x2={width} y1={i*height/4} y2={i*height/4} stroke="#2a2926" strokeWidth="1" vectorEffect="non-scaling-stroke"/>)}
 {!!valid&&<path d={line(c)+' L '+x(valid)+' '+height+' Z'} fill={'url(#fill-'+keyName+')'}/>}
 {p.some(v=>v!==null)&&<path d={line(p)} stroke="#8b8a85" strokeWidth="1.65" strokeDasharray="5 5" fill="none" vectorEffect="non-scaling-stroke"/>}
 {!!valid&&<path d={line(c)} fill="none" stroke="#e4bf7c" strokeWidth="2.6" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>}
 </svg>
 <div className="gm-plot-hit" style={{gridTemplateColumns:'repeat('+n+',minmax(0,1fr))'}}>{Array.from({length:n},(_,i)=><button type="button" className="gm-point" key={i} aria-label={(current[i]?shortLabel(current[i],period):'Outside current')+' cumulative '+display(keyName,c[i])+'; prior '+display(keyName,p[i])}><span className={'gm-tooltip '+(i<n/2?'left':'right')}>{current[i]?shortLabel(current[i],period):'Outside current'}<br/>Current {display(keyName,c[i])}<br/>Prior {display(keyName,p[i])}</span></button>)}</div>
 </div><div className="gm-x-axis" aria-hidden="true">{[...new Set([0,Math.floor((n-1)/2),n-1])].map(i=><span key={i}>{(current[i]||prior[i])?shortLabel(current[i]||prior[i],period):''}</span>)}</div></div></div>
 <details className="gm-values"><summary>View exact values and dates</summary><div className="gm-value-table"><table><thead><tr><th>Current</th><th>Total</th><th>Prior</th><th>Total</th></tr></thead><tbody>{Array.from({length:n},(_,i)=><tr key={i}><td>{current[i]?shortLabel(current[i],period):'—'}</td><td>{display(keyName,c[i])}</td><td>{prior[i]?shortLabel(prior[i],period):'—'}</td><td>{display(keyName,p[i])}</td></tr>)}</tbody></table></div></details></>}
 </div>;
}
function MarketChart({report,period}:{report:Report|null;period:Period}){
 return <section className="gm-chart" aria-label="Performance trends"><div className="gm-section-head"><h2>Performance trends</h2><p>{period==='day'?'Hourly':'24-hour'} cohorts · Eastern time</p></div><fieldset className="gm-chart-switch"><legend className="gm-sr">Choose trend</legend>{charts.map(c=><React.Fragment key={c.key}><input type="radio" name="market-trend" id={'trend-'+c.key} value={c.key} defaultChecked={c.key==='gmv'}/><label htmlFor={'trend-'+c.key}>{c.title}</label></React.Fragment>)}
 <div className="gm-legend"><span><i/> Current</span><span><i/> Comparable prior</span></div>
 {charts.map(c=><Series key={c.key} keyName={c.key} description={c.description} report={report} period={period}/>)}</fieldset></section>;
}
function Activity({report,period}:{report:Report|null;period:Period}){
 const rows=(report?.trend?.current??[]).filter(b=>['orders','offers','messages','gmv'].some(k=>(b[k as TrendKey]??0)>0)).slice().reverse();
 const list=(items:TrendBucket[])=>items.map(b=><li key={b.start}><span className="gm-timeline-dot"/><div><time dateTime={b.start}>{shortLabel(b,period)}</time><div className="gm-activity-title">{[b.offers?b.offers+' '+(b.offers===1?'offer':'offers'):null,b.orders?b.orders+' '+(b.orders===1?'order':'orders'):null,b.messages?b.messages+' '+(b.messages===1?'message':'messages'):null].filter(Boolean).join(' · ')||'Paid order cohort'}</div><small>{b.gmv?display('gmv',b.gmv)+' paid item value':'No recorded paid item value in bucket'}</small></div></li>);
 return <section className="gm-activity"><div className="gm-section-head"><div><span className="gm-eyebrow">Chronological activity</span><h2>Market tape</h2></div><p>{period==='day'?'Hourly':'Daily'} aggregates, newest first</p></div>{!report?.trend||report.trend.current.every(b=>b.orders==null&&b.offers==null&&b.messages==null&&b.gmv==null)?<p className="gm-empty">Activity history unavailable.</p>:!rows.length?<p className="gm-empty">No matching activity in this period.</p>:<><ol className="gm-timeline">{list(rows.slice(0,5))}</ol>{rows.length>5&&<details><summary>Earlier activity ({rows.length-5})</summary><ol className="gm-timeline">{list(rows.slice(5))}</ol></details>}</>}<div className="gm-tape-foot"><span>Orders are creations, not completed sales.</span><b>{display('messages',report?.current.messages)} messages</b></div></section>;
}
function Matrix({report,fixture}:{report:Report|null;fixture:boolean}){
 const supply=report?.supply??[], demand=report?.demand??[];
 const names=[...new Set([...demand,...supply].map(r=>r.name))];
 const sizes=[...new Set([...demand,...supply].map(r=>r.size||'Unspecified / multiple'))].sort((a,b)=>Number(a)-Number(b)||a.localeCompare(b));
 const value=(rows:Shoe[],name:string,size:string)=>rows.find(r=>r.name===name&&(r.size||'Unspecified / multiple')===size)?.value;
 return <section className="gm-matrix"><div className="gm-section-head"><h3>Model × size</h3><p>Offers in period / available listing-size combinations now. Top reported rows only; — is unreported.</p></div>{!report||(report.supply===null&&report.demand===null)?<p className="gm-empty">Unavailable</p>:!names.length?<p className="gm-empty">No matching activity.</p>:<div className="gm-matrix-scroll"><table><thead><tr><th>Model</th>{sizes.map(s=><th key={s}>{s==='Unspecified / multiple'?'Multiple / ?':s}</th>)}</tr></thead><tbody>{names.map(name=><tr key={name}><th scope="row"><div className="gm-matrix-name"><Photo name={name} fixture={fixture} url={[...demand,...supply].find(r=>r.name===name)?.photo}/><span>{name}</span></div></th>{sizes.map(size=>{const d=value(demand,name,size),s=value(supply,name,size);return <td key={size} className={d?'gm-demand-cell':''} aria-label={'Offers '+(d??'unreported')+', available '+(s??'unreported')}><strong>{d??'—'}</strong><span> / {s??'—'}</span></td>})}</tr>)}</tbody></table></div>}</section>;
}
function TrafficPanel({traffic}:{traffic?:Traffic}) {
 const c=traffic?.current,p=traffic?.prior;
 return <section className="gm-intelligence gm-traffic" aria-label="Visitor analytics">
 <div className="gm-section-head"><h2>US traffic</h2><p>Vercel Web Analytics · LevelUp production project</p><a className="gm-link" href="https://vercel.com/matthickey-gyaanais-projects/levelup/analytics" target="_blank" rel="noreferrer">Vercel Analytics ↗</a></div>
 <p className="gm-traffic-date">{c?.label??'Unavailable'} · Prior: {p?.label??'Unavailable'}</p>
 <div className="gm-traffic-scopes">{(['site','market','detail'] as const).map((scope,i)=><div className="gm-traffic-scope" key={scope}><h3>{['Entire site','Market routes','Listing detail routes'][i]}</h3><div>{(['visitors','pageviews'] as const).map(key=><div key={key}><small>{key==='visitors'?'Unique visitors':'Pageviews'}</small><strong data-traffic={scope+'-'+key}>{display(key,c?.[scope]?.[key])}</strong><Change name={key} value={c?.[scope]?.[key]} prior={p?.[scope]?.[key]}/></div>)}</div></div>)}</div>
 <p className="gm-traffic-date">Through the last complete hour, Eastern time. Vercel may report with a delay. Visitors are deduplicated within each scope, not across rows. Detail-route totals can include older listings; individual rows show current public listings only.</p>
 {!!(c?.issues.length||p?.issues.length)&&<p className="gm-empty" role="status">{[...(c?.issues??[]).map(x=>'Current '+x),...(p?.issues??[]).map(x=>'Prior '+x)].join(' · ')}</p>}
 <div className="gm-section-head"><h3>Traffic by public listing</h3><p>Ranked by visitors in the selected period.</p></div>
 {traffic?.partial&&<p className="gm-empty">Vercel grouped overflow into Others or reached the result limit. Unreported paths are unavailable rather than zero.</p>}
 {traffic?.rows==null?<p className="gm-empty">Listing analytics unavailable.</p>:!traffic.rows.length?<p className="gm-empty">No current public listings.</p>:<div className="gm-traffic-list"><div className="gm-traffic-row gm-traffic-heading"><span>Listing</span><span>Visitors</span><span>Pageviews</span></div>
 {traffic.rows.map(r=><div className="gm-traffic-row" key={r.id}><a className="gm-traffic-shoe" href={'/market/listing/'+r.id}><Photo name={r.title} fixture={false} url={r.photo}/><span><strong>{r.title}</strong><small>{r.size?'Size '+r.size:'Size unavailable'}</small></span></a>{(['visitors','pageviews'] as const).map(k=><div key={k}><strong>{display(k,r.current?.[k])}</strong><Change name={k} value={r.current?.[k]} prior={r.prior?.[k]}/></div>)}</div>)}</div>}
 </section>;
}
export function OwnerDashboard({report,w,period,mode='private',error=false,traffic}:{report:Report|null;traffic?:Traffic;w:Window;period:Period;mode?:'private'|'fixture';error?:boolean}) {
 const fixture=mode==='fixture',cur=report?.current,prev=report?.previous,inv=report?.inventory;
 const metric=(key:string,label:string,definition:string,large=false)=><div className={'gm-metric '+(large?'gm-major':'')} key={key}><span className="gm-label">{label}</span><strong data-metric={key}>{display(key,cur?.[key])}</strong><Change name={key} value={cur?.[key]} prior={prev?.[key]}/><small>{definition}</small></div>;
 const founder=inv?.founder,community=inv?.community,total=(founder??0)+(community??0);
 return <main className="gm-dashboard" data-period={period}><header className="gm-header"><div className="gm-brand"><span className="gm-mark" aria-hidden="true">G</span><div><span>GUILD MARKET</span><small>Owner workspace</small></div></div>{!fixture&&<a className="gm-link" href="/admin/market">Operations ↗</a>}{fixture&&<span className="gm-fixture">Private preview · synthetic data</span>}</header>
 <div className="gm-toolbar"><div><h1>Market overview</h1><div className="gm-date" aria-live="polite"><strong>{w.label}</strong><small>Prior: {w.previousLabel}</small></div></div><nav aria-label="Reporting periods">{periods.map(p=><a key={p} aria-current={p===period?'page':undefined} data-period-link={p} href={fixture?'/?period='+p:'/admin/market?view=overview&period='+p}>{p==='day'?'Today':p==='week'?'Week':'Month'}</a>)}</nav></div>
 {fixture&&<p className="gm-notice">Synthetic sample data only. Not production metrics. Shoe images are genuine references, not sample listing records.</p>}
 {error&&<p role="alert" className="gm-notice">Metrics unavailable. No figures were substituted.</p>}
 <div className="gm-scoreline">{metric('gmv','Paid GMV','Item value, not revenue',true)}{metric('fees','Recorded Guild fees','Gross fee proxy',true)}<div className="gm-metric gm-revenue"><span className="gm-label">Actual Guild revenue</span><strong>—</strong><small>Not reconciled</small><small>Net contribution unavailable</small></div>{metric('offers','Offers','Created in period')}{metric('conversion','Acceptance rate','Accepted / offers')}{metric('buyers','Active buyers','Distinct accounts')}{metric('sellers','Active sellers','Distinct accounts')}</div>
 {!fixture&&<TrafficPanel traffic={traffic}/>}
 <div className="gm-cockpit"><Activity report={report} period={period}/><MarketChart report={report} period={period}/></div>
 <div className="gm-operations"><section className="gm-inventory"><div className="gm-section-head"><h2>Inventory ownership</h2><p>Public listings now</p></div><div className="gm-inventory-total"><strong>{display('listings',inv?.listings)}</strong><span>active listings</span></div>{!report?.founderConfigured?<p className="gm-empty">Matt’s inventory is unclassified until verified founder IDs are configured.</p>:<><div className="gm-split"><div style={{width:total?(founder??0)/total*100+'%':'0%'}}/><div style={{width:total?(community??0)/total*100+'%':'0%'}}/></div><div className="gm-owner-split"><div><span><i/> Matt</span><strong>{display('founder',founder)}</strong><small>{display('offers',cur?.founderOffers)} offers in period</small></div><div><span><i/> Other sellers</span><strong>{display('community',community)}</strong><small>{display('offers',cur?.communityOffers)} offers in period</small></div></div></>}<div className="gm-stock"><span><b>{display('buy',inv?.buy)}</b> buy now</span><span><b>{display('swap',inv?.swap)}</b> trade</span><span><b>{display('offerable',inv?.offerable)}</b> offers</span></div></section>
 <section className="gm-queue"><div className="gm-section-head"><h2>Needs attention</h2><p>Current status · review in operations</p></div><ul>{queue.map(([k,l,d])=><li key={k}><a href={fixture?'#definitions':'/admin/market'}><span><strong>{l}</strong><small>{d}</small></span><b className={report?.attention[k]?'gm-warning':''}>{display(k,report?.attention[k])}</b>{!fixture&&<span aria-hidden="true">›</span>}</a></li>)}</ul></section></div>
 <section className="gm-intelligence"><div className="gm-section-head"><h2>Market intelligence</h2><p>{fixture?'Photography is reference-only in this preview. Views and follows are snapshots, not period history.':'Actual listing covers where available. Guild view counts are unavailable until verified measurement is restored. Vercel traffic is separate. Current follows are snapshots.'}</p></div><div className="gm-rank-grid"><Ranking title="Most viewed shoes" rows={report?.topViewed??null} subtitle="Guild view measurement unavailable" fixture={fixture}/><Ranking title="Most followed shoes" rows={report?.topFollowed??null} subtitle="Current saved relationships" fixture={fixture}/><Ranking title="Most offers by shoe" rows={report?.topOffers??null} subtitle="Offers created in selected period" fixture={fixture}/></div><Matrix report={report} fixture={fixture}/></section>
 <section className="gm-breakdown"><details><summary>Full reporting breakdown</summary>{groups.map(g=><section key={g.title}><h3>{g.title}</h3><dl>{g.items.map(([k,l,d])=><div key={k}><dt>{l}<small>{d}</small></dt><dd>{display(k,cur?.[k])}<Change name={k} value={cur?.[k]} prior={prev?.[k]}/></dd></div>)}</dl></section>)}<section><h3>Inventory snapshot</h3><dl>{snapshot.map(([k,l,d])=><div key={k}><dt>{l}<small>{d}</small></dt><dd>{display(k,inv?.[k])}</dd></div>)}</dl></section></details></section>
 <footer id="definitions"><details><summary>Measurement notes & limitations</summary><p>Day starts at Eastern midnight; weeks start Monday; months start the first. Prior periods compare elapsed time, capped at prior period end. Current status is not an event ledger. Historical internal listing view counts, new buyer/seller history, session funnels, true response rates and actual revenue/net contribution are not currently proven. Offer acceptance is not payment; cash trades can also have an order. Dashes mean missing, not zero. No growth percentage when prior is zero. {fixture?'Reference photos are illustrative. Preview queue links are explanatory only.':'Other sellers means all accounts except the verified Matt account; not a verified independent-seller count.'}</p></details></footer>
 </main>;
}
