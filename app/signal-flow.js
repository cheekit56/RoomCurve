// Logical peaks before port clipping. No playback or configuration commands.
(function () {
  'use strict';
  const labels = ['L','R','C','LFE','Ls','Rs','Lb','Rb','Sub 2','Sub 3','Sub 4','Sub 5','Sub 6'];
  function routes(map, peaks) {
    if (!Array.isArray(map)) return [];
    return map.map((k, i) => {
      const valid = Number.isInteger(k) && k >= 0 && k < labels.length;
      const x = valid ? peaks?.[k] : null;
      return { port:i+1, name:valid ? labels[k] : '—', duplicate:valid && map.indexOf(k)!==i,
        db:Number.isFinite(x) && x >= 0 ? 20*Math.log10(x) : null };
    });
  }
  // Hold the maximum until reset. Do not relatch cached packets after route changes.
  function meterState() {
    let last, key, age=-Infinity, hold=[];
    function reset(packet) { last=packet; age=-Infinity; hold=[] }
    function update(map, route, packet, now) {
      if (route!==key) { reset(last); key=route }
      if (packet!==last) { last=packet; age=now }
      const fresh=packet && now-age<1600 ? packet : null;
      const rows=routes(map, fresh?.flowPeaks ?? fresh?.outp);
      rows.forEach(({db},i)=>{ hold[i]=db===null ? null : Math.max(hold[i]??-Infinity,db) });
      return {rows,hold,fresh};
    }
    return {reset,update};
  }
  if (typeof module === 'object' && module.exports) { module.exports = Object.assign(routes,{meterState}); return }
  if (typeof document==='undefined') return;
  const panel = document.getElementById('signalFlow');
  if (!panel) return;
  const box = panel.querySelector('section'), meter=meterState();
  const T = (en,it,de) => ({it,de})[window.RC_LANG] || en;
  let timer;
  function render() {
    if (!panel.open || !panel.getClientRects().length) return;
    const a=window.__app, e=a?.E, st=e?.st, m=e?.m;
    if (!e?.running || !Array.isArray(st?.outputMap) || !st.outputMap.length || !st.input || !st.output || !a.D?.dsp || a.camMode()) {
      meter.reset(m); box.textContent=T('Waiting for a native output map','In attesa della mappa del motore nativo','Warte auf native Ausgangsbelegung'); return;
    }
    const map=st.outputMap, out=st.output;
    const key=JSON.stringify([st.input.id,out.id,out.name,out.mode,out.rate,map,a.D.dsp.cur]);
    const {rows,hold,fresh}=meter.update(map,key,m,performance.now());
    const number=x=>Number.isFinite(x)?x:'—';
    const esc=a.esc, fmt=x=>x==null?'—':x===-Infinity?'−∞':x.toFixed(1);
    const pct=x=>x==null?0:Math.max(0,Math.min(100,(x+60)*100/60));
    const state=a.D.mute?'MUTE':e.measuring?'TEST':a.D.dsp.on?'DSP':'BYPASS';
    const stage=(title,value)=>'<div><small>'+esc(title)+'</small><strong>'+esc(value)+'</strong></div>';
    box.innerHTML='<div class="sfPath">'+stage(T('Source','Sorgente','Quelle'),st.input.name)+
      stage(state+' · Master',(Math.round(a.outVol()*10)/10)+' dB')+stage(String(out.mode||'PCM').toUpperCase()+' · '+(Number.isFinite(out.rate)?out.rate/1000:'—')+' kHz',out.name)+'</div>'+
      '<div class="sfLine sfHead"><span>OUT</span><span>CH</span><span><i>−60</i><i>−48</i><i>−36</i><i>−24</i><i>−12</i><i>0</i></span><span>dBFS</span><span>'+T('Hold','Picco','Max.')+'</span></div>'+
      rows.map(({port,name,duplicate,db},i)=>{
        return '<div class="sfLine"><span>'+String(port).padStart(2,'0')+'</span><b>'+name+(duplicate?' ⚠':'')+'</b>'+
          '<div class="sfTrack"><i style="width:'+pct(db)+'%"></i><em style="left:'+pct(hold[i])+'%"></em></div><span>'+fmt(db)+'</span><span class="'+(hold[i]>=0?'sfHot':'')+'">'+fmt(hold[i])+'</span></div>';
      }).join('')+'<div class="sfInfo"><span>'+T('Latency','Latenza','Latenz')+' '+number(fresh?.latencyMs)+' ms</span><span>Drift '+number(fresh?.drift)+' ppm</span><span>Underruns '+number(fresh?.under)+'</span></div>'+
      '<small>'+T('Mapped DSP peaks before output clipping. No acoustic measurement.','Picchi dopo la correzione, prima della scheda. Non è una misura del suono in stanza.','DSP-Spitzen vor Begrenzung, kein Schalldruck.')+
      (rows.some(r=>r.duplicate)?T(' ⚠ Repeated route',' ⚠ Canale ripetuto',' ⚠ Doppelbelegung'):'')+'</small>';
  }
  panel.querySelector('summary').textContent=T('Signal flow: what leaves each output','Flusso del segnale: cosa esce da ogni uscita','Signalfluss: was aus jedem Ausgang kommt');
  panel.querySelector('button').onclick=()=>{meter.reset(window.__app?.E?.m);render()};
  panel.ontoggle=()=>{
    clearInterval(timer);
    if(panel.open){
      panel.querySelector('button').textContent=T('Reset hold','Azzera picchi','Spitzen zurücksetzen');
      render();timer=setInterval(render,200);
    } else { meter.reset(window.__app?.E?.m) }
  };
})();
