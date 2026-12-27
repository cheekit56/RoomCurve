// Playback-only speaker PEQ. Keep it outside presets and calibration snapshots.
(function(root){
  'use strict';
  const dsp=root.CinemaDSP || require('./dsp.js');
  const valid=x=>x && x.on===true && x.type==='peaking' && Number.isFinite(x.f) && x.f>=20 && x.f<=20000 &&
    Number.isFinite(x.q) && x.q>=.2 && x.q<=20 && Number.isFinite(x.g) && Math.abs(x.g)<=12;
  const unique=filters=>new Set(filters.map(x=>[x.f,x.q,x.g].join('/'))).size===filters.length;
  function stored(bank,k){
    const filters=bank?.byChannel?.[k];
    return Array.isArray(filters) && filters.length<=16 && filters.every(valid) && unique(filters) ? filters : [];
  }
  const testing=e=>e.measuring||e.verPure||e.plain||e.testSig;
  function parse(text){
    if(typeof text!=='string')throw Error('PK');
    const rows=text.split(/\r?\n/).map(x=>x.trim()).filter(x=>x&&!x.startsWith('#'));
    if(!rows.length || rows.length>16)throw Error('1–16 PK');
    const filters=rows.map((line,i)=>{
      const m=/^PK\s+([\d.]+)\s+([\d.]+)\s+([+-]?[\d.]+)$/i.exec(line);
      if(m)return {type:'peaking',f:+m[1],q:+m[2],g:+m[3],on:true};
      if(!/^Filter\s*\d+\s*:\s*ON\s+P(?:K|EQ)\s+Fc\s*(?:\d+(?:[.,]\d+)?|\d{1,3}(?:,\d{3}\.\d+|\.\d{3},\d+))\s*k?Hz\s+Gain\s*[-+]?(?:\d+(?:[.,]\d+)?|[.,]\d+)\s*dB\s+Q\s*(?:\d+(?:[.,]\d+)?|[.,]\d+)$/i.test(line))throw Error('#'+(i+1));
      return dsp.parsePEQ(line).filters[0];
    });
    const bad=filters.findIndex(x=>!valid(x));
    if(bad>=0)throw Error('#'+(bad+1));
    if(!unique(filters))throw Error('Duplicate PK');
    return filters;
  }
  function apply(p,bank,channels,rate,engine={}){
    if(bank?.on!==true||testing(engine)||!Number.isFinite(rate))return {preset:p,margin:0};
    let margin=0;
    const ch=p.ch.map((c,k)=>{
      const filters=stored(bank,k);
      if(!channels.includes(k)||k===3||!filters.length||filters.some(x=>x.f>=rate*.49))return c;
      // Conservative extra reserve even when the room preset has auto margin off.
      margin=Math.max(margin,filters.reduce((s,x)=>s+Math.max(0,x.g),0));
      return {...c,peq:[...(c.peq||[]),...filters.map(x=>({...x}))]};
    });
    return {preset:{...p,ch},margin:Math.ceil(margin*10)/10};
  }
  if(typeof module==='object'&&module.exports){module.exports={parse,apply};return}
  root.RCSpeakerEQ={apply};
  if(typeof document==='undefined')return;
  const panel=document.querySelector('#speakerEq'), el=s=>panel.querySelector(s);
  const T=(en,it,de)=>({it,de})[root.RC_LANG]||en;
  const a=root.__app;
  if(!a||!panel)return;
  el('summary').textContent=T('Speaker EQ by hand · optional, off by default','EQ della cassa a mano · facoltativo, spento di serie','Lautsprecher-EQ von Hand · optional, ab Werk aus');
  function render(){
    if(!a.D||!panel.open)return;
    const bank=a.D.speakerEq||{}, active=a.chList().filter(k=>k!==3), fs=a.E.st?.output?.rate||48000;
    const button=(id,label)=>'<button type="button" class="sm" id="'+id+'">'+label+'</button>';
    el('section').innerHTML='<p>'+T('Playback only · All banks · Excluded from measurements','Solo ascolto · Tutti i banchi · Escluso dalle misure','Nur Wiedergabe · Alle Plätze · Nicht bei Messungen')+'</p>'+
      '<div class="seChannels">'+active.map(k=>'<button type="button" class="sm" data-se="'+k+'">'+a.LBL[k]+' · '+stored(bank,k).length+'</button>').join('')+'</div>'+
      '<div class="seBody"><div><label for="seText">PK &nbsp; Hz &nbsp; Q &nbsp; dB &nbsp; / &nbsp; Equalizer APO</label>'+
      '<textarea id="seText" rows="6" spellcheck="false" placeholder="PK 1000 1.4 -2"></textarea></div>'+
      '<div><span id="seInfo" role="status"></span><div id="seGraph"></div></div></div>'+
      '<div class="seControls">'+button('seApply',T('Replace selected','Sostituisci selezione','Auswahl ersetzen'))+button('seClear',T('Clear selected','Cancella selezione','Auswahl löschen'))+
      '<label><input type="checkbox" id="seOn"> '+T('Enable speaker EQ','Attiva EQ casse','Lautsprecher-EQ aktivieren')+'</label></div>'+
      '<small>'+T('First selection loads its filters. Select more channels to copy. Replace to save. Not part of the measurements or of exported files. Avoid duplicating room filters: they would be corrected twice.','Per una correzione pubblicata della tua cassa: incolla le righe PK, scegli i canali, premi «Sostituisci selezione» e poi attivala. Vale per tutti i banchi e non entra nelle misure né nei file esportati. Non mettere qui quello che la calibrazione corregge già: verrebbe corretto due volte.','Erste Auswahl lädt Filter. Weitere Kanäle zum Kopieren wählen. Vor Aktivierung speichern. Nicht in Messungen und exportierten Dateien enthalten. Raumfilter nicht doppelt eintragen.')+'</small>';
    const box=el('#seText'), info=el('#seInfo'), graph=el('#seGraph'), on=el('#seOn');
    let selected=new Set(), filters=null;
    on.checked=bank.on===true;
    function preview(){
      filters=null;graph.replaceChildren();
      try{
        if(!box.value.trim()){info.textContent='20–20,000 Hz · Q 0.2–20 · ±12 dB';return}
        const read=parse(box.value);
        if(read.some(x=>x.f>=fs*.49))throw Error('Nyquist');
        const freq=Array.from({length:401},(_,i)=>20*1000**(i/400)), db=dsp.peqResponse(read,freq,fs);
        const limit=Math.ceil(Math.max(3,...db.map(Math.abs))), path=db.map((x,i)=>i+','+(60-55*x/limit)).join(' ');
        info.textContent=read.length+' PK · '+T('Extra reserve','Margine extra','Zusatzreserve')+' '+(Math.ceil(read.reduce((s,x)=>s+Math.max(0,x.g),0)*10)/10)+' dB';
        graph.innerHTML='<svg viewBox="-42 0 444 120" aria-hidden="true"><g fill="var(--mu)" font-size="10"><text x="-40" y="10">+'+limit+' dB</text><text x="-40" y="64">0</text><text x="-40" y="118">−'+limit+'</text></g><path d="M0 60H400 M133 0V120 M267 0V120" stroke="var(--ln)"/><polyline points="'+path+'" fill="none" stroke="var(--ad)" stroke-width="2.5"/></svg><div><span>20 Hz</span><span>200</span><span>2k</span><span>20k</span></div>';
        filters=read;
      }catch(err){info.textContent=T('Check input','Controlla','Prüfen')+' '+err.message}
      finally{el('#seApply').disabled=!filters||!selected.size;el('#seClear').disabled=!selected.size}
    }
    for(const btn of panel.querySelectorAll('[data-se]'))btn.onclick=()=>{
      const k=+btn.dataset.se;
      if(selected.has(k))selected.delete(k);
      else{
        if(!selected.size)box.value=stored(a.D.speakerEq,k).map(x=>'PK '+x.f+' '+x.q+' '+x.g).join('\n');
        selected.add(k);
      }
      btn.setAttribute('aria-pressed',selected.has(k));preview();
    };
    async function commit(mode){
      if(testing(a.E)||a.trial||a.D.calib?.busy){a.toast(T('Finish the measurement or trial first','Termina prima la misura o la prova','Bitte zuerst die Messung oder Vorschau beenden'));render();return}
      const next={on:on.checked,byChannel:{...a.D.speakerEq?.byChannel}};
      if(mode==='set'&&!filters)return;
      if(mode!=='enable')for(const k of selected){
        if(mode==='clear')delete next.byChannel[k];
        else next.byChannel[k]=filters.map(x=>({...x}));
      }
      a.D.speakerEq=next;a.save();await a.applyDSP();a.applyVol();
      if(mode==='enable')return;
      for(const btn of panel.querySelectorAll('[data-se]')){
        const k=+btn.dataset.se;
        btn.textContent=a.LBL[k]+' · '+stored(next,k).length;
      }
      if(mode==='clear')box.value='';
      preview();
    }
    box.oninput=preview;on.onchange=()=>commit('enable');
    el('#seApply').onclick=()=>commit('set');el('#seClear').onclick=()=>commit('clear');
    el('[data-se]')?.click();
  }
  panel.ontoggle=render;
})(typeof window==='undefined'?globalThis:window);
