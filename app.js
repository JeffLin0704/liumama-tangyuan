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

}
