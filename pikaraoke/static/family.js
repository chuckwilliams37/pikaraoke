// This phone remembers stage names, never passwords or new singer accounts.
// The existing identity cookie is authoritative for stars and playback controls.
(() => {
  const strip=document.getElementById("family-strip");
  if (!strip || window.clubFamily) return;
  const key="karaoke-family:"+window.pikaraokeConfig.cookiePath;
  const operatorKey=key+":operator";
  const who=strip.querySelector("#phone-operator");
  const singer=strip.querySelector("#family-select");
  // The sticky family banner grows when turn details or shortcuts appear.
  // Leave enough room for a control reached through a guide link or keyboard.
  if (window.ResizeObserver) {
    new ResizeObserver(()=>{
      document.documentElement.style.scrollPaddingTop=(strip.offsetHeight+10)+"px";
    }).observe(strip);
  }
  function operator() {
    try {return localStorage.getItem(operatorKey)||active();}
    catch {return active();}
  }
  function setOperator(n) {
    try {localStorage.setItem(operatorKey,n);} catch {}
  }
  const dialog=document.getElementById("family-dialog");
  const candidates=dialog.querySelector("section"), add=dialog.querySelector("form");
  const input=add.querySelector("input"), help=dialog.querySelector("[role=status]");
  const active=()=>Cookies.get("user")||"";
  const fold=s=>s.normalize().trim().replace(/\s+/g," ").toLowerCase();
  let saved=[], pending, handoff=false, inbox={}, next="", shown=active();
  try {
    const values=JSON.parse(localStorage.getItem(key));
    if(Array.isArray(values)) saved=values.filter(n=>typeof n==="string" && n.length && n.length<=60);
  } catch {}
  function names(){
    const list=[...saved];
    if(active() && !list.some(n=>fold(n)===fold(active()))) list.unshift(active());
    return list;
  }
  function persist(values) {
    saved=values;
    try { localStorage.setItem(key,JSON.stringify(values)); }
    catch { help.textContent="This browser needs local storage to remember the other singers."; return false; }
    return true;
  }
  function button(name,action){
    const b=document.createElement("button");
    b.type="button";b.textContent=name;b.onclick=action;
    return b;
  }
  function reloadIdentity(){
    if (window.clubUploads?.busy()) {
      refresh();
      window.spaNavigation.rerender();
    } else location.reload();
  }
  function change(name) {
    if (name===active()) return;
    if(name) window.setIdentity(name);
    else Cookies.remove("user",{path:window.pikaraokeConfig.cookiePath});
    // Re-read the server-rendered favourites and per-singer permissions.
    reloadIdentity();
  }
  function refresh(){
    shown=active();
    const list=names();
    if(active() && !list.includes(operator()))setOperator(active());
    const count=Object.values(inbox).reduce((sum,n)=>sum+n,0);
    who.querySelector("strong").textContent=operator()||"Set name ＋";
    singer.querySelector("strong").textContent=(active() || "Add singer ＋")+(count?" · "+count+" ✉":"");
    const shortcuts=strip.querySelector("div");
    shortcuts.replaceChildren();
    if (list.length>1) for(const n of list){
      const turn=next && fold(next)===fold(n);
      const b=button(n+(turn?" · Up next":"")+(inbox[n]?" · ✉ "+inbox[n]:""),()=>change(n));
      b.setAttribute("aria-pressed",String(n===active()));
      if(turn) b.classList.add("family-next");
      shortcuts.append(b);
    }
  }
  function select(name){
    const d=pending;pending=null;
    dialog.close();
    if (handoff || !operator()) {setOperator(name);refresh();}
    if(d) d.resolve(name);
    else change(name);
  }
  function forget(name) {
    if(!confirm("Forget "+name+" on this phone? Songs, history and favorites will stay."))return;
    if(!persist(names().filter(n=>n!==name)))return;
    leave(name);
    delete inbox[name];
    if(operator()===name)setOperator(saved[0]||"");
    if(name===active())change(saved[0]||"");
    else {refresh();open();}
  }
  function leave(name){
    fetch(window.pikaraokeConfig.basePath+"/api/party/phone",{method:"POST",keepalive:true,
      headers:{"Content-Type":"application/json","X-Party":"1"},
      body:JSON.stringify({action:"forget",profile:name})}).catch(()=>{});
  }
  function open(d=null,pass=false,track="") {
    handoff=pass;
    pending=d;
    dialog.querySelector("[data-roles]").textContent=operator()?"Using phone · "+operator()+"   /   Singer · "+(active()||"Choose"):"";
    dialog.querySelector("h2").textContent=pass?"Who’s using the phone?":d?"Who’s singing this one?":"Singers on this phone";
    dialog.querySelector("[data-note]").textContent=pass?
      "Hand off the phone. This sets both the operator and selected singer. You can then pick another singer.":d?
      (track?"“"+track+"” · ":"")+"Choose for this song only. Your selected singer stays the same.":
      "Tap a name to switch favorites, controls, votes and invitations. Use a unique nickname visible to the room.";
    dialog.querySelector("[data-settings]").hidden=!!d;
    help.textContent="";input.value="";
    candidates.replaceChildren();
    for (const name of names()) {
      const row=document.createElement("div");
      const choose=button((d?"Queue for ":"")+name+(!d && name===(pass?operator():active())?"  ✓":"")+(inbox[name]?" · "+inbox[name]+" ✉":""),()=>select(name));
      row.append(choose);
      if(!d && !pass){
        const drop=button("Forget",()=>forget(name));
        drop.setAttribute("aria-label","Forget "+name+" on this phone");
        row.append(drop);
      }
      candidates.append(row);
    }
    if(!dialog.open) dialog.showModal();
  }
  add.onsubmit=e=>{
    e.preventDefault();
    const n=input.value.normalize().replace(/[\p{Cc}\p{Cf}]/gu,"").trim().replace(/\s+/g," ");
    const list=names();
    if(!n || /[<>]/.test(n) || window.pikaraokeConfig.systemSingers.includes(fold(n))) {
      help.textContent="Choose another singer name.";return;
    }
    if(list.some(x=>fold(x)===fold(n))) {help.textContent="That singer is already here. Tap their name.";return;}
    if(list.length>=20){help.textContent="This phone can hold 20 singers.";return;}
    if(active())setOperator(operator());
    if(!persist(list.concat(n)))return;
    refresh();select(n);
  };
  dialog.querySelector("[data-close]").onclick=()=>dialog.close();
  dialog.onclose=()=>{if(!dialog.open){pending?.reject();pending=null;}};
  singer.onclick=()=>open();
  who.onclick=()=>open(null,true);
  function updateTurn(np){
    if (!np) return;
    const row=strip.querySelector("#family-turn");
    const text=[];
    if(np.party_break) text.push(np.now_playing || np.now_loading ? "Break after song" : "Party Break");
    if (np.now_playing || np.now_loading) text.push((np.now_loading?"Loading · ":"On stage · ")+(np.now_playing_user||np.now_playing||np.now_loading));
    if(np.up_next) text.push("Up next · "+(np.next_user||np.up_next));
    row.hidden=!text.length;
    row.textContent=text.join("    /    ");
    if(next!==np.next_user){next=np.next_user;refresh();}
  }
  // The sticky banner and Home share a single snapshot. A socket update
  // supersedes any slower HTTP reply, including one from a previous page.
  let revision=0, reading=false;
  function applyTurn(np){
    revision++;
    reading=false;
    updateTurn(np);
    window.clubRemote?.turn(np);
    document.getElementById("focus-slot")?.showTurn?.(np);
  }
  function reloadTurn(){
    if(reading) return;
    const version=++revision;
    reading=true;
    $.ajax({url:window.pikaraokeConfig.basePath+"/api/now_playing",timeout:6000})
      .done(data=>{if(version===revision) applyTurn(data);})
      .always(()=>{if(version===revision) reading=false;});
  }
  $(()=>{
    window.socket?.on("now_playing",applyTurn);
    window.socket?.on("connect",reloadTurn);
    window.addEventListener("online",reloadTurn);
    window.socket?.on("disconnect",()=>{revision++;reading=false;});
    if(!document.getElementById("focus-slot")) reloadTurn();
    document.addEventListener("visibilitychange",()=>{
      if(document.hidden) return;
      reloadTurn();
      // A pending Socket.IO handshake is already active on return to the tab.
      if(!window.socket?.connected && !window.socket?.active) window.socket?.connect();
    });
    // Keep shared participants available while a parent searches or browses.
    setInterval(async()=>{
      if(document.hidden || names().length<2 || document.getElementById("party-tools")) return;
      try {
        const r=await fetch(window.pikaraokeConfig.basePath+"/api/party/phone",{
          method:"POST",headers:{"Content-Type":"application/json","X-Party":"1"},
          body:JSON.stringify({action:"status"})});
        if(r.ok)window.clubFamily.status(await r.json());
      }catch {}
    },20000);
  });
  dialog.querySelector("[data-edit]").onclick=()=>{
    dialog.close();
    document.getElementById("current-user").click();
  };
  window.clubFamily={
    names,refresh,operator,open,reloadTurn,
    switchSinger(name){if(names().includes(name)) change(name);},
    remember(name){setOperator(operator()||name);if(saved.length && !saved.some(n=>fold(n)===fold(name)))persist(saved.concat(name));refresh();},
    replace(old,n){if(!n || fold(old)!==fold(n))leave(old);if(operator()===old)setOperator(n||"");persist(saved.filter(v=>fold(v)!==fold(old) && (!n||fold(v)!==fold(n))).concat(n?[n]:[]));},
    choose(track){const d=$.Deferred();open(d,false,track);return d;},
    status(data){inbox=data.family_inbox||{};refresh();}
  };
  window.addEventListener("storage",e=>{if(e.key===key || e.key===operatorKey) reloadIdentity();});
  window.addEventListener("pageshow",()=>{if(shown!==active())reloadIdentity();});
  document.addEventListener("visibilitychange",()=>{if(!document.hidden&&shown!==active())reloadIdentity();});
  refresh();
})();
