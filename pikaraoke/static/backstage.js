window.initBackstage = function () {
  const root = document.getElementById("party-tools");
  const part = name => root.querySelector(`[data-part="${name}"]`);
  const api = window.pikaraokeConfig.basePath + "/api/";
  const message = text => { part("status").textContent = text; };
  const element = (tag, text, cls = "mb-2") => {
    const node = document.createElement(tag);
    node.className = cls;
    node.textContent = text;
    return node;
  };
  function button(label, callback, primary = false) {
    const node = element("button", label, "button mr-2 mb-2" + (primary ? " is-primary" : ""));
    node.type = "button";
    node.onclick = async () => {
      node.disabled = true;
      try { await callback(); }
      catch (error) { message(error.message); }
      finally { node.disabled = false; }
    };
    return node;
  }

  async function call(endpoint, action, data = {}) {
    const response = await fetch(api + "party/" + endpoint, {
      method: "POST", headers: {"Content-Type":"application/json", "X-Party":"1"},
      body: JSON.stringify({action, ...data})
    });
    const result = await response.json();
    if (!response.ok) throw Error(result.error || "Please refresh and try again.");
    return result;
  }

  async function act(action, data = {}, success = "", host = false) {
    await call(host ? "host" : "phone", action, data);
    message(success);
    if (host && ["contest","finish","close"].includes(action)) clearDraft();
    await refresh();
  }
  function hostButton(label, action, success) {
    return button(label, () => act(action, {}, success, true));
  }
  function clearDraft() {
    part("script").replaceChildren();
    part("script").hidden = true;
  }

  async function preview(ai) {
    message(ai ? "Writing jokes…" : "Preparing tonight’s awards…");
    const draft = await call("host", ai ? "ai" : "draft");
    const box = part("script");
    const copy = element("textarea", "", "textarea mb-3");
    copy.value = draft.banter.join("\n");
    copy.rows = 6;
    copy.setAttribute("aria-label", "Emcee jokes");
    box.hidden = false;
    box.replaceChildren(element("h4", "Review before airing"), element("p",
      "One lobby joke per line. Edit anything you wouldn’t want on the TV."), copy);
    const publish = action => act(action, {
      id: draft.id, banter: copy.value.split("\n").map(s => s.trim()).filter(Boolean),
      edits: edits.map(({line, photo}) => ({line:line.value, photo:photo.value}))
    }, action === "start" ? "Awards cued for the empty stage." : "Emcee is live.", true);
    const edits = [];
    box.append(button("Publish lobby jokes", () => publish("publish"), true));
    if (!draft.cards.length) {
      box.append(element("p", "Finish a song or an air guitar vote to unlock awards."));
    } else {
      box.append(element("h4", "Tonight’s awards"), element("p",
        "Match a numbered, approved photo to each prize with permission. Leave blank to skip."));
      const strip = element("div", "", "is-flex is-flex-wrap-wrap");
      draft.photos.forEach((id, i) => {
        const item = element("div", "", "mr-2 mb-2 has-text-centered");
        const image = new Image();
        image.src = api + "selfies/" + id;
        image.style.cssText = "width:80px;height:80px;object-fit:contain;display:block";
        item.append(image, String(i+1));
        strip.append(item);
      });
      box.append(strip);
      for (const card of draft.cards) {
        const line = element("textarea", "", "textarea mb-1");
        line.rows = 2;
        line.maxLength = 120;
        line.value = card.line;
        line.setAttribute("aria-label", card.name + " punchline");
        const photo = element("select", "", "input mb-3");
        photo.setAttribute("aria-label", card.name + " photo");
        photo.add(new Option("No photo", ""));
        draft.photos.forEach((id, i) => photo.add(new Option("Photo " + (i+1), id)));
        edits.push({line, photo});
        box.append(element("strong", card.name + " · " + card.title), line, photo);
      }
      box.append(button("Air jokes & start awards", () => publish("start"), true));
    }
    box.append(button("Discard draft", clearDraft));
    message("Draft ready. Nothing new is live yet.");
  }

  function renderHost(s) {
    const admin = part("admin");
    admin.replaceChildren();
    if (!s.host) return;
    if (!s.active) {
      admin.append(hostButton("Open Backstage", "open", "Guests can now join from Home."));
      return;
    }
    admin.append(element("h4", "Host desk"),
      s.voting ? hostButton("Finish voting", "finish", "Round closed. Preview the awards.")
        : hostButton("Start air guitar round", "contest", "Ask guests to join and volunteer."),
      button("Preview local script", () => preview(false)));
    if (s.ai) {
      admin.append(button("Draft with AI", () => preview(true)),
        element("p", "Uses API credits. Only award types and song counts go to OpenAI."));
    } else admin.append(element("p", "Set OPENAI_API_KEY on the server to enable AI drafts."));
    if (s.showing) admin.append(hostButton("Clear awards", "stop", "Awards cleared."));
    admin.append(button("Close Backstage", () => {
      if (confirm("End voting, invitations, emcee and awards for everyone?")) return act("close", {}, "", true);
    }));
  }

  function render(s) {
    root.hidden = !s.host && !s.active;
    if (!s.host || !s.active) clearDraft();
    renderHost(s);
    const join = part("join"), inbox = part("inbox"), contest = part("contest");
    join.replaceChildren();
    inbox.replaceChildren();
    contest.replaceChildren();
    part("invite").hidden = true;
    root.querySelector("summary").textContent = "Backstage" +
      (s.inbox?.length ? " · " + s.inbox.length + " invitation(s)" : "") +
      (s.voting ? " · Air guitar live" : "");
    if (!s.active) return;
    if (s.winners.length) contest.append(element("h4", "Air Guitar Hero · " + s.winners.join(" & ")));
    if (!s.joined) {
      join.append(element("p", "Share your singer name with the room to vote and receive invitations. Keep Home open to stay connected."),
        button("Join the party", () => act("join"), true));
      return;
    }
    join.append(element("h4", "Playing as " + s.name), button("Leave roster", () => act("leave")));
    for (const invite of s.inbox) {
      inbox.append(element("p", invite.sender + (invite.duet ? " wants a duet on " : " nominates you for ") + invite.title),
        button("Accept & queue", () => act("accept", {id:invite.id}, "Added to queue!"), true),
        button("Pass", () => act("decline", {id:invite.id}, "Passed privately.")));
    }
    const person = part("person"), previous = person.value;
    person.replaceChildren(new Option("Choose a guest", ""));
    for (const [id, name] of Object.entries(s.others)) person.add(new Option(name, id));
    if (s.others[previous]) person.value = previous;
    if (person.length > 1) part("invite").hidden = false;
    else join.append(element("p", "Waiting for another guest to join…"));
    if (s.voting) {
      contest.append(element("h4", "Air guitar showdown"),
        element("p", "Play an imaginary solo, then vote for your favorite. One vote per browser."));
      if (!s.entered) contest.append(button("I’ll perform", () => act("enter")));
      if (s.voted) contest.append(element("p", "Vote locked in!"));
      else for (const [id,name] of Object.entries(s.entrants)) {
        contest.append(button("Vote for " + name, () => act("vote", {id})));
      }
    }
  }

  let previous, generation = 0;
  async function refresh() {
    const id = ++generation;
    const data = await call("phone","status");
    if (id !== generation || !root.isConnected) return;
    const signature = JSON.stringify(data);
    if (signature !== previous) render(data);
    previous = signature;
  }
  part("search").onsubmit = async event => {
    event.preventDefault();
    const songs = part("songs");
    songs.replaceChildren();
    try {
      const result = await call("phone", "find", {query:part("search").querySelector("input").value});
      for (const [id,title] of Object.entries(result.matches)) songs.add(new Option(title,id));
      message(songs.length ? "" : "No matching songs in the library.");
    } catch (error) { message(error.message); }
  };
  function invite(duet) {
    return act("invite", {id:part("person").value, song:part("songs").value, duet}, "Invitation sent.");
  }
  part("send").append(button("Nominate", () => invite(false)), button("Ask for duet", () => invite(true)));
  const poll = () => refresh().catch(() => message("Reconnecting…"));
  poll();
  const timer = setInterval(() => {
    if (!root.isConnected) clearInterval(timer);
    else if (!document.hidden) poll();
  }, 6000);
};
