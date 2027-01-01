window.initPartySelfies = function () {
  const api = window.pikaraokeConfig.basePath + "/api/selfies";
  const find = name => document.getElementById("selfie-" + name);
  const panel = find("panel"), file = find("file"), preview = find("preview");
  const send = find("send"), status = find("status"), review = find("review");
  const headers = {"X-Party-Photo": "1"};
  let previous = "", generation = 0, jpeg;

  function reset() {
    if (preview.src) URL.revokeObjectURL(preview.src);
    preview.removeAttribute("src");
    preview.hidden = true;
    file.value = "";
    jpeg = null;
    send.disabled = true;
  }

  function button(label, action, id) {
    const control = document.createElement("button");
    control.className = "button mr-2 mb-2";
    control.textContent = label;
    control.onclick = () => update({action, id});
    return control;
  }

  async function update(change) {
    const current = ++generation;
    try {
      const response = await fetch(api + (change ? "/manage" : ""), change ? {
        method: "POST", headers: {...headers, "Content-Type": "application/json"},
        body: JSON.stringify(change)
      } : {});
      if (!response.ok) throw Error();
      const data = await response.json();
      if (current !== generation) return;
      if (!panel.isConnected) return;
      document.getElementById("phone-guide")?.update?.({gallery:{
        enabled:data.enabled,protected:data.protected,watching:data.watching,
        waiting:data.pending?.length,approved:data.approved?.length,full:data.full
      }});
      const signature = JSON.stringify(data);
      if (signature === previous) return;
      previous = signature;
      panel.hidden = !data.enabled && !data.pending;
      find("form").hidden = !data.enabled;
      if (!data.enabled) reset();
      panel.querySelector("summary").textContent = "Party selfies";
      const actions = find("actions");
      actions.replaceChildren();
      review.replaceChildren();
      if (!data.pending) return;
      if (!data.protected) {
        actions.textContent = "Set an admin password first so only the host can approve photos.";
        return;
      }
      actions.append(data.enabled ? button("Close and clear all", "close") : button("Open uploads for 4 hours", "open"));
      if (!data.enabled) return;
      actions.append(data.watching ? button("Pause album imports", "unwatch") : button("Watch synced album", "watch"));
      const note = document.createElement("p");
      note.textContent = data.full ? "Gallery full. Remove a photo to make room."
        : data.album_error || (data.watching ? "Checking for new photos every 12 seconds. Review before sharing."
        : "Optional: import from the dedicated PiKaraoke Party folder on the karaoke machine.");
      actions.append(note);
      panel.querySelector("summary").textContent = "Party selfies · " + data.pending.length + " waiting";
      for (const [label, ids] of [["Waiting for review", data.pending], ["On the TV", data.approved]]) {
        const heading = document.createElement("h4");
        heading.textContent = label + " (" + ids.length + ")";
        review.append(heading);
        for (const id of ids) {
          const row = document.createElement("div");
          const image = new Image();
          image.loading = "lazy";
          image.style.cssText = "display:block;max-height:180px;margin:12px 0";
          image.src = api + "/" + id;
          row.append(image);
          if (ids === data.pending) row.append(button("Approve for TV", "approve", id));
          row.append(button("Remove", "remove", id));
          review.append(row);
        }
      }
    } catch {
      if (change) status.textContent = "Couldn’t update the gallery. Refresh and try again.";
    }
  }

  file.onchange = async () => {
    const choice = file.files[0];
    if (!choice) return;
    reset();
    file.disabled = true;
    status.textContent = "Preparing photo…";
    const url = URL.createObjectURL(choice);
    try {
      const source = new Image();
      source.src = url;
      await source.decode();
      const canvas = document.createElement("canvas");
      const scale = Math.min(1, 1200 / Math.max(source.width, source.height));
      canvas.width = Math.round(source.width * scale);
      canvas.height = Math.round(source.height * scale);
      canvas.getContext("2d").drawImage(source, 0, 0, canvas.width, canvas.height);
      jpeg = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", .8));
      if (!jpeg || jpeg.size > 1048576) throw Error();
      preview.src = URL.createObjectURL(jpeg);
      preview.hidden = false;
      status.textContent = "";
      send.disabled = false;
    } catch {
      status.textContent = "Try a smaller JPEG or PNG.";
    } finally {
      URL.revokeObjectURL(url);
      file.disabled = false;
    }
  };

  const progress = find("progress");
  function uploadPhoto() {
    return new Promise((resolve,reject)=>{
      const xhr = new XMLHttpRequest();
      const signal = window.pageSignal();
      const abort = ()=>xhr.abort();
      xhr.open("POST",api+"/submit");
      xhr.setRequestHeader("X-Party-Photo","1");
      xhr.timeout = 90000;
      progress.hidden = false;
      progress.value = 0;
      status.textContent = "Sending photo…";
      xhr.upload.onprogress = e=>{
        if (!e.lengthComputable || !e.total) return;
        progress.value = Math.floor(100*e.loaded/e.total);
        status.textContent = progress.value===100 ? "Saving photo…" : "Sending photo · "+progress.value+"%";
      };
      xhr.onerror = xhr.onabort = xhr.ontimeout = ()=>reject(Error("Upload interrupted. Check Wi-Fi and try again."));
      xhr.onload = ()=>resolve(xhr.status);
      signal.addEventListener("abort",abort,{once:true});
      xhr.onloadend = ()=>signal.removeEventListener("abort",abort);
      xhr.send(jpeg);
    });
  }

  send.onclick = async () => {
    send.disabled = file.disabled = true;
    try {
      const code = await uploadPhoto();
      if (code === 409) throw Error("Gallery full. Ask the host to make space.");
      if (code !== 201) throw Error("Photo not accepted. Check with the host.");
      reset();
      status.textContent = "Sent! The host gets the first look.";
      update();
    } catch (error) {
      status.textContent = error.message;
      send.disabled = !jpeg;
    } finally {
      progress.hidden = true;
      file.disabled = false;
    }
  };
  let next;
  function schedule(){
    clearTimeout(next);
    next=setTimeout(()=>{if(panel.isConnected) update();},130);
  }
  window.onPageSocket("gallery_change",schedule);
  window.onPageSocket("connect",schedule);
  update();
  const poll = setInterval(() => {
    if (!document.hidden) update();
  }, 8000);
  window.pageSignal().addEventListener("abort",()=>{
    clearTimeout(next);
    clearInterval(poll);
    reset();
  },{once:true});
};
