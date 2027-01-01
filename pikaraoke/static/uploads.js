// Owned by the browser tab. Pages subscribe to transfers but never own their lifetime.
// Files and receipts stay in memory only. The server checks permissions on each POST.
window.createClubUploads = function (base) {
  const channels = new Map();
  const events = new EventTarget();
  const size = n => n < 1048576 ? Math.round(n/1024)+" KiB" : (n/1048576).toFixed(1)+" MiB";
  const bytes = item => size(item.loaded)+" of "+size(item.total);
  const percent = item => Math.floor(100*item.loaded/item.total);
  const busy = () => [...channels.values()].some(c=>c.active);
  const warn = e => { e.preventDefault(); e.returnValue=true; };
  function emit(progress=false) {
    if (!progress) {
      if (busy()) window.addEventListener("beforeunload",warn);
      else window.removeEventListener("beforeunload",warn);
    }
    events.dispatchEvent(new Event(progress?"progress":"change"));
  }
  function subscribe(fn,signal) {
    for (const type of ["progress","change"]) events.addEventListener(type,fn,{signal});
  }
  function channel(kind) {
    if (channels.has(kind)) return channels.get(kind);
    const photo=kind==="photo", guest=kind==="guest";
    const state = {kind,items:[],active:null,message:"",cancel,submit,retry,clear};
    channels.set(kind,state);
    let canceled=false, denied=false, xhr;

    function clear(item) {
      if (state.active) return;
      state.items = state.items.filter(i=>i!==item);
      if (!state.items.length) state.message="";
      emit();
    }
    function cancel() {
      if (!state.active) return;
      canceled=true;
      if (state.active.loaded < state.active.total) xhr?.abort();
    }
    function submit(files) {
      if (state.active || !files.length) return;
      const failed = state.items.filter(i=>i.error && !photo);
      const limit = guest ? 24 : 100;
      if (files.length+failed.length>limit) throw Error("Choose up to "+limit+" videos or clear earlier failures.");
      const batch = files.map(file=>({
        file,name:photo?"Party selfie":file.name,state:"Waiting",total:file.size,loaded:0
      }));
      state.items=failed.concat(batch);
      return run(batch);
    }
    function retry(item) {
      if (!state.active && state.items.includes(item) && item.error && item.file) return run([item]);
    }
    function send(item) {
      const file=item.file;
      const valid=guest ? /\.(mp4|m4v|mov|webm)$/i : /\.(mp4|m4v|webm)$/i;
      if (!photo && (!valid.test(file.name) || file.size<=12 || file.size>2*1024**3)) {
        item.file=null;
        throw Error(file.size>2*1024**3 ? "Over 2 GiB. Choose a smaller video." :
          guest ? "Choose a complete MP4, MOV, M4V or WebM video." : "Choose a complete MP4, M4V or WebM video.");
      }
      const url = photo ? "selfies/submit" : guest ?
        "reels/submit?format="+file.name.split(".").pop().toLowerCase() :
        "reels/upload?name="+encodeURIComponent(file.name);
      const interrupted = "Connection interrupted. Check Wi-Fi and confirm arrival before retrying.";
      let timer;
      return new Promise((resolve,reject)=>{
        xhr=new XMLHttpRequest();
        let stalled=false;
        function arm() {
          clearTimeout(timer);
          timer=setTimeout(()=>{stalled=true;xhr.abort();},guest && item.loaded===item.total ? 180000 : 90000);
        }
        xhr.open("POST",base+"/api/"+url);
        xhr.setRequestHeader(photo?"X-Party-Photo":"X-Club-Reels","1");
        xhr.responseType="json";
        xhr.upload.onprogress=e=>{
          item.loaded=Math.min(item.total,e.loaded);
          if (item.loaded===item.total) item.state="Processing";
          arm();
          emit(true);
        };
        xhr.onerror=()=>reject(Error(interrupted));
        xhr.onabort=()=>reject(Error(stalled?interrupted:"Upload canceled."));
        xhr.onload=()=>{
          const {status,response}=xhr;
          if (status===403) {
            denied=true;
            return reject(Error(photo || guest ? "Uploads closed. Ask the host to reopen them." : "Sign in as host under Settings → Admin."));
          }
          if (photo && status===409) return reject(Error("Gallery full. Ask the host to make space."));
          if (status===413) return reject(Error(photo?"Photo too large.":"Over 2 GiB. Choose a smaller video."));
          if (guest || photo ? status!==201 || !response?.submitted || (guest && !response.receipt) :
              status!==200 || !response?.key)
            return reject(Error(response?.error || interrupted));
          resolve(response);
        };
        xhr.onloadend=()=>clearTimeout(timer);
        arm();
        xhr.send(file);
      }).finally(()=>{clearTimeout(timer);xhr=null;});
    }
    async function run(batch) {
      canceled=false;
      denied=false;
      state.message="";
      for (const [i,item] of batch.entries()) {
        if (canceled || denied) {item.state="Stopped";item.error="Not sent";continue;}
        state.active=item;
        Object.assign(item,{position:(i+1)+" of "+batch.length,state:"Uploading",error:"",loaded:0});
        emit();
        try {
          const result = await send(item);
          item.loaded=item.total;
          item.state="In review";
          if (guest) {
            item.receipt=result.receipt.toUpperCase();
            item.state+=" · "+item.receipt;
          }
          if (!photo && !guest) item.saved=result;
          item.file=null;
        } catch (err) {
          item.state=canceled?"Canceled":"Failed";
          item.error=err.message;
        }
      }
      state.active=null;
      const failed=batch.filter(i=>i.error);
      state.message=denied ? failed.find(i=>i.state==="Failed")?.error || "Uploads closed." :
        failed.length && batch.length===1 ? failed[0].error :
        canceled ? "Upload canceled. Retry individual files below." :
        photo ? "Sent! The host gets the first look." :
        (batch.length-failed.length)+" in private review. "+
        (failed.length ? failed.length+" need attention." : guest ? "The host gets the first look." : "Approve and save when ready.");
      emit();
      return state.message;
    }
    return state;
  }
  return {channel,channels,subscribe,busy,bytes,percent};
};

