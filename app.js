{
/* 網站內容由老闆在 admin.html 修改，存在 Supabase；讀不到時保留 HTML 裡原本的文字 */
const SB_URL='https://cavzwrzvhcjfqphbcxst.supabase.co';
const SB_KEY='sb_publishable_HJwzzJiv0mBmsf9vwZ9UPQ_9lQTfaF8';
const PUB=SB_URL+'/storage/v1/object/public/branding/';
const WD='日一二三四五六';
const ORD=[1,2,3,4,5,6,0];
const DEF_HOURS=[0,1,2,3,4,5,6].map(d=>({closed:d===1,open:'10:00',close:'20:00'}));

const str=v=>typeof v==='string'?v:'';
const get=(o,p)=>p.split('.').reduce((a,k)=>a==null?undefined:a[k],o);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const isUrl=u=>typeof u==='string'&&/^https?:\/\/[^\s<>"']+$/i.test(u);
const mins=s=>{const m=/^(\d{1,2}):(\d{2})$/.exec(s||'');return m?(+m[1])*60+(+m[2]):null};
const okDay=d=>d&&typeof d==='object'&&(d.closed===true||(mins(d.open)!=null&&mins(d.close)!=null));
const hoursOf=c=>Array.isArray(c&&c.hours)&&c.hours.length===7&&c.hours.every(okDay)?c.hours:DEF_HOURS;

/* 營業時間相關的文字 */
const dayList=idx=>{
  const pos=idx.map(i=>ORD.indexOf(i)).sort((a,b)=>a-b);
  if(pos.length===7)return '每天';
  const run=pos.length>2&&pos[pos.length-1]-pos[0]===pos.length-1;
  return run?`週${WD[ORD[pos[0]]]}至週${WD[ORD[pos[pos.length-1]]]}`:'週'+pos.map(p=>WD[ORD[p]]).join('、');
};
const derive=c=>{
  const H=hoursOf(c),open=[],closed=[];
  H.forEach((d,i)=>(d.closed?closed:open).push(i));
  const same=open.length&&open.every(i=>H[i].open===H[open[0]].open&&H[i].close===H[open[0]].close);
  const span=open.length?`${H[open[0]].open}–${H[open[0]].close}`:'';
  return{
    hoursText:!open.length?'暫停營業':same?span:'依日期不同',
    closedText:closed.length?(closed.length===7?'暫停營業':'每'+dayList(closed)):'全年無休',
    hoursSummary:!open.length?'暫停營業':same?`${dayList(open)} ${span}${closed.length?`・${dayList(closed)}公休`:''}`:'各天營業時間請見營業資訊頁'
  };
};
const status=H=>{
  const now=new Date(),d=now.getDay(),m=now.getHours()*60+now.getMinutes(),t=H[d];
  if(!t.closed&&m>=mins(t.open)&&m<mins(t.close))return{on:true,txt:`營業中・今天 ${t.close} 打烊`};
  if(!t.closed&&m<mins(t.open))return{on:false,txt:`今天 ${t.open} 開門`};
  for(let k=1;k<=7;k++){const n=H[(d+k)%7];if(!n.closed)return{on:false,txt:(t.closed?'今天公休・':'今日已打烊・')+(k===1?'明天':`週${WD[(d+k)%7]}`)+` ${n.open} 開門`}}
  return{on:false,txt:'暫停營業'};
};
const drawHours=c=>{
  const H=hoursOf(c),today=new Date().getDay(),st=status(H);
  const dot=document.getElementById('st-dot'),tx=document.getElementById('st-txt'),tb=document.getElementById('hours');
  if(dot)dot.classList.toggle('off',!st.on);
  if(tx)tx.textContent=st.txt;
  if(tb)tb.innerHTML=ORD.map(d=>`<tr class="${d===today?'now':''}"><td>星期${WD[d]}${d===today?'（今天）':''}</td><td>${H[d].closed?'公休':esc(H[d].open+'–'+H[d].close)}</td></tr>`).join('');
};

/* 菜單與特色 */
const drawMenu=menu=>{
  const chips=document.getElementById('m-chips'),grid=document.getElementById('m-grid');
  if(!chips||!grid||!Array.isArray(menu))return;
  const cats=menu.filter(c=>c&&str(c.name)&&Array.isArray(c.items));
  chips.innerHTML=cats.map((c,i)=>`<a href="#m-${i}">${esc(c.name)}</a>`).join('');
  grid.innerHTML=cats.map((c,i)=>`<div class="cat${c.feat?' feat':''}" id="m-${i}"><h3>${esc(c.name)}${str(c.note)?` <small>${esc(c.note)}</small>`:''}</h3>`+
    c.items.filter(it=>it&&str(it.name)).map(it=>{
      const p=Number(it.price);
      return `<div class="it"><span>${esc(it.name)}${it.isNew?'<i class="new">新品</i>':''}${str(it.note)?`<em>${esc(it.note)}</em>`:''}</span><b>${Number.isFinite(p)&&p>0?'$'+p:'時價'}</b></div>`;
    }).join('')+'</div>').join('');
};
const drawFeatures=list=>{
  const el=document.getElementById('features');
  if(!el||!Array.isArray(list))return;
  el.innerHTML=list.filter(f=>f&&(str(f.title)||str(f.text))).map(f=>`<div><b>${esc(f.title)}</b>${esc(f.text)}</div>`).join('');
};

/* 套用全部內容 */
const applyContent=c=>{
  if(!c||typeof c!=='object')return;
  const dv=derive(c);
  for(const el of document.querySelectorAll('[data-c]')){
    const k=el.dataset.c,v=k in dv?dv[k]:get(c,k);
    if(typeof v!=='string')continue;
    if(k==='notice'){el.textContent=v.trim();el.hidden=!v.trim();continue}
    if(k==='headline'){el.textContent='';v.split('\n').forEach((line,i)=>{if(i)el.append(document.createElement('br'));el.append(line)});continue}
    el.textContent=v;
  }
  for(const el of document.querySelectorAll('[data-c-href]')){
    const v=get(c,el.dataset.cHref);
    if(isUrl(v)){el.href=v;el.hidden=false}else if(typeof v==='string')el.hidden=true;
  }
  if(str(c.phone))for(const el of document.querySelectorAll('[data-c-tel]')){el.href='tel:'+c.phone.replace(/[^\d+]/g,'');el.textContent=el.dataset.cTel+c.phone}
  const q=str(c.mapQuery)||str(c.address);
  if(q)for(const el of document.querySelectorAll('[data-c-map]'))el.href='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(q);
  const badge=document.querySelector('[data-c-badge]');
  if(badge&&c.badge)badge.hidden=!['top','mid','bottom'].some(k=>str(c.badge[k]).trim());
  const deliv=document.getElementById('deliv');
  if(deliv&&('foodpanda' in c||'ubereats' in c)){
    const links=[['foodpanda','foodpanda'],['ubereats','Uber Eats']].filter(([k])=>isUrl(c[k]));
    deliv.hidden=!links.length;
    const p=deliv.querySelector('p');
    if(p&&links.length)p.innerHTML='也可以在 '+links.map(([k,n])=>`<a href="${esc(c[k])}" target="_blank" rel="noopener">${n}</a>`).join(' 和 ')+' 點。';
  }
  if(str(c.name)){
    const logo=document.querySelector('.nav .logo');
    if(logo&&!logo.querySelector('img'))logo.textContent=c.name;
    if(logo)logo.dataset.txt=c.name;
    document.title=document.title.replace(/(｜|^)[^｜]*$/,(m,sep)=>sep+c.name);
  }
  drawMenu(c.menu);
  drawFeatures(c.features);
  drawHours(c);
};

/* 招牌圖：換掉左上角店名和首頁插畫 */
const safeImg=u=>typeof u==='string'&&u.startsWith(PUB)?u:null;
const applyBrand=b=>{
  const logo=document.querySelector('.nav .logo'),art=document.querySelector('.hero .art');
  const lu=safeImg(b&&b.logo_url),hu=safeImg(b&&b.hero_url);
  if(logo){
    if(!logo.dataset.txt)logo.dataset.txt=logo.textContent;
    logo.textContent='';
    if(lu){const i=new Image();i.src=lu;i.alt=logo.dataset.txt;i.className='logo-img';logo.append(i)}
    else logo.textContent=logo.dataset.txt;
  }
  if(art){
    const svg=art.querySelector('svg');let ph=art.querySelector('.hero-img');
    if(hu){if(!ph){ph=new Image();ph.className='hero-img';art.prepend(ph)}ph.alt=(logo&&logo.dataset.txt)||'招牌';ph.src=hu;if(svg)svg.style.display='none'}
    else{if(ph)ph.remove();if(svg)svg.style.display=''}
  }
};

const applyAll=row=>{if(!row)return;try{applyContent(row.content)}catch(e){}applyBrand(row)};
drawHours({});
let cached=null;try{cached=JSON.parse(localStorage.getItem('lm-site'))}catch(e){}
if(cached)applyAll(cached);
fetch(SB_URL+'/rest/v1/site_settings?select=logo_url,hero_url,content&id=eq.1',{headers:{apikey:SB_KEY}})
  .then(r=>r.ok?r.json():null)
  .then(rows=>{const row=rows&&rows[0];if(!row)return;applyAll(row);try{localStorage.setItem('lm-site',JSON.stringify(row))}catch(e){}})
  .catch(()=>{});
}
