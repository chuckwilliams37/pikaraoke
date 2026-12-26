window.initReelEditor = () => {
  const panel = document.getElementById("reel-editor");
  if (!panel) return;
  const api = window.pikaraokeConfig.basePath + "/api/reels/";
  const get = name => panel.querySelector("[data-reel=" + name + "]");
  const list = get("list"), status = get("status"), enabled = get("enabled");
  let files, version, baseline, busy = false;
  const headers = {"X-Club-Reels":"1"};
  const node = (tag,text,cls="") => {
    const n = document.createElement(tag);
    n.textContent = text;
    n.className = cls;
    return n;
  };
  async function request(url, options) {
    const res = await fetch(api+url,options);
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
    try { status.textContent = await task(); }
    catch (e) { status.textContent = e.message; }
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
    button("Remove",() => row.remove());
    row.append(buttons);
    row.read = () => {
      const clip = {file:select.value,start:seconds(start.value),end:seconds(end.value),
        turn:seconds(turn.value),full:full.checked,sky:sky.checked};
      if (clip.end && clip.end <= clip.start) throw Error("Stop must be later than start.");
      return clip;
    };
    list.append(row);
  }
  function rotation() {
    return {enabled:enabled.checked,gap:seconds(get("gap").value),
      clips:Array.from(list.children,row => row.read())};
  }
  function render(data) {
    files = data.files;
    version = data.version;
    enabled.checked = data.enabled;
    get("gap").value = clock(data.gap);
    get("folder").textContent = data.folder;
    get("access").textContent = data.connected ?
      "Using the Mac’s linked Google account. Only import videos you have permission to share." :
      "Use a downloadable link that works signed out. For restricted files, connect Drive on the Mac.";
    list.replaceChildren();
    data.clips.forEach(add);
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
    return job.name + " added. " + (data.enabled ? "The TV will pick it up automatically." :
      "Check Play videos between songs and save when ready.");
  }
  panel.ontoggle = () => {
    if (!panel.open || files) return;
    run(async () => {
      const data = await request("edit");
      render(data);
      if (data.job?.running) return follow(data.job);
      return data.job?.error || "Choose a video and save to update the TV.";
    });
  };
  get("import").onclick = () => run(async () => {
    const url = get("link").value.trim();
    if (!url) throw Error("Paste a Google Drive file link first.");
    if (baseline !== JSON.stringify(rotation())) throw Error("Save your section changes before importing.");
    const job = await request("drive",{method:"POST",headers:{...headers,"Content-Type":"application/json"},
      body:JSON.stringify({url,version})});
    get("link").value = "";
    return follow(job);
  });
  get("add").onclick = () => run(() => { add({turn:30,sky:true}); return "Section added. Save when ready."; });
  get("upload").onchange = e => run(async () => {
    const input = e.target;
    for (const file of input.files) {
      status.textContent = "Uploading " + file.name + "…";
      const result = await request("upload?name="+encodeURIComponent(file.name),
        {method:"POST",headers,body:file});
      files = (await request("edit")).files;
      const id = Object.keys(files).find(k => files[k] === result.name);
      for (const select of list.querySelectorAll("select")) select.add(new Option(result.name,id));
      add({file:id,turn:30,sky:true});
    }
    input.value = "";
    return "Uploaded. Check your sections and save to share.";
  });
  get("save").onclick = () => run(async () => {
    const data = rotation();
    const clips = data.clips;
    if (!clips.length && enabled.checked) throw Error("Add a section or uncheck Play videos.");
    const saved = await request("save",{method:"POST",headers:{...headers,"Content-Type":"application/json"},
      body:JSON.stringify({...data,version})});
    version = saved.version;
    baseline = JSON.stringify(data);
    return enabled.checked ? "Saved. Videos will play between songs." : "Saved. Video sharing is off.";
  });
};
