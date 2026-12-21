const el=s=>document.querySelector(s),box=el('main'),icon=el('svg');let timer,pulse;
function paint(db,m,limit){
 clearTimeout(timer);document.body.classList.toggle('muted',m);
 el('label').textContent=m?'RoomCurve · Muted':'RoomCurve';
 el('span').textContent=(db>0?'+':'')+String(db).replace('-','−');
 el('i').style.width=Math.max(0,Math.min(100,(db+60)*100/(limit+60)))+'%';
 box.getBoundingClientRect();box.classList.add('show');
 if(!matchMedia('(prefers-reduced-motion: reduce)').matches){pulse?.cancel();pulse=icon.animate([{transform:'scale(.97)'},{transform:'scale(1.09)'},{transform:'scale(1)'}],{duration:225,easing:'ease-out'})}
 timer=setTimeout(()=>box.classList.remove('show'),2780)
}