(() => {
  const dialog=document.getElementById("upload-details");
  if (!dialog || window.clubUploads) return;
  const uploads=window.clubUploads=window.createClubUploads(window.pikaraokeConfig.basePath);
  const entries=dialog.querySelector("section");
  const dismiss=dialog.querySelector("[data-dismiss]");
  const chips=document.querySelectorAll("[data-upload-indicator]");
  const node=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text});
  function button(label,fn) {
    const el=node("button",label);
    el.type="button";
    el.onclick=fn;
    return el;
  }
  const rows=new Map();
  function draw(event) {
    const all=[...uploads.channels.values()];
    const items=all.flatMap(c=>c.items);
    const running=all.filter(c=>c.active);
    const active=running[0]?.active;
    const errors=items.filter(i=>i.error).length;
    const done=items.length-errors;
    const pct=active ? uploads.percent(active) : 100;
    const label=active ? (running.length>1 ? running.length+" uploads" :
      running[0].kind==="photo" ? "Selfie" : "Video "+active.position)+" · "+(pct===100?"Processing":pct+"%") :
      errors ? errors+" need attention" : done+" sent for review";
    for (const chip of chips) {
      chip.hidden=!items.length;
      chip.querySelector("span").textContent=label;
      chip.style.setProperty("--sent",pct+"%");
      chip.classList.toggle("issue",!active && !!errors);
    }
    if (!dialog.open) return;
    if (event?.type!=="progress") {
      entries.replaceChildren();
      rows.clear();
      for (const c of all) for (const item of c.items) {
        const row=node("article","");
        const line=node("p","");
        row.append(node("strong",item.name),line);
        if (c.active===item) {
          const bar=document.createElement("progress");
          bar.setAttribute("aria-label",item.name);
          bar.max=100;
          const cancel=button("Cancel upload",c.cancel);
          rows.set(item,{bar,line,cancel});
          row.append(bar,cancel);
        } else {
          line.textContent=item.state;
          if (item.error) {
            row.append(node("small",item.error));
            if (!c.active) {
              if (item.file) row.append(button("Retry",()=>c.retry(item)));
              row.append(button("Clear",()=>c.clear(item)));
            }
          }
        }
        entries.append(row);
      }
      dismiss.hidden=!!active;
      if (!items.length) dialog.close();
    }
    for (const [item,{bar,line,cancel}] of rows) {
      bar.value=uploads.percent(item);
      line.textContent=item.state+" · "+bar.value+"% · "+uploads.bytes(item);
      cancel.disabled=bar.value===100;
    }
  }
  for (const chip of chips) chip.onclick=()=>{dialog.showModal();draw();};
  dialog.querySelector("[data-hide]").onclick=()=>dialog.close();
  dismiss.onclick=()=>{
    if (uploads.busy()) return;
    for (const c of uploads.channels.values()) for (const item of c.items) c.clear(item);
  };
  uploads.subscribe(draw);
})();
