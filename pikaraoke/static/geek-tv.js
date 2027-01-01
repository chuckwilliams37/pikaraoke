// The host computer's visible local player is the only microphone endpoint. Never connect
// to the audio destination. Even the singer's own phone receives just totals.
window.initGeekTV = (bus, video, playback, badge) => {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia || !window.AudioContext ||
      !["127.0.0.1","localhost","[::1]"].includes(location.hostname)) return;
  let turn=null, lease=0;
  function send(t,event,fields={}) {
    if(bus.connected) bus.emit("geek_signal",{id:t.id,event,...fields});
  }
  function release(t) {
    ++t.generation;
    clearInterval(t.timer);
    clearTimeout(t.wait);
    t.stream?.getTracks().forEach(track=>track.stop());
    t.stream=null;
    t.audio?.close().catch(()=>{});
    t.audio=null;
    t.meter.cut();
  }
  function retire() {
    const t=turn;
    turn=null;
    badge.hidden=true;
    clearTimeout(lease);
    if(t) release(t);
    return t;
  }
  function stop(reason="stop") {
    const t=retire();
    if(t) send(t,reason);
  }
  function renew() {
    clearTimeout(lease);
    lease=setTimeout(()=>stop(),6000);
  }
  function announce(t,event) {
    const es=t.language==="es";
    const label={
      live:es?"Micrófono activo":"Mic live",
      paused:es?"En pausa · micrófono apagado":"Paused · mic off",
      prompt:es?"Permiso del micrófono":"Checking mic access"
    };
    badge.hidden=false;
    badge.textContent="● Geek Mode · "+label[event]+"  ×";
    send(t,event);
  }
  const valid=t=>turn===t && t.play===playback() && !document.hidden && bus.connected;
  async function listen() {
    const t=turn;
    if(!t || t.audio || video.paused || video.ended || video.readyState<3) return;
    if(!valid(t)) {stop();return;}
    const version=++t.generation;
    const current=()=>valid(t) && version===t.generation;
    announce(t,"prompt");
    try {
      const audio=t.audio=new AudioContext();
      t.wait=setTimeout(()=>{if(current()) stop("blocked");},20000);
      const stream=await navigator.mediaDevices.getUserMedia({
        video:false,audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:false}
      });
      if(!current()) {stream.getTracks().forEach(track=>track.stop());return;}
      t.stream=stream;
      const track=stream.getAudioTracks()[0];
      track.onended=()=>{if(current()) stop("blocked");};
      await audio.resume();
      if(!current()) return;
      const analyser=audio.createAnalyser();
      analyser.fftSize=2**Math.ceil(Math.log2(audio.sampleRate*.040));
      audio.createMediaStreamSource(stream).connect(analyser);
      const detect=ClubGeek.detector(audio.sampleRate);
      const frame=new Float32Array(analyser.fftSize);
      clearTimeout(t.wait);
      announce(t,"live");
      let advanced=performance.now(), position=video.currentTime;
      t.timer=setInterval(()=>{
        if(!current()) {if(turn===t) stop();return;}
        if(video.paused || video.ended || video.readyState<3) {pause();return;}
        if(video.currentTime!==position) {position=video.currentTime;advanced=performance.now();}
        if(performance.now()-advanced>1000) {stop();return;}
        if(track.muted || audio.state!=="running") {t.meter.cut();return;}
        analyser.getFloatTimeDomainData(frame);
        t.meter.add(detect(frame),audio.currentTime);
      },50);
    } catch {if(current()) stop("blocked");}
  }
  function pause() {
    if(!turn || !turn.audio) return;
    release(turn);
    if(!video.ended) announce(turn,"paused");
  }
  function ready() {
    if(document.hidden) stop();
    if(bus.connected) bus.emit("geek_signal",{event:"ready",visible:!document.hidden});
  }
  document.addEventListener("visibilitychange",ready);
  window.addEventListener("offline",()=>stop());
  window.addEventListener("pagehide",()=>stop());
  badge.onclick=()=>stop();
  video.addEventListener("playing",listen);
  for(const event of ["pause","waiting","seeking"]) video.addEventListener(event,pause);
  for(const event of ["disconnect","skip","restart"]) bus.on(event,()=>stop());
  bus.on("connect",ready);
  bus.on("geek",data=>{
    if(data.event==="begin") {
      if(turn || data.play!==playback() || document.hidden || video.ended) {
        send(data,"stop");return;
      }
      turn={...data,generation:0,meter:ClubGeek.meter()};
      renew();
      if(video.paused || video.readyState<3) announce(turn,"paused");
      else listen();
    } else if(turn && data.id===turn.id) {
      if(data.event==="beat") renew();
      if(data.event==="stop") retire();
    }
  });
  ready();
  return {
    update(np) {
      if(turn && (np.playback_id!==turn.play || np.now_playing_user!==turn.singer)) stop();
    },
    finish(play,completed,points) {
      const t=retire();
      if(!t) return null;
      if(!completed || t.play!==play || !bus.connected) {send(t,"stop");return null;}
      const stats=t.meter.summary();
      if(!stats) {send(t,"quiet");return null;}
      // Only display a public card if the server confirms the turn was still
      // authorized. The normal drum roll runs concurrently with this reply.
      return new Promise(resolve=>{
        bus.timeout(1500).emit("geek_signal",{id:t.id,event:"result",stats,points},(err,ok)=>{
          resolve(!err && ok && points && t.show ? {stats,language:t.language,play:t.play} : null);
        });
      });
    }
  };
};
if(document.getElementById("geek-live")) {
  window.geekTV=window.initGeekTV(socket,document.getElementById("video"),
    ()=>currentPlaybackId,document.getElementById("geek-live"));
}
