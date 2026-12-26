// A single time-driven particle simulation. It also runs without a GPU.
window.LuckyShow = (() => {
  const panel = document.getElementById("score");
  const canvas = document.getElementById("fireworks");
  const ctx = canvas.getContext("2d");
  const badge = document.createElement("div");
  badge.id = "lucky-badge";
  panel.append(badge);
  const titles = ["Spark squad", "Rocket fuel", "Supernova", "Disco royalty", "Cosmic jackpot"];
  const colors = ["#4efae9","#ff64c7","#ffcd55","#b792ff","#86bdff","#ff7652"];
  const tau = Math.PI*2;
  let cheering = false;
  let frame, start, last, volley, tier, power, next, shells;
  function stop() {
    cancelAnimationFrame(frame);
    cheering=false;
    if (canvas.parentElement !== panel) panel.append(canvas);
    if (panel.classList.contains("in-concert")) window.concert?.(null);
    if (ctx) ctx.clearRect(0,0,canvas.width,canvas.height);
    panel.classList.remove("reveal");
    badge.textContent = "";
    delete panel.dataset.tier;
  }
  function burst(time, x, y, hue, shape) {
    const count = 64+24*tier;
    const points = [];
    const tilt = Math.random()*tau;
    for(let i=0;i<count;i++){
      const a=tau*i/count, z=2*Math.random()-1;
      let r=Math.sqrt(1-z*z)*(.6+Math.random()*.4);
      if(shape===1) r=.95;
      if(shape===2) r=.72+.25*Math.cos(a*5);
      points.push([Math.cos(a+tilt)*r,Math.sin(a+tilt)*r,z,.72+.65*Math.random()]);
    }
    shells.push({time,x,y,points,hue,size:.17+.085*power});
  }
  function paint(ms) {
    const t=(ms-start)/1000;
    if (cheering) {
      if (canvas.parentElement.hidden || t>4) {stop();return;}
    } else if (panel.hidden || panel.style.display==="none" || t>8.5) return;
    frame=requestAnimationFrame(paint);
    if (ms-last<24 || document.hidden) return;
    last=ms;
    const scale=Math.min(1.5,devicePixelRatio || 1,2560/innerWidth);
    const w=Math.round(innerWidth*scale),h=Math.round(innerHeight*scale);
    if(canvas.width!==w || canvas.height!==h) { canvas.width=w;canvas.height=h; }
    ctx.clearRect(0,0,w,h);
    ctx.globalCompositeOperation="lighter";
    if (t>=next && t<(cheering?2.6:6.4)) {
      const n=1+(tier>=2?1:0)+(tier>=4?1:0);
      for(let i=0;i<n;i++) {
        const right=(volley+i)%2;
        const edge=.06+Math.random()*.21;
        burst(t+(volley===0?-.12:.44)+.07*i,right?1-edge:edge,.12+Math.random()*.32,
          colors[(volley+i*2)%colors.length],tier>1?(volley+i)%3:0);
      }
      volley++;
      next=t+1.12-.72*power;
    }
    // Two fans of golden sparks arc away from the center at higher scores.
    if (tier>=2 && t<5.8) {
      ctx.lineCap="round";
      for(let j=0;j<80*tier;j++){
        const age=(j*.618+t*1.16)%1;
        const direction=j%2?-1:1;
        const x=w*(.5+.32*direction)+Math.sin(j*32.2)*h*.31*age;
        const speed=.9+.59*Math.sin(j*5.73);
        const y=h*(1.02-speed*age+1.18*age*age);
        ctx.globalAlpha=(1-age)*.86;
        ctx.strokeStyle=j%3?"#ffac23":"#fffbc2";
        ctx.lineWidth=h*.003;
        ctx.beginPath();ctx.moveTo(x,y);
        ctx.lineTo(x-h*.017*Math.sin(j*32.2),y+h*.014*(speed-2.36*age));ctx.stroke();
      }
      ctx.globalAlpha=1;
    }
    for(const s of shells) {
      const age=t-s.time;
      const x=s.x*w,y=s.y*h;
      if(age<0) {
        const head=y+(h-y)*Math.pow(-age/.65,1.6);
        const trail=ctx.createLinearGradient(x,head,x,head+h*.21);
        trail.addColorStop(0,"white");
        trail.addColorStop(.2,s.hue);
        trail.addColorStop(1,"transparent");
        ctx.fillStyle=trail;
        ctx.fillRect(x,head,2,h*.21);
        continue;
      }
      const glow=ctx.createRadialGradient(x,y,0,x,y,h*.18);
      glow.addColorStop(0,s.hue); glow.addColorStop(1,"transparent");
      ctx.globalAlpha=Math.max(0,.64-age*1.9);
      ctx.fillStyle=glow; ctx.fillRect(x-.2*h,y-.2*h,.4*h,.4*h);
      ctx.lineCap="round";
      for(const [vx,vy,vz,life] of s.points) {
        if(age>life) continue;
        const fade=1-age/life;
        const d=h*s.size/(1-.23*vz);
        const r=(1-Math.exp(-age*2.8))*d;
        const endX=x+vx*r,endY=y+vy*r+h*.104*age*age;
        const tail=Math.max(0,age-.075);
        const r0=(1-Math.exp(-tail*2.8))*d;
        ctx.globalAlpha=fade;
        ctx.strokeStyle=s.hue;
        ctx.lineWidth=(1.2+fade*2.3)*h/700;
        ctx.beginPath();
        ctx.moveTo(x+vx*r0,y+vy*r0+h*.104*tail*tail);
        ctx.lineTo(endX,endY);ctx.stroke();
        ctx.fillStyle="#ffffee";
        ctx.fillRect(endX-1,endY-1,2,2);
      }
    }
    ctx.globalAlpha=1;
    shells=shells.filter(s=>t-s.time<1.4);
  }
  function play(score) {
    stop();
    tier=score>=95?4:score>=80?3:score>=60?2:score>=30?1:0;
    power=.17+score/120;
    panel.dataset.tier=tier;
    panel.classList.add("reveal");
    badge.textContent="★  "+titles[tier]+"  ★";
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    window.concert?.(panel,-1,power);
    shells=[];volley=0;next=0;last=0;start=performance.now();
    if (ctx) frame=requestAnimationFrame(paint);
  }
  function cheer(target) {
    if (!ctx || cheering || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ||
        !(panel.hidden || panel.style.display==="none")) return;
    cheering=true;
    target.append(canvas);
    tier=3;power=.8;start=performance.now();last=next=volley=0;shells=[];
    frame=requestAnimationFrame(paint);
  }
  return {play,stop,cheer};
})();
