window.initReelEditor = () => {
  const panel = document.getElementById("reel-editor");
  if (!panel) return;
  const api = window.pikaraokeConfig.basePath + "/api/reels/";
  const get = name => panel.querySelector("[data-reel=" + name + "]");
  const list = get("list"), status = get("status"), enabled = get("enabled");
  let files, version, baseline, busy = false;
  let shelved = new Set(), preview, tasks = [], canceled = false, shown = 5;
  const headers = {"X-Club-Reels":"1"};
  const node = (tag,text,cls="") => {
    const n = document.createElement(tag);
    n.textContent = text;
    n.className = cls;
    return n;
  };
  async function request(url, options) {
    let res;
    try { res = await fetch(api+url,options); }
    catch { throw Error("Couldn’t reach the Mac. Check Wi-Fi, then refresh the review list."); }
    if (res.status === 403) throw Error("Set a host password and sign in first.");
    if (res.status === 413) throw Error("Over 2 GiB. Copy this file into the Mac folder instead.");
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw Error(data.error || "Check the video format and section times, then try again.");
    }
    return res.json();
  }
  async function run(task) {
    if (busy) return;
    busy = true;
    get("controls").disabled = true;
    status.textContent = "One moment…";
    get("saved").textContent = "";
    try { status.textContent = await task(); }
    catch (e) { status.textContent = get("saved").textContent = e.message; }
    finally { busy = false; get("controls").disabled = false; }
  }
  function seconds(text) {
    const values = text.trim().split(":");
    if (!text.trim()) return 0;
    if (values.length > 3 || values.some((v,i) => !/^\d+$/.test(v) || (i && +v>59)))
      throw Error("Enter seconds or a time like 2:30 or 1:02:30.");
    return values.reduce((a,n) => a*60 + Number(n),0);
  }
  const clock = s => Math.floor(s/60)+":"+String(s%60).padStart(2,"0");
  function releasePreview() {
    if (!preview) return;
    preview.pause();
    preview.removeAttribute("src");
    preview.load();
    preview.remove();
    preview = null;
  }
  function action(label, icon, fn, primary=false) {
    const button = node("button",label,"button" + (primary ? " is-primary" : ""));
    button.type = "button";
    const mark = node("i","","ph ph-"+icon+" mr-1");
    mark.setAttribute("aria-hidden","true");
    button.prepend(mark);
    button.onclick = fn;
    return button;
  }
  function watch(key, parent) {
    const close = preview?.parentNode === parent;
    releasePreview();
    if (close) return;
    const video = document.createElement("video");
    preview = video;
    video.controls = video.playsInline = video.muted = true;
    video.setAttribute("aria-label", "Private preview of " + files[key]);
    video.onerror = () => {
      if (preview === video) status.textContent = "Unable to preview. Check the format and host sign-in.";
    };
    video.src = api+"preview/"+encodeURIComponent(key);
    parent.append(video);
    video.play().catch(()=>{ /* Native controls remain available. */ });
  }
  function redraw() {
    releasePreview();
    const choices = Array.from(list.querySelectorAll("select"), s=>s.value);
    for (const task of tasks) {
      if (task.key) task.state = shelved.has(task.key) ? "Set aside" : choices.includes(task.key) ? "In rotation draft" : "In review";
    }
    renderBatch();
    const free = Object.keys(files).filter(k=>!choices.includes(k));
    const pending = free.filter(k=>!shelved.has(k)).reverse();
    const aside = free.filter(k=>shelved.has(k));
    get("count").textContent = String(pending.length);
    get("aside").hidden = !aside.length;
    get("aside-count").textContent = "("+aside.length+")";
    get("draft").textContent = choices.length+" section"+(choices.length===1?"":"s");
    get("add").disabled = !choices.length;
    get("jump").hidden = !choices.length;
    for (const [keys,box,hidden] of [[pending,get("review"),false],[aside,get("shelved"),true]]) {
      box.replaceChildren();
      for (const key of keys.slice(0,shown)) {
        const card = node("article","","reel-card");
        const name = node("strong",files[key].replace(/-[a-f0-9]{8}(?=\.[^.]+$)/,""));
        name.title = files[key];
        const buttons = node("div","","reel-tools");
        const flip = () => run(async()=>{
          const result = await request("review",{method:"POST",headers:{...headers,"Content-Type":"application/json"},
            body:JSON.stringify({file:key,shelved:!hidden})});
          shelved = new Set(result.shelved);
          redraw();
          return hidden ? "Back in review." : "Set aside. The original stays on the Mac.";
        });
        buttons.append(action("Preview","play-circle",()=>watch(key,card)));
        if (!hidden) buttons.append(action("Approve","check",()=>run(()=>{
          if (list.childElementCount >= 100) throw Error("Remove a section first. The limit is 100.");
          if (key === "club-orbit-v1") add({file:key,turn:8});
          else add({file:key,turn:30,sky:true});
          redraw();
          get("saved").textContent = "Approved for this draft. Save rotation to apply.";
          return "Approved for the draft. Save rotation when ready.";
        }),true));
        buttons.append(action(hidden?"Restore":"Set aside",hidden?"arrow-u-up-left":"archive",flip));
        card.append(name,buttons);
        box.append(card);
      }
      if (keys.length > shown) box.append(action("Show more ("+(keys.length-shown)+")","caret-down",()=>{
        shown+=10;
        redraw();
      }));
    }
    if (!pending.length) get("review").append(node("p","All caught up. New videos will appear here.","reel-empty"));
    // A second section can reuse any approved draft video, never a pending item.
    for (const select of list.querySelectorAll("select")) {
      const key = select.value;
      select.replaceChildren();
      for (const value of new Set(choices)) select.add(new Option(files[value] || "Missing file • remove section",value));
      select.value = key;
    }
  }
  function add(c) {
    const row = node("div","","box p-3 mb-3");
    const select = node("select","","input mb-2");
    select.setAttribute("aria-label","Video");
    for (const [id,name] of Object.entries(files)) select.add(new Option(name,id));
    if (c.file && !files[c.file]) select.add(new Option("Missing file • replace or remove",c.file));
    if (!select.options.length) throw Error("Upload a video or add one to the folder first.");
    select.value = c.file || select.options[0].value;
    row.append(select);
    const times = node("div","","reel-times");
    function field(label,value) {
      const wrap = node("label",label);
      const input = node("input","","input");
      input.placeholder = "0:00";
      input.value = value ? clock(value) : "";
      wrap.append(input);
      times.append(wrap);
      return input;
    }
    const start = field("Start",c.start), end = field("Stop",c.end), turn = field("Per turn",c.turn);
    const label = node("label"," Full screen");
    const full = document.createElement("input");
    full.type = "checkbox";
    full.checked = !!c.full;
    label.prepend(full);
    const skyLabel = node("label"," Sky theater");
    const sky = document.createElement("input");
    sky.type="checkbox";
    sky.checked=!!c.sky;
    skyLabel.prepend(sky);
    skyLabel.className="mr-4";
    sky.onchange = () => { if (sky.checked) full.checked=false; };
    full.onchange = () => { if (full.checked) sky.checked=false; };
    row.append(times,skyLabel,label);
    const buttons = node("div","","mt-2");
    function button(text,fn) {
      const b = node("button",text,"button is-small mr-2");
      b.type = "button";
      b.onclick = fn;
      buttons.append(b);
    }
    button("↑ Earlier",() => row.previousElementSibling?.before(row));
    button("↓ Later",() => row.nextElementSibling?.after(row));
    button("Preview",() => watch(select.value,row));
    button("Remove",() => {row.remove();redraw();});
    row.append(buttons);
    row.read = () => {
      const clip = {file:select.value,start:seconds(start.value),end:seconds(end.value),
        turn:seconds(turn.value),full:full.checked,sky:sky.checked};
      if (clip.end && clip.end <= clip.start) throw Error("Stop must be later than start.");
      return clip;
    };
    select.onchange = redraw;
    list.append(row);
  }
  function rotation() {
    return {enabled:enabled.checked,gap:seconds(get("gap").value),
      clips:Array.from(list.children,row => row.read())};
  }
  function render(data) {
    files = {...data.sample, ...data.files};
    shelved = new Set(data.shelved);
    version = data.version;
    enabled.checked = data.enabled;
    get("gap").value = clock(data.gap);
    get("folder").textContent = data.folder;
    get("access").textContent = data.connected ?
      "Using the Mac’s linked Google account. Only import videos you have permission to share." :
      "Use a downloadable link that works signed out. For restricted files, connect Drive on the Mac.";
    list.replaceChildren();
    data.clips.forEach(add);
    redraw();
    baseline = JSON.stringify(rotation());
    get("controls").hidden = false;
  }
  async function follow(job) {
    while (job?.running && panel.isConnected) {
      const size = n => (n/1048576).toFixed(1) + " MiB";
      status.textContent = "Downloading on the Mac… " + size(job.received) +
        (job.total ? " of " + size(job.total) : "") + ". You can leave this page.";
      await new Promise(resolve => setTimeout(resolve,1500));
      job = await request("drive");
    }
    if (!panel.isConnected) return "";
    const data = await request("edit");
    render(data);
    if (job?.error) throw Error(job.error);
    if (!job?.name) return "Check the saved rotation below.";
    return "Downloaded for private review. Approve and save to share.";
  }
  panel.ontoggle = () => {
    if (!panel.open) {releasePreview();return;}
    if (files) return;
    run(async () => {
      const data = await request("edit");
      render(data);
      if (data.job?.running) return follow(data.job);
      return data.job?.error || "Review privately before sharing on the TV.";
    });
  };
  get("jump").onclick = () => get("rotation").scrollIntoView({block:"start"});
  get("drive").onclick = () => {
    const box = get("drive-form");
    box.hidden = !box.hidden;
    if (!box.hidden) get("link").focus();
  };
  get("refresh").onclick = () => run(async()=>{
    if (baseline !== JSON.stringify(rotation()) && !confirm("Discard unsaved section edits and reload the Mac’s rotation?")) return "Kept your edits.";
    render(await request("edit"));
    return "Review list updated.";
  });
  get("import").onclick = () => run(async () => {
    const url = get("link").value.trim();
    if (!url) throw Error("Paste a Google Drive file link first.");
    if (baseline !== JSON.stringify(rotation())) throw Error("Save your section changes before importing.");
    const job = await request("drive",{method:"POST",headers:{...headers,"Content-Type":"application/json"},
      body:JSON.stringify({url,version})});
    get("link").value = "";
    return follow(job);
  });
  get("add").onclick = () => run(() => { add({file:list.querySelector("select").value,turn:30,sky:true}); redraw(); return "Section added. Save when ready."; });
  function upload(file, position) {
    const transfer = get("transfer"), progress = get("progress"), cancel = get("cancel");
    const interrupted = "Connection interrupted. Check the Mac video folder before retrying.";
    const label = position + " · " + file.name;
    return new Promise((resolve,reject) => {
      const xhr = new XMLHttpRequest();
      let stalled = false, timer;
      const arm = () => {
        clearTimeout(timer);
        timer = setTimeout(() => { stalled = true; xhr.abort(); }, 90000);
      };
      xhr.open("POST",api+"upload?name="+encodeURIComponent(file.name));
      xhr.setRequestHeader("X-Club-Reels","1");
      xhr.responseType = "json";
      xhr.upload.onprogress = e => {
        arm();
        progress.value = Math.min(100,Math.floor(100*e.loaded/file.size));
        status.textContent = progress.value===100 ? "Saving on the Mac… " + label :
          "Uploading " + label + " · " + progress.value + "%";
      };
      xhr.onerror = () => reject(Error(interrupted));
      xhr.onabort = () => reject(Error(stalled ? interrupted : "Upload canceled. Check the folder if the transfer was nearly finished."));
      xhr.onload = () => {
        if (xhr.status===403) return reject(Error("Sign in as host under Settings → Admin."));
        if (xhr.status===413) return reject(Error("Over 2 GiB. Copy it to the Mac video folder instead."));
        if (xhr.status!==200 || !xhr.response?.key)
          return reject(Error(xhr.response?.error || interrupted));
        resolve(xhr.response);
      };
      xhr.onloadend = () => clearTimeout(timer);
      cancel.onclick = () => {canceled = true; xhr.abort();};
      progress.value = 0;
      transfer.hidden = false;
      status.textContent = "Uploading " + label + " · Keep Home open.";
      status.scrollIntoView?.({block:"nearest"});
      xhr.send(file);
      arm();
    }).finally(() => {
      cancel.onclick = null;
      transfer.hidden = true;
    });
  }
  function renderBatch() {
    const box = get("batch");
    box.replaceChildren();
    for (const item of tasks) {
      const row = node("div","","reel-job");
      row.append(node("span",item.name), node("strong",item.state));
      if (item.error) {
        row.append(node("small",item.error));
        if (item.file) row.append(action("Retry","arrow-clockwise",()=>run(()=>transferFiles([item]))));
        row.append(action("Clear","x",()=>{
          if (busy) return;
          tasks = tasks.filter(t=>t!==item);
          renderBatch();
        }));
      }
      box.append(row);
    }
  }
  async function transferFiles(batch) {
    canceled = false;
    for (const [i,item] of batch.entries()) {
      if (!panel.isConnected) return "";
      if (canceled) {item.state="Stopped";item.error="Not sent";continue;}
      item.state="Uploading";
      item.error="";
      renderBatch();
      try {
        const file = item.file;
        if (!/\.(mp4|m4v|webm)$/i.test(file.name) || file.size <= 12 || file.size > 2*1024**3) {
          item.file = null;
          throw Error(file.size > 2*1024**3 ? "Over 2 GiB. Copy it to the Mac instead." :
            "Choose a complete MP4, M4V or WebM video.");
        }
        const result = await upload(file,(i+1)+" of "+batch.length);
        if (!panel.isConnected) return "";
        files[result.key] = result.name;
        item.key=result.key;
        item.state="In review";
        item.file=null;
        redraw();
      } catch (err) {
        item.error=err.message;
        item.state=canceled?"Canceled":"Failed";
      }
    }
    renderBatch();
    // Keep tall batches from pushing the review controls off screen.
    tasks = tasks.filter(item=>item.error);
    renderBatch();
    const failed = batch.filter(t=>t.error);
    if (failed.length===1 && batch.length===1) return failed[0].error;
    if (canceled) return "Upload canceled. Retry individual files below.";
    return (batch.length-failed.length)+" in private review. "+
      (failed.length ? failed.length+" need attention." : "Approve and save when ready.");
  }
  get("upload").onchange = e => run(async () => {
    const batch = Array.from(e.target.files,file=>({name:file.name,file,state:"Waiting"}));
    e.target.value="";
    tasks=tasks.filter(item=>item.error);
    if (tasks.length+batch.length>100) throw Error("Choose up to 100 videos or clear earlier failures.");
    tasks.push(...batch);
    releasePreview();
    return transferFiles(batch);
  });
  get("save").onclick = () => run(async () => {
    const data = rotation();
    const clips = data.clips;
    if (!clips.length && enabled.checked) throw Error("Add a section or uncheck Play videos.");
    const saved = await request("save",{method:"POST",headers:{...headers,"Content-Type":"application/json"},
      body:JSON.stringify({...data,version})});
    version = saved.version;
    baseline = JSON.stringify(data);
    tasks = tasks.filter(item=>item.error);
    renderBatch();
    return get("saved").textContent = enabled.checked ? "Saved. Videos will play between songs." : "Saved. Video sharing is off.";
  });
};
