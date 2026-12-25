// Draw the small stage above the invitation at 24 fps, independently of playback.
window.makePartyScenes = function (canvas) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => {};
  canvas.width = 960;
  canvas.height = 320;
  ctx.translate(480, 160);
  const tau = Math.PI * 2;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let scene = -1, frame, last = -Infinity;

  function oval(x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y, w, h, 0, 0, tau);
    ctx.fill();
  }

  function notes(t) {
    ctx.font = "bold 52px sans-serif";
    for (let i = 0; i < 8; i++) {
      const a = t * .6 + i * tau / 8;
      ctx.save();
      ctx.translate(390 * Math.cos(a), 108 * Math.sin(a));
      ctx.rotate(Math.sin(a * 2) * .4);
      ctx.fillStyle = ["#ffca53", "#ff69be", "#71ffed"][i % 3];
      ctx.fillText(i % 2 ? "♪" : "♫", -20, 18);
      ctx.restore();
    }
  }

  function choir(t) {
    for (const i of [-1, 1, 0]) {
      const beat = Math.sin(t * 4 + i);
      const r = i ? 75 : 101;
      ctx.save();
      ctx.translate(i * 186, (i ? 34 : 5) + beat * 14);
      ctx.rotate(beat * .13);
      const skin = ctx.createRadialGradient(-r*.34, -r*.48, 0, 0, 0, r);
      skin.addColorStop(0, "#fff9cd");
      skin.addColorStop(.36, ["#ff889e","#ffdd51","#61ffed"][i+1]);
      skin.addColorStop(1, ["#c12272","#ed602b","#1666bb"][i+1]);
      oval(0, 0, r, r, skin);
      ctx.strokeStyle = "#c3afff";
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.arc(0, 0, r + 10, Math.PI, tau);
      ctx.stroke();
      for (const side of [-1, 1]) {
        oval(side * (r+6), 3, 16, 38, "#6334be");
        oval(side * r*.34, -8, 8, 13, "#160d38");
        oval(side * r*.54, 15, 13, 6, "#ff559780");
      }
      oval(0, r*.34, 14, 15+beat*9, "#381433");
      oval(0, r*.34+9+beat*9, 9, 5, "#ff708c");
      ctx.restore();
    }
  }

  // A rotating sphere of mirrored facets, projected from latitude and longitude.
  function disco(t) {
    const point = (a,b) => {
      const z = Math.cos(a)*Math.cos(b);
      const scale = 125 / (1 - z*.14);
      return [scale*Math.sin(a)*Math.cos(b), scale*Math.sin(b)];
    };
    ctx.save();
    ctx.rotate(.22);
    oval(0,0,126,126,"#391964");
    const step = tau / 32;
    for (let j=-8; j<8; j++) {
      for (let i=0; i<32; i++) {
        const a=i*step+t*.68, b=j*step;
        if (Math.cos(a+step/2)<0) continue;
        const shine = Math.pow(Math.max(0, Math.cos(a+.5)*Math.cos(b+.45)),12);
        ctx.fillStyle = `hsl(${220+j*10+Math.sin(a)*64} 92% ${48+41*shine+10*Math.sin(73*i+21*j)}%)`;
        ctx.beginPath();
        ctx.moveTo(...point(a,b));
        ctx.lineTo(...point(a+step,b));
        ctx.lineTo(...point(a+step,b+step));
        ctx.lineTo(...point(a,b+step));
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle="#24144e";
        ctx.lineWidth=2;
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function piano(t) {
    // Perspective projection of a rocking bank of keys. Each key has its own depth.
    const yaw = Math.sin(t*.9)*.48;
    const project = (x,y,z) => {
      const depth = z*Math.cos(yaw)-x*Math.sin(yaw);
      const k = 800/(900-depth);
      return [(x*Math.cos(yaw)+z*Math.sin(yaw))*k, (y+depth*.4)*k];
    };
    function face(points, color) {
      ctx.beginPath();
      for (const p of points) ctx.lineTo(...project(...p));
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
    }
    for (const black of [false,true]) {
      for (let i=0;i<14;i++) {
        if (black && [2,6].includes(i%7)) continue;
        const x=(i-7)*38+(black ? 26 : 0), end=x+(black ? 23 : 35);
        const y=(black ? -31 : 0)+Math.max(0,Math.sin(t*4-i*.86))*25;
        const z=black ? 15 : 108;
        face([[x,y,z],[end,y,z],[end,y+24,z],[x,y+24,z]],black?"#120d2d":"#956cdc");
        face([[x,y,-104],[end,y,-104],[end,y,z],[x,y,z]],black?"#372761":y>12?"#ffcf51":"#fff5fb");
      }
    }
  }

  function draw(now) {
    if (scene < 0) return;
    if (now-last >= 1000/24 || reduced.matches) {
      last = now;
      const t = reduced.matches ? 0 : now/1000;
      ctx.clearRect(-480,-160,960,320);
      notes(t);
      [choir,disco,piano][scene](t);
    }
    if (!reduced.matches) frame = requestAnimationFrame(draw);
  }
  return index => {
    cancelAnimationFrame(frame);
    scene = index;
    canvas.hidden = index < 0;
    last = -Infinity;
    draw(performance.now());
  };
};
