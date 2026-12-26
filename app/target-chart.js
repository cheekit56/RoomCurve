// Display the target, never imply a predicted or measured response.
function paint({title, label, left, sub}) {
  document.querySelector('header').textContent = title;
  document.querySelector('strong').textContent = label;
  const g = document.querySelector('canvas').getContext('2d');
  g.setTransform(2,0,0,2,0,0);
  g.clearRect(0,0,372,144);
  g.font = '12px system-ui';
  const limit = Math.max(6, 3*Math.ceil(Math.max(...left.concat(sub).map(Math.abs),0)/3));
  const y = db => 70 - 44*db/limit;
  for (const db of [-limit,0,limit]) {
    g.fillStyle = '#b6c9db';
    g.fillText(db+'', 1, y(db)+4);
    g.fillStyle = db ? '#304661' : '#5d7491';
    g.fillRect(31, y(db), 322, 1);
  }
  g.fillStyle = '#b6c9db';
  g.fillText('dB',1,13);
  ['20','200','2k','20k Hz'].forEach((v,i)=>g.fillText(v,24+103*i,136));
  function line(points, name, x, color) {
    if (!points.length) return;
    g.fillStyle = g.strokeStyle = color;
    g.fillText(name, x, 13);
    g.beginPath();
    points.forEach((db,i)=>g.lineTo(31+322*i/120,y(db)));
    g.lineWidth = 2;
    g.stroke();
  }
  line(left, 'L', 31, '#65d3ff');
  if (sub.some((v,i)=>v!==left[i])) line(sub,'SUB',60,'#ffcb77');
}
