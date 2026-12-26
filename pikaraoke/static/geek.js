// Local pitch estimator. All scratch samples are overwritten after each frame.
// Neither the pitch contour nor the sequence of notes is kept.
window.ClubGeek = (() => {
  const name = n => ["C","C♯","D","E♭","E","F","F♯","G","A♭","A","B♭","B"][n%12]+(Math.floor(n/12)-1);

  function detector(rate) {
    // Average down to about 10 kHz. Compare equal-length windows using a
    // cumulative mean normalized difference, then refine the first good dip.
    const step=Math.max(1,Math.floor(rate/9600)), hz=rate/step;
    const min=Math.floor(hz/1100), max=Math.ceil(hz/75);
    const size=Math.ceil(hz*.040), width=size-max-1;
    const signal=new Float32Array(size), diff=new Float32Array(max+2);
    function pitch(frame) {
      if(frame.length<size*step) return null;
      let sum=0, power=0, clipped=0, j=frame.length-size*step;
      for(let i=0;i<size;i++) {
        let sample=0;
        for(let k=0;k<step;k++) sample+=frame[j++];
        sample/=step;
        if(Math.abs(sample)>.98) clipped++;
        signal[i]=sample;
        sum+=sample;
        power+=sample*sample;
      }
      if(clipped>size*.05 || power/size-(sum/size)**2<.000064) return null;
      let running=0;
      diff[0]=1;
      for(let lag=1;lag<=max+1;lag++) {
        let d=0;
        for(let i=0;i<width;i++) {
          const delta=signal[i]-signal[i+lag];
          d+=delta*delta;
        }
        running+=d;
        diff[lag]=running?d*lag/running:1;
        const t=lag-1;
        if(t<min || diff[t]>.12 || diff[t]>=diff[t-1] || diff[t]>diff[t+1]) continue;
        const offset=.5*(diff[t-1]-diff[t+1])/(diff[t-1]+diff[t+1]-2*diff[t]);
        const note=69+12*Math.log2(hz/((t+offset)*440));
        return note>=30 && note<=86 ? note : null;
      }
      return null;
    }
    return frame=>{
      try { return pitch(frame); }
      finally { signal.fill(0); diff.fill(0); frame.fill(0); }
    };
  }

  function meter() {
    const held=new Float64Array(87);
    let anchor=null, span=0, last=null, longest=0;
    function cut() { last=null; anchor=null; span=0; }
    function add(pitch, time) {
      if(!Number.isFinite(pitch)) {cut();return;}
      const delta=time-last;
      if(last===null || delta<=0 || delta>.16 || Math.abs(pitch-anchor)>.82) {
        anchor=pitch;
        span=0;
      } else {
        const before=span;
        span+=delta;
        if(span>=.24) {
          held[Math.round(anchor)]+=before<.24?span:delta;
          longest=Math.max(longest,span);
        }
      }
      last=time;
    }
    function summary() {
      let low,high,count=0,total=0,favorite=0;
      held.forEach((duration,n)=>{
        if(!duration) return;
        low??=n;
        high=n;
        count++;
        total+=duration;
        if(duration>held[favorite]) favorite=n;
      });
      // Don't award an isolated squeak, a click or a momentary pitch jump.
      if(total<1.2) return null;
      return {low,high,count,favorite,hold:Math.round(longest*10),total:Math.round(total*10)};
    }
    return {add,cut,summary};
  }

  function award(stats,es) {
    const {high,low,hold,count}=stats;
    const pair=high-low>=12 ? ["Octave explorer","Explorador de octavas"] :
      hold>=50 ? ["Infinity breath","Aliento infinito"] :
      count>=8 ? ["Note collector","Coleccionista de notas"] :
      hold>=25 ? ["The human synthesizer","Sintetizador humano"] :
      high-low>=5 ? ["Melody surfer","Surfista de melodías"] :
      ["Golden frequency","Frecuencia de oro"];
    return pair[es?1:0];
  }

  function card(stats,language,compact=false) {
    const es=language==="es";
    const node=document.createElement("section");
    node.className="geek-card";
    node.lang=language;
    function label(parent,tag,text) {
      const el=document.createElement(tag);
      el.textContent=text;
      parent.append(el);
      return el;
    }
    label(node,"strong","✦ "+award(stats,es));
    const grid=label(node,"div","");
    function tile(title,value) {
      const field=label(grid,"div","");
      label(field,"b",value);
      label(field,"small",title);
    }
    const range=stats.low===stats.high?name(stats.low):name(stats.low)+"–"+name(stats.high);
    const seconds=n=>(n/10).toFixed(1).replace(".",es?",":".")+" s";
    tile(es?"Rango":"Note range",range);
    tile(es?"Nota más larga":"Longest hold",seconds(stats.hold));
    tile(es?"Nota favorita":"Signature note",name(stats.favorite));
    if(!compact) {
      tile(es?"Notas distintas":"Different notes",stats.count);
      tile(es?"Tonos estables":"Steady tones",seconds(stats.total));
      tile(es?"Semitonos":"Semitone span",stats.high-stats.low);
    }
    return node;
  }
  return {detector,meter,card,name,award};
})();
