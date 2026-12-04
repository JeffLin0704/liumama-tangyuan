{
const $=id=>document.getElementById(id);
const WD='日一二三四五六';
const now=new Date();

/* 營業狀態：10:00–20:00，週一公休 */
const OPEN=[[10,20],null,[10,20],[10,20],[10,20],[10,20],[10,20]];
const h=now.getHours()+now.getMinutes()/60,t=OPEN[now.getDay()];
const isOpen=t&&h>=t[0]&&h<t[1];
if($('st-dot'))$('st-dot').classList.toggle('off',!isOpen);
const nextTxt=OPEN[(now.getDay()+1)%7]?'明天 10:00 開門':'週二 10:00 開門';
if($('st-txt'))$('st-txt').textContent=isOpen?`營業中・今天 ${t[1]}:00 打烊`:t&&h<t[0]?`今天 ${t[0]}:00 開門`:(t?'今日已打烊・':'今天公休・')+nextTxt;
if($('hours'))$('hours').innerHTML=[1,2,3,4,5,6,0].map(d=>`<tr class="${d===now.getDay()?'now':''}"><td>星期${WD[d]}${d===now.getDay()?'（今天）':''}</td><td>${OPEN[d]?'10:00–20:00':'公休'}</td></tr>`).join('');


/* 招牌圖：老闆在 admin.html 上傳後，這裡讀出來換掉左上角店名和首頁插畫 */
const SB_URL='https://cavzwrzvhcjfqphbcxst.supabase.co';
const SB_KEY='sb_publishable_HJwzzJiv0mBmsf9vwZ9UPQ_9lQTfaF8';
const safeUrl=u=>typeof u==='string'&&u.startsWith(SB_URL+'/storage/v1/object/public/branding/')?u:null;
const applyBrand=b=>{
  const logo=document.querySelector('.nav .logo'),art=document.querySelector('.hero .art');
  const lu=safeUrl(b&&b.logo_url),hu=safeUrl(b&&b.hero_url);
  if(logo){
    if(!logo.dataset.txt)logo.dataset.txt=logo.textContent;
    logo.textContent='';
    if(lu){const i=new Image();i.src=lu;i.alt=logo.dataset.txt;i.className='logo-img';logo.append(i)}
    else logo.textContent=logo.dataset.txt;
  }
  if(art){
    const svg=art.querySelector('svg');let ph=art.querySelector('.hero-img');
    if(hu){if(!ph){ph=new Image();ph.className='hero-img';ph.alt='劉媽媽手工大湯圓招牌';art.prepend(ph)}ph.src=hu;if(svg)svg.style.display='none'}
    else{if(ph)ph.remove();if(svg)svg.style.display=''}
  }
};
let cached=null;try{cached=JSON.parse(localStorage.getItem('lm-brand'))}catch(e){}
if(cached)applyBrand(cached);
fetch(SB_URL+'/rest/v1/site_settings?select=logo_url,hero_url&id=eq.1',{headers:{apikey:SB_KEY}})
  .then(r=>r.ok?r.json():null)
  .then(rows=>{const b=rows&&rows[0];if(!b)return;applyBrand(b);try{localStorage.setItem('lm-brand',JSON.stringify(b))}catch(e){}})
  .catch(()=>{});
}
