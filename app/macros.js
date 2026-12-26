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

  function plan(value,ids,busy,linked) {
    const s=scene(value);
    if (!s || busy || !ids.includes(s.slot) || (linked && linked[s.profile]!==s.slot)) return null;
    return {slot:s.slot,settings:{profile:s.profile,loud:s.loud,balance:s.balance}};
  }

  function mount(box,api,it) {
    const text=(en,italian)=>it?italian:en;
    const list=bank(api.read());
    box.innerHTML=`<h3>${text('Macro scenes','Scene macro')}</h3>
      <p class="note">${text('Capture the current saved slot, profile, balance and loudness. Master level and mute stay unchanged.',
      'Salva slot, profilo, bilanciamento e loudness. Volume principale e muto restano invariati.')}</p>
      <div class="row"><input maxlength="48" aria-label="Macro" placeholder="Macro">
      <button type="button">${text('Capture','Salva')}</button></div>
      <div class="note" role="status" style="overflow-wrap:anywhere"></div><div></div>`;
    const input=box.querySelector('input'), status=box.querySelector('[role=status]');
    function save(next,message) {
      api.write(next);
      mount(box,api,it);
      box.querySelector('[role=status]').textContent=message;
    }
    box.querySelector('button').onclick=()=>{
      const s=scene({...api.current(),name:input.value});
      if (!s || list.length>=16 || list.some(x=>x.name===s.name)) {
        status.textContent=text('Use a saved slot and a unique name (up to 48 characters, 16 scenes).','Scegli uno slot salvato e un nome unico (massimo 48 caratteri, 16 scene).');
        return;
      }
      save([...list,s],text('Captured','Salvata')+' · '+s.name);
    };
    list.forEach((s,i)=>{
      const row=document.createElement('div');
      row.className='row';
      const label=document.createElement('span');
      label.style.overflowWrap='anywhere';
      const profile={film:'Film',music:text('Music','Musica'),night:text('Night','Notte')};
      label.textContent=[s.name,api.label(s.slot),profile[s.profile],s.balance+' dB','Loudness '+(s.loud?'ON':'OFF')].join(' · ');
      row.append(label);
      function button(title,fn) {
        const b=document.createElement('button');
        b.type='button'; b.textContent=title; b.onclick=fn;
        row.append(b);
      }
      button(text('Recall','Richiama'),()=>{
        status.textContent=api.recall(s)?s.name+' ✓':text('Check slot, profile link or active measurement/preview.',
          'Controlla slot, profilo collegato o misura/anteprima in corso.');
      });
      button(text('Delete','Elimina'),()=>save(list.filter((x,j)=>j!==i),text('Deleted','Eliminata')+' · '+s.name));
      box.lastElementChild.append(row);
    });
  }
  return {scene,bank,plan,mount};
})();
if (typeof module!=='undefined') module.exports=RCMacros;
