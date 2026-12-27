// Declarative scenes. Read only a fixed set of fields, including on import.
const RCMacros = (() => {
  function scene(s) {
    if (!s || typeof s.name!=='string' || !s.name.trim() || s.name.length>48 ||
        typeof s.slot!=='string' || !s.slot || !['film','music','night'].includes(s.profile) ||
        typeof s.loud!=='boolean' || !Number.isFinite(s.balance) || Math.abs(s.balance)>6) return null;
    return {name:s.name.trim(),slot:s.slot,profile:s.profile,loud:s.loud,balance:s.balance};
  }

  function bank(list) {
    const result=[];
    if (Array.isArray(list)) for (const value of list) {
      const s=scene(value);
      if (s && !result.some(x=>x.name===s.name)) result.push(s);
      if (result.length===16) break;
    }
    return result;
  }

  const fields=['name','slot','profile','balance','loud'];
  function validate(list,it) {
    if (!Array.isArray(list) || list.length>16) throw Error(it?'Lista di massimo 16 scene.':'Expected an array of up to 16 scenes.');
    const names=new Set();
    return list.map((item,i)=>{
      const prefix=(it?'Scena ':'Scene ')+(i+1)+' · ';
      if (!item || typeof item!=='object' || Array.isArray(item) ||
          Object.keys(item).some(k=>!fields.includes(k)) || !fields.every(k=>Object.hasOwn(item,k)))
        throw Error(prefix+(it?'Campo mancante o non consentito.':'Missing or forbidden field.'));
      const s=scene(item);
      if (!s || !s.slot.trim()) throw Error(prefix+(it?'Nome, banco, profilo, bilanciamento (±6 dB) o loudness non valido.':
        'Invalid name, slot, profile, balance (±6 dB) or loudness.'));
      if (names.has(s.name)) throw Error(prefix+(it?'Nome duplicato.':'Duplicate name.'));
      names.add(s.name);
      return s;
    });
  }

  function bounded(raw,it) {
    if (typeof raw!=='string' || raw.length>16384 || new TextEncoder().encode(raw).length>16384)
      throw Error(it?'Limite JSON di 16 KB.':'JSON limit is 16 KB.');
    return raw;
  }
  function decode(raw,it) {
    bounded(raw,it);
    let data;
    try { data=JSON.parse(raw); } catch { throw Error(it?'JSON non valido.':'Invalid JSON.'); }
    return validate(data,it);
  }
  function encode(list,it) {
    return bounded(JSON.stringify(validate(list,it)),it);
  }

  function plan(value,ids,busy,linked) {
    const s=scene(value);
    if (!s || busy || !ids.includes(s.slot) || (linked && linked[s.profile]!==s.slot)) return null;
    return {slot:s.slot,settings:{profile:s.profile,loud:s.loud,balance:s.balance}};
  }

  function mount(box,api,it) {
    const text=(en,italian)=>it?italian:en;
    const list=bank(api.read());
    box.innerHTML=`<details class="scene"${box.dataset.aperto?' open':''}><summary>${text('Listening scenes','Scene di ascolto')}</summary>
      <p class="note">${text('Capture the current saved slot, profile, balance and loudness. Master level and mute stay unchanged.',
      'Una scena ricorda banco, profilo, bilanciamento e volume basso più pieno. Volume e muto restano come sono.')}</p>
      <div class="row"><input maxlength="48" aria-label="${text('Scene name','Nome della scena')}" placeholder="${text('Scene name','Nome della scena')}">
      <button type="button">${text('Capture','Salva')}</button>
      <button type="button" hidden>${text('Cancel','Annulla')}</button></div>
      <details class="scj"><summary>${text('Copy or load the list','Copia o carica la lista')} · JSON · 16 KB</summary>
        <textarea aria-label="JSON" rows="4" style="box-sizing:border-box;width:100%"></textarea>
        <div class="row"><button type="button">${text('Export','Esporta')}</button>
        <button type="button">${text('Import and replace','Importa e sostituisci')}</button></div>
      </details>
      <div class="note" role="status" style="overflow-wrap:anywhere"></div><div class="lista"></div></details>`;
    box.querySelector('.scene').ontoggle=e=>{ if (e.target.open) box.dataset.aperto='1'; else delete box.dataset.aperto; };
    const input=box.querySelector('input'), status=box.querySelector('[role=status]');
    function save(next,message) {
      api.write(next);
      mount(box,api,it);
      box.querySelector('[role=status]').textContent=message;
    }
    const [capture,cancel,send,load]=box.querySelectorAll('button'), json=box.querySelector('textarea');
    let editing=-1;
    send.onclick=()=>{
      try { json.value=encode(list,it); json.select(); status.textContent=''; }
      catch (e) { status.textContent=e.message; }
    };
    load.onclick=()=>{
      let next;
      try { next=decode(json.value,it); }
      catch (e) { status.textContent=e.message; return; }
      save(next,text('Imported','Importate')+' · '+next.length);
    };
    cancel.onclick=()=>mount(box,api,it);
    capture.onclick=()=>{
      const s=scene({...(editing<0?api.current():list[editing]),name:input.value});
      if (!s || (editing<0 && list.length>=16) || list.some((x,j)=>j!==editing && x.name===s.name)) {
        status.textContent=text('Use a saved slot and a unique name (up to 48 characters, 16 scenes).','Usa un banco salvato e un nome unico (massimo 48 caratteri, 16 scene).');
        return;
      }
      if (editing>=0) return save(list.map((x,j)=>j===editing?s:x),text('Renamed','Rinominata'));
      save([...list,s],text('Captured','Salvata'));
    };
    list.forEach((s,i)=>{
      const row=document.createElement('div');
      row.className='row';
      const label=document.createElement('span');
      label.style.overflowWrap='anywhere'; label.dataset.noI18n='';
      const profile={film:'Film',music:text('Music','Musica'),night:text('Night','Notte')};
      label.textContent=[s.name,...[api.label(s.slot),profile[s.profile],s.balance+' dB',text('Fuller low volume','Volume basso più pieno')+': '+(s.loud?text('on','sì'):text('off','no'))].map(x=>(typeof window!=='undefined'&&window.RC_tr||(y=>y))(x))].join(' · ');
      row.append(label);
      function button(title,fn) {
        const b=document.createElement('button');
        b.type='button'; b.textContent=title; b.onclick=fn;
        row.append(b);
      }
      button(text('Recall','Richiama'),()=>{
        status.textContent=api.recall(s)?text('Recalled','Richiamata'):text('Check slot, profile link or active measurement/preview.',
          'Controlla il banco, il profilo collegato e che non ci sia una misura o una prova in corso.');
      });
      button(text('Rename','Rinomina'),()=>{
        editing=i;
        input.value=s.name;
        input.select();
        capture.textContent=text('Save name','Salva nome');
        cancel.hidden=false;
      });
      button(text('Delete','Elimina'),()=>save(list.filter((x,j)=>j!==i),text('Deleted','Eliminata')));
      box.querySelector('.lista').append(row);
    });
  }
  return {scene,bank,plan,encode,decode,mount};
})();
if (typeof module!=='undefined') module.exports=RCMacros;
