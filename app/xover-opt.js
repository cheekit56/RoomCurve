// One LR4 frequency across bass-managed groups. Only consider frequencies
// at or above every measured floor. calui prefilters scores at the rounded
// recommendation, which is capped at 150 Hz and later replaced by the best
// score. Keep the original, uncapped floors separate for the shared search.
const RCXover = (() => {
  const frequencies=[60,70,80,90,100,110,120,150];
  function inspect(scores,overrides={},floors={}) {
    const groups=Object.keys(scores).filter(g=>overrides[g]!=='large');
    const rows=[], skipped=[];
    for (const hz of frequencies) {
      const low=groups.filter(g=>g in floors && (!Number.isFinite(floors[g]) || hz<floors[g]));
      const missing=groups.filter(g=>!low.includes(g) && !Number.isFinite(scores[g]?.[hz]?.s));
      if (low.length || missing.length) { skipped.push({hz,low,missing}); continue; }
      if (!groups.length) break;
      const values=groups.map(g=>scores[g][hz].s);
      const mean=values.reduce((a,b)=>a+b,0)/values.length;
      const worst=Math.max(...values);
      rows.push({hz,mean,worst,cost:(mean+worst)/2,groups});
    }
    rows.sort((a,b)=>a.cost-b.cost || a.hz-b.hz);
    return {rows,skipped,groups,floors};
  }
  const rank=(...args)=>inspect(...args).rows;

  let saved;
  function canUndo(c) {
    return !!saved && c.bm?.on && c.bm===saved.bm && c.bmx===saved.applied &&
      c.bm.xover===saved.hz && JSON.stringify(c.bmx)===saved.key;
  }
  function undo(c) {
    if (!canUndo(c)) return false;
    c.bm.xover=saved.xover;
    c.bmx=saved.groups;
    saved=null;
    return true;
  }

  function apply(c,rows) {
    const best=rows[0];
    if (!best || !c.bm?.on || best.groups.some(g=>c.bmx?.[g]==='large')) return false;
    const xover=c.bm.xover, groups=c.bmx && {...c.bmx};
    c.bm.xover=best.hz;
    c.bmx={...c.bmx};
    for (const g of best.groups) c.bmx[g]=null;
    saved={bm:c.bm,xover,groups,hz:best.hz,applied:c.bmx,key:JSON.stringify(c.bmx)};
    return true;
  }

  function graph(rows,it) {
    const x=f=>46+6*(f-60), max=Math.max(1,...rows.map(r=>r.worst)), y=v=>142-126*v/max;
    const best=rows[0], sorted=rows.slice().sort((a,b)=>a.hz-b.hz);
    const series=[['mean',it?'Media':'Avg','#4196dd'],['worst','Max','#d88a30'],['cost','½ ('+(it?'Media':'Avg')+' + Max)','currentColor']];
    return `<svg width="100%" viewBox="0 0 620 194" fill="currentColor" font-size="13">
      ${[0,.5,1].map(v=>`<text y="${y(v*max)+4}">${(v*max).toFixed(1)}</text><path d="M46 ${y(v*max)}h540" stroke="currentColor" opacity=".2"/>`).join('')}
      ${frequencies.map(f=>`<text x="${x(f)}" y="161" text-anchor="middle">${f}</text>`).join('')}
      ${series.map(([key,label,color],i)=>`<text x="${46+i*180}" y="185" fill="${color}">${label}</text>
        <path stroke="${color}" stroke-width="2" fill="none" d="${sorted.map((r,j)=>
          (j && frequencies[frequencies.indexOf(r.hz)-1]===sorted[j-1].hz?'L':'M')+x(r.hz)+' '+y(r[key])).join('')}"/>
        ${sorted.map(r=>`<circle cx="${x(r.hz)}" cy="${y(r[key])}" r="3" fill="${color}"/>`).join('')}`).join('')}
      <circle cx="${x(best.hz)}" cy="${y(best.cost)}" r="7" stroke="currentColor" stroke-width="2" fill="none"/></svg>`;
  }

  function panel({rows,skipped,groups,floors},it) {
    if (!groups.length) return '';
    const name=g=>g.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
    const list=groups.filter(g=>g in floors).map(g=>name(g)+' ≥ '+(Number.isFinite(floors[g])?floors[g]+' Hz':'?'));
    const notes=skipped.map(({hz,low,missing})=>hz+' Hz · '+[
      low.length && (it?'sotto il limite ':'below floor ')+low.map(name).join(', '),
      missing.length && (it?'punteggio assente ':'no score ')+missing.map(name).join(', ')
    ].filter(Boolean).join(' · '));
    const info='<p class="note" style="overflow-wrap:anywhere">'+[list.join(' · '),...notes].join('<br>')+'</p>';
    if (!rows.length) return '<details><summary>'+(it?'Un incrocio uguale per tutti: nessuno va bene':'No shared crossover')+'</summary>'+info+'</details>';
    return `<details><summary>${it?'Un incrocio uguale per tutti':'Optimize shared crossover'} · ${rows[0].hz} Hz</summary>
      <p class="note">${it?
      'Più basso è il punteggio, più i bassi sono uguali e lisci. Sostituisce gli incroci dei gruppi; le casse grandi restano senza taglio.':
      'Average and worst group score, lower is better. Replaces group crossovers and keeps full-range groups.'}</p>
      ${graph(rows,it)}${info}
      <table class="peqt"><thead><tr><th>Hz</th><th>${it?'Media':'Avg'}</th><th>Max</th><th>½ (${it?'Media':'Avg'} + Max)</th></tr></thead>
      <tbody>${rows.map(r=>`<tr><th>${r.hz}</th><td>${r.mean.toFixed(2)}</td><td>${r.worst.toFixed(2)}</td><td>${r.cost.toFixed(2)}</td></tr>`).join('')}</tbody></table>
      <button class="sm" data-c="xoShared">${it?'Applica':'Apply'} ${rows[0].hz} Hz</button></details>`;
  }
  return {rank,inspect,apply,canUndo,undo,panel};
})();
if (typeof module!=='undefined') module.exports=RCXover;
