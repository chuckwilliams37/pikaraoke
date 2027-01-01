window.initReelEditor = () => {
  const guest = document.getElementById("guest-videos");
  const panel = guest || document.getElementById("reel-editor");
  if (!panel) return;
  const api = window.pikaraokeConfig.basePath + "/api/reels/";
  const get = name => panel.querySelector("[data-reel=" + name + "]");
  const list = get("list"), status = get("status"), enabled = get("enabled");
  let files, version, baseline, busy = false;
  let shelved = new Set(), preview, tasks = [], shown = 5;
  let pending = {}, inbox, active, selection = [], generation = 0, timer;
  const uploads = window.clubUploads;
  const transfer = uploads.channel(guest ? "guest" : "host");
  const size = n => n < 1048576 ? Math.round(n/1024)+" KiB" : (n/1048576).toFixed(1)+" MiB";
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
    catch { throw Error("Couldn’t reach the host computer. Check Wi-Fi, then refresh the review list."); }
    if (res.status === 403) throw Error("Set a host password and sign in first.");
    if (res.status === 413) throw Error("Over 2 GiB. Copy this file into the video folder instead.");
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
    finally {
      busy = false;
      get("controls").disabled = !!transfer.active || (guest ? !inbox?.enabled : false);
      indicator();
    }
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
  function title(name) {
    const match = /^Guest-([a-f0-9]{6})[a-f0-9]{10}\.(mp4|webm)$/.exec(name);
    return match ? "Guest · "+match[1].toUpperCase()+" · Silent copy" : name;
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
  function approve(key) {
    return action("Approve","check",()=>run(()=>{
      if (list.childElementCount >= 100) throw Error("Remove a section first. The limit is 100.");
      if (key === "club-orbit-v1") add({file:key,turn:8});
      else add({file:key,turn:30,sky:true});
      redraw();
      get("saved").textContent = "Approved for this draft. Save rotation to apply.";
      return "Approved for the draft. Save rotation when ready.";
    }),true);
  }
  function indicator() {
    const label = get("indicator");
    if (!label) return;
    const badges = [];
    if (active) badges.push(active);
    if (guest) {
      if (!inbox?.enabled) badges.push("Uploads closed");
      else if (!active) badges.push(tasks.some(t=>t.error) ? "Check upload results" :
        tasks.some(t=>t.receipt) ? "Sent for review" : "Host reviews first");
    } else if (inbox) {
      if (!active && inbox.transfers.length) badges.push("Receiving "+inbox.transfers.map(percent).join(" / "));
      const count = Object.keys(pending).length;
      if (count) badges.push(count+" guest video"+(count===1?"":"s")+" to review");
      else if (inbox.enabled) badges.push("Guest uploads open");
    }
    label.textContent = badges.join(" · ");
    const ready = document.querySelector("#party-ready [data-video-summary]");
    if (ready) ready.textContent = label.textContent;
  }
  function percent(job) {
    return job.checking ? "Processing" : job.total ?
      Math.floor(100*job.received/job.total)+"%" : size(job.received);
  }
  function incoming(jobs) {
    for (const box of document.querySelectorAll("[data-incoming]")) {
      box.hidden = !jobs.length;
      box.replaceChildren();
      jobs.forEach((job,i)=>{
        const name = (job.guest ? "Guest" : "Host")+" video "+(i+1);
        const line = node("p","");
        line.append(node("span",name),node("b",percent(job)));
        const bar = node("progress","","progress is-link is-small mt-1 mb-2");
        bar.setAttribute("aria-label",name);
        if (job.total && !job.checking) {
          bar.max = job.total;
          bar.value = job.received;
        }
        box.append(line,bar);
      });
    }
  }
  // Merge arrivals without reloading the draft or interrupting an open preview.
  function guestCards() {
    const box = get("pending");
    if (!box || !files) return;
    const choices = Array.from(list.querySelectorAll("select"),s=>s.value);
    const keys = Object.keys(pending).filter(k=>!choices.includes(k));
    for (const card of [...box.children]) {
      if (!keys.includes(card.dataset.key)) {
        if (card.contains(preview)) releasePreview();
        card.remove();
      }
    }
    for (const key of keys) {
      if ([...box.children].some(card=>card.dataset.key===key)) continue;
      const card = node("article","","reel-card");
      card.dataset.key = key;
      const buttons = node("div","","reel-tools");
      const code = pending[key].slice(6,12).toUpperCase();
      const discard = action("Delete","trash",()=>run(async()=>{
        if (!confirm("Delete guest video "+code+" from the host computer? This cannot be undone.")) return "Kept for review.";
        await manage("discard",key);
        return "Guest video deleted.";
      }));
      buttons.append(action("Preview","play-circle",()=>watch(key,card)),approve(key),discard);
      card.append(node("strong",title(pending[key])),buttons);
      box.prepend(card);
    }
    const other = Object.keys(files).filter(k=>!choices.includes(k) && !shelved.has(k) && !(k in pending));
    get("count").textContent = String(other.length+keys.length);
    const empty = get("review").querySelector(".reel-empty");
    if (empty) empty.hidden = !!keys.length;
  }
  function syncInbox(data) {
    if (!panel.isConnected) return;
    inbox = data;
    const count = Object.keys(data.pending || {}).length;
    document.getElementById("phone-guide")?.update?.({videos:{enabled:data.enabled,waiting:count}});
    if (guest) {
      panel.hidden = !data.enabled && !transfer.active && !busy && !tasks.length && !selection.length;
      get("controls").disabled = busy || !!transfer.active || !data.enabled;
      for (const b of get("batch").querySelectorAll("[data-retry]")) b.disabled = !data.enabled;
    } else {
      if (!data.pending) {
        get("gate").hidden = true;
        incoming([]);
        return;
      }
      get("gate").hidden = false;
      get("switch").textContent = data.enabled ? "Close guest uploads" : "Open guest uploads for 4 hours";
      get("gate-note").textContent = data.enabled ?
        "Open · "+data.minutes+" min left. Closing stops new and unfinished uploads. Saved submissions stay private for review." :
        "Let anyone on this network send silent videos from Home. Only a host can review and share them.";
      get("storage").textContent = count+" of 24 waiting · "+size(data.used)+" of 4 GiB";
      incoming(data.transfers);
      if (files) {
        for (const key of Object.keys(pending)) if (!(key in data.pending)) delete files[key];
        Object.assign(files,data.pending);
      }
      pending = data.pending;
      guestCards();
    }
    indicator();
  }
  function schedule(delay=120) {
    clearTimeout(timer);
    timer = setTimeout(refreshInbox,delay);
  }
  async function refreshInbox() {
    const id = ++generation;
    try {
      if (!document.hidden) {
        const data = await request("guests");
        if (id===generation) syncInbox(data);
      }
    } catch { /* Retry after reconnect or on the next poll. */ }
    finally {
      if (panel.isConnected && id===generation) schedule(inbox?.transfers?.length ? 1000 : 20000);
    }
  }
  async function manage(action,file) {
    const data = await request("guests",{method:"POST",headers:{...headers,"Content-Type":"application/json"},
      body:JSON.stringify({action,file})});
    generation++;
    syncInbox(data);
    schedule();
  }
  function listen() {
    const signal = window.pageSignal();
    for (const event of ["connect","video_inbox",...(guest?[]:["video_transfer"])])
      window.onPageSocket(event,()=>schedule());
    document.addEventListener("visibilitychange",()=>{if(!document.hidden) schedule();},{signal});
    signal.addEventListener("abort",()=>{
      generation++;
      clearTimeout(timer);
      releasePreview();
    },{once:true});
    refreshInbox();
  }
  function redraw() {
    releasePreview();
    const choices = Array.from(list.querySelectorAll("select"), s=>s.value);
    renderBatch();
    const free = Object.keys(files).filter(k=>!choices.includes(k) && !(k in pending));
    const unreviewed = free.filter(k=>!shelved.has(k)).reverse();
    const aside = free.filter(k=>shelved.has(k));
    get("count").textContent = String(unreviewed.length);
    get("aside").hidden = !aside.length;
    get("aside-count").textContent = "("+aside.length+")";
    get("draft").textContent = choices.length+" section"+(choices.length===1?"":"s");
    get("add").disabled = !choices.length;
    get("jump").hidden = !choices.length;
    for (const [keys,box,hidden] of [[unreviewed,get("review"),false],[aside,get("shelved"),true]]) {
      box.replaceChildren();
      for (const key of keys.slice(0,shown)) {
        const card = node("article","","reel-card");
        const name = node("strong",title(files[key]).replace(/-[a-f0-9]{8}(?=\.[^.]+$)/,""));
        name.title = files[key];
        const buttons = node("div","","reel-tools");
        const flip = () => run(async()=>{
          const result = await request("review",{method:"POST",headers:{...headers,"Content-Type":"application/json"},
            body:JSON.stringify({file:key,shelved:!hidden})});
          shelved = new Set(result.shelved);
          redraw();
          return hidden ? "Back in review." : "Set aside. The original stays on the host computer.";
        });
        buttons.append(action("Preview","play-circle",()=>watch(key,card)));
        if (!hidden) buttons.append(approve(key));
        buttons.append(action(hidden?"Restore":"Set aside",hidden?"arrow-u-up-left":"archive",flip));
        card.append(name,buttons);
        box.append(card);
      }
      if (keys.length > shown) box.append(action("Show more ("+(keys.length-shown)+")","caret-down",()=>{
        shown+=10;
        redraw();
      }));
    }
    if (!unreviewed.length) get("review").append(node("p","All caught up. New videos will appear here.","reel-empty"));
    guestCards();
    // A second section can reuse any approved draft video, never a pending item.
    for (const select of list.querySelectorAll("select")) {
      const key = select.value;
      select.replaceChildren();
      for (const value of new Set(choices)) select.add(new Option(title(files[value]) || "Missing file • remove section",value));
      select.value = key;
    }
  }
  function add(c) {
    const row = node("div","","box p-3 mb-3");
    const select = node("select","","input mb-2");
    select.setAttribute("aria-label","Video");
    for (const [id,name] of Object.entries(files)) select.add(new Option(title(name),id));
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
    pending = data.guests?.pending || {};
    files = {...data.sample, ...data.files, ...pending};
    shelved = new Set(data.shelved);
    version = data.version;
    enabled.checked = data.enabled;
    get("gap").value = clock(data.gap);
    get("folder").textContent = data.folder;
    get("access").textContent = data.connected ?
      "Using the host’s linked Google account. Only import videos you have permission to share." :
      "Use a downloadable link that works signed out. For restricted files, connect Drive on macOS or upload a local copy.";
    list.replaceChildren();
    data.clips.forEach(add);
    redraw();
    baseline = JSON.stringify(rotation());
    get("controls").hidden = false;
  }
  async function follow(job) {
    while (job?.running && panel.isConnected) {
      status.textContent = "Downloading on the host computer… " + size(job.received) +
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
  let lastItems, lastActive, lastCount;
  // The queue owns the XHR and files across page changes. This page is only a view.
  function showTransfers() {
    const item=transfer.active;
    const count=transfer.items.length;
    const changed=lastItems!==transfer.items || item!==lastActive || count!==lastCount;
    if (!changed && !item) return;
    lastItems=transfer.items;
    lastActive=item;
    lastCount=count;
    if (changed) {
      tasks=guest || item ? transfer.items : transfer.items.filter(t=>t.error);
      if (!guest && files && transfer.items.some(t=>t.saved && !files[t.saved.key])) {
        for (const t of transfer.items) if (t.saved) files[t.saved.key]=t.saved.name;
        redraw();
      } else renderBatch();
      get("controls").disabled=busy || !!item || (!!guest && !inbox?.enabled);
    }
    get("transfer").hidden=!item;
    active=null;
    if (item) {
      const pct=uploads.percent(item);
      active=item.position+" · "+(pct===100?"Processing":pct+"%");
      get("progress").value=pct;
      get("cancel").disabled=pct===100;
      const bytes=get("bytes");
      if (bytes) bytes.textContent=uploads.bytes(item)+" · "+pct+"% sent";
      status.textContent=(pct===100 ? (guest?"Making a silent copy… ":"Saving video… ") : "Uploading ")+item.position+" · "+item.name;
    } else if (!busy) status.textContent=transfer.message;
    indicator();
  }
  function send(files) {
    if (busy || transfer.active) return;
    releasePreview();
    try { return transfer.submit(files); }
    catch (err) { status.textContent=err.message; }
  }
  uploads.subscribe(showTransfers,window.pageSignal?.());
  get("cancel").onclick=transfer.cancel;
  showTransfers();
  function renderBatch() {
    const box = get("batch");
    box.replaceChildren();
    for (const item of tasks) {
      const row = node("div","","reel-job");
      row.append(node("span",item.name), node("strong",item.state));
      if (item.error) {
        row.append(node("small",item.error));
        if (item.file) {
          const retry = action("Retry","arrow-clockwise",()=>transfer.retry(item));
          retry.dataset.retry="";
          retry.disabled = guest ? !inbox?.enabled : false;
          row.append(retry);
        }
        row.append(action("Clear","x",()=>{
          if (!busy) transfer.clear(item);
        }));
      }
      box.append(row);
    }
  }
  if (guest) {
    get("upload").onchange = e=>{
      selection = Array.from(e.target.files,file=>({name:file.name,file,state:"Waiting"}));
      e.target.value="";
      if (selection.length + tasks.filter(t=>t.error).length>24) {
        selection = [];
        status.textContent="Choose up to 24 videos or clear earlier failures.";
      } else status.textContent="";
      get("send").disabled = !selection.length;
      get("selection").textContent = selection.map(t=>t.name+" ("+size(t.file.size)+")").join(" · ");
    };
    get("send").onclick = ()=>{
      if (!selection.length || !inbox?.enabled) return "Ask the host to open uploads.";
      const batch = selection;
      selection = [];
      get("selection").textContent="";
      get("send").disabled = true;
      return send(batch.map(t=>t.file));
    };
    listen();
    return;
  }
  if (get("gate")) {
    get("switch").onclick = async()=>{
      get("switch").disabled=true;
      try {
        await manage(inbox.enabled ? "close" : "open");
        get("gate-status").textContent="";
      } catch (e) { get("gate-status").textContent=e.message; }
      finally { get("switch").disabled=false; }
    };
    listen();
  }
  panel.ontoggle = () => {
    if (!panel.open) {releasePreview();return;}
    if (files) return;
    run(async () => {
      const data = await request("edit");
      render(data);
      if (data.job?.running) return follow(data.job);
      return data.job?.error || (transfer.active ? status.textContent : transfer.message) || "Review privately before sharing on the TV.";
    });
  };
  get("jump").onclick = () => get("rotation").scrollIntoView({block:"start"});
  get("drive").onclick = () => {
    const box = get("drive-form");
    box.hidden = !box.hidden;
    if (!box.hidden) get("link").focus();
  };
  get("refresh").onclick = () => run(async()=>{
    if (baseline !== JSON.stringify(rotation()) && !confirm("Discard unsaved section edits and reload the saved rotation?")) return "Kept your edits.";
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
  get("upload").onchange = e => {
    const batch=Array.from(e.target.files);
    e.target.value="";
    return send(batch);
  };
  get("save").onclick = () => run(async () => {
    const data = rotation();
    const clips = data.clips;
    if (!clips.length && enabled.checked) throw Error("Add a section or uncheck Play videos.");
    const saved = await request("save",{method:"POST",headers:{...headers,"Content-Type":"application/json"},
      body:JSON.stringify({...data,version})});
    version = saved.version;
    for (const clip of clips) delete pending[clip.file];
    if (get("gate")) schedule();
    baseline = JSON.stringify(data);
    tasks = tasks.filter(item=>item.error);
    renderBatch();
    return get("saved").textContent = enabled.checked ? "Saved. Videos will play between songs." : "Saved. Video sharing is off.";
  });
};
