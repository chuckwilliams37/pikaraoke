// TV mode mixes browser-local photos with host-approved guest submissions.
(() => {
  const root = document.getElementById("party");
  if (!root || new URLSearchParams(location.search).get("party") === "0") return;
  root.innerHTML = `
    <div class="club-sign"></div>
    <div class="portal" aria-hidden="true">${"<i></i>".repeat(12)}</div>
    <canvas class="band" aria-hidden="true" hidden></canvas>
    <div class="singer-cue" hidden></div>
    <img alt="" hidden>
    <section><small></small><strong></strong><p></p><em></em></section>`;
  root.querySelector(".club-sign").textContent = PikaraokeConfig.clubName || "";
  let summoned = false;
  const animate = window.makePartyScenes?.(root.querySelector(".band")) || (() => {});
  let skyFilm = null;
  function setScene(mode) {
    const theater = skyFilm && root.classList.contains("rolling") && root.classList.contains("lobby") && photo.hidden && !root.classList.contains("ceremony") && !root.hidden;
    if (theater && mode!==-2) {
      if (!root.classList.contains("sky-film")) {
        animate(-1);
        root.classList.toggle("sky-film",!!window.concert?.(root,7,0,false,skyFilm));
      }
      return;
    }
    root.classList.remove("sky-film");
    if (root.classList.contains("rolling")) mode = -1;
    root.classList.toggle("outdoors",mode>=3);
    if (mode < 0) {
      if (root.classList.contains("in-concert")) window.concert?.(null);
      animate(-1);
    } else {
      animate(window.concert?.(root,mode,0,summoned) ? -1 : mode % 3);
    }
  }
  const share = document.getElementById("party-share");
  let queued = false, natureOnly = false;
  const photo = root.querySelector("img");
  const picker = document.createElement("input");
  picker.type = "file";
  picker.multiple = true;
  picker.accept = "image/jpeg,image/png,image/webp";
  let photos = [], titles = [], timer, lastFetch = -Infinity;
  let sceneNumber = 0, game = 0, round = 0, invitation = 0, next = "";
  let galleryRequest = 0;
  let guests = [], galleryTimer, guestIndex = 0, localIndex = 0, preferGuest = true;
  const api = window.pikaraokeConfig && window.pikaraokeConfig.basePath + "/api/selfies";

  let show = null, index = -1, banter = [], joke = 0, voting = false;
  let stageRequest = 0, stageTimer;

  function displayAward() {
    const card = show.cards[index];
    const url = card.photo && api && api + "/" + card.photo;
    photo.hidden = !url;
    if (url) photo.src = url;
    else photo.removeAttribute("src");
    setScene(-2);
    root.classList.add("ceremony");
    root.dataset.scene = "prism";
    root.querySelector("small").textContent = "★  " + card.title + "  ★";
    root.querySelector("strong").textContent = card.name;
    root.querySelector("p").textContent = card.line;
    const songs = card.count ? card.count + (card.count === 1 ? " song • " : " songs • ") : "";
    root.querySelector("em").textContent = songs + "Tonight’s awards  " + (index+1) + " / " + show.cards.length;
  }

  // Change the scenery in place, even during a video, song or score. The next
  // stage poll also restores the selection after a TV reconnects.
  function setSeason(season) {
    document.documentElement.dataset.clubSeason = season;
  }
  if (PikaraokeConfig.stageSeason) setSeason(PikaraokeConfig.stageSeason);
  const gameScreen = document.createElement("div");
  gameScreen.className="gn-screen";
  root.append(gameScreen);
  let gameId=null, lastWin=null, mutedByGame=false;
  function displayGame(g) {
    const id=g?.id || null;
    if(id===gameId) return;
    const music=document.getElementById("background-music");
    if (music && mutedByGame) {music.muted=false;mutedByGame=false;}
    const starting=!gameId;
    gameId=id;
    root.classList.toggle("game-night",!!g);
    root.classList.toggle("gn-duo",!!g?.bilingual);
    gameScreen.replaceChildren();
    if (!g) return;
    if (starting) {
      photo.hidden=true;
      root.classList.remove("ceremony");
      setScene(3+sceneNumber%3);
    }
    if (music && !music.muted && g.phase==="freeze") {
      music.muted=true;
      mutedByGame=true;
    }
    gameScreen.append(window.ClubGames.card(g));
    if (g.phase==="won" && g.stars%5===0 && id!==lastWin) {
      lastWin=id;
      window.LuckyShow?.cheer(root);
    }
  }
  function cue(data) {
    if (data.season) setSeason(data.season);
    const fresh = data.banter.length && data.banter.join("\n") !== banter.join("\n");
    if (fresh) joke = 0;
    banter = data.banter;
    voting = data.voting;
    const changed = data.show?.id !== show?.id;
    const previous = show?.cards[index];
    show = data.show;
    if (changed) index = -1;
    if (root.hidden || queued) return;
    const wasGame=!!gameId;
    displayGame(!data.game?.pause && !data.show && !data.voting ? data.game : null);
    if (gameId) return;
    if (changed || wasGame) {
      clearInterval(timer);
      rotate();
      timer = setInterval(rotate, 10000);
    } else if (root.classList.contains("ceremony") && previous && previous.photo !== show.cards[index].photo) {
      displayAward();
    } else if (fresh && !show && !voting) {
      round += (3 - round % 3) % 3;
      clearInterval(timer);
      rotate();
      timer = setInterval(rotate, 10000);
    }
  }

  async function refreshStage() {
    if (!api || root.hidden) return;
    const version = ++stageRequest;
    try {
      const response = await fetch(window.pikaraokeConfig.basePath + "/api/party/stage",
        {signal: AbortSignal.timeout(2800)});
      if (!response.ok) throw Error();
      const data = await response.json();
      if (version === stageRequest) cue(data);
    } catch {
      if (version === stageRequest && (show || gameId)) cue({show:null, banter:[], voting:false});
    }
  }

  async function refreshGuests() {
    if (!api || root.hidden) return;
    const version = ++galleryRequest;
    const previous = guests;
    try {
      const response = await fetch(api, {signal: AbortSignal.timeout(4500)});
      if (!response.ok) throw Error();
      const data = await response.json();
      if (version !== galleryRequest) return;
      if (share) share.hidden = !data.enabled;
      guests = data.approved.map(id => api + "/" + id);
    } catch {
      if (version !== galleryRequest) return;
      if (share) share.hidden = true;
      guests = [];
    }
    const current = photo.getAttribute("src");
    if (!root.classList.contains("ceremony") && previous.includes(current) && !guests.includes(current)) {
      photo.removeAttribute("src");
      if (!root.hidden && !root.classList.contains("ceremony")) rotate();
    }
    if (!previous.length && guests.length) preferGuest = true;
  }
  const invites = [
    "The spotlight saved you a seat.",
    "Your air guitar is tuned and ready.",
    "The disco ball requests your presence.",
    "Take your time. The fans are practicing their wave.",
    "Bring a friend for the big finish!",
    "Your imaginary tour bus just pulled up."
  ];
  const games = [
    ["Duet roulette", "Pick a partner", "One takes the verses. Both take the chorus."],
    ["Crowd challenge", "Air guitar solo", "Five seconds. Go for the big finish."],
    ["Open mic", "Sing your favorite", "Pick a song you know by heart."],
    ["Team effort", "Backing band", "Who’s on air drums? Who’s on jazz hands?"]
  ];

  async function refreshTitles() {
    if (performance.now() - lastFetch < 60000) return;
    lastFetch = performance.now();
    try {
      const response = await fetch(PikaraokeConfig.ideasUrl, {signal: AbortSignal.timeout(5000)});
      if (response.ok) titles = await response.json();
    } catch {
      // Keep the stage running with local prompts when the server is offline.
      titles = [];
    }
  }

  function rotate() {
    if (gameId) return;
    if (!queued && show && index + 1 < show.cards.length) {
      index++;
      displayAward();
      return;
    }
    root.classList.remove("ceremony");
    root.querySelector("em").textContent = "";
    refreshTitles();
    const turn = round++;
    const memory = !summoned && (photos.length || guests.length) && turn % 3 === 2;
    const idea = titles.length && turn % 3 === 1;
    let lines;
    if (memory) {
      const guest = guests.length && (preferGuest || !photos.length);
      preferGuest = !guest;
      photo.src = guest ? guests[guestIndex++ % guests.length] : photos[localIndex++ % photos.length];
      lines = guest
        ? ["Party selfies", "Album cover", "What would you call this band?"]
        : ["Photo break", "Name the soundtrack", "What song goes with this moment?"];
    } else if (next) {
      const remark = banter.length && invitation % 2 === 0
        ? banter[joke++ % banter.length] : invites[invitation % invites.length];
      invitation++;
      lines = ["Next on stage", next, remark];
    } else if (voting && turn % 2 === 0) {
      lines = ["Audience vote", "Air guitar showdown", "Open Backstage on your phone to perform or vote."];
    } else if (banter.length && turn % 3 === 0) {
      lines = ["Your emcee", "Mic check", banter[joke++ % banter.length]];
    } else if (idea) {
      lines = ["From the songbook", titles.pop(), "Who wants the first verse?"];
    } else {
      lines = games[game++ % games.length];
    }
    photo.hidden = !memory;
    const scenes = natureOnly ? [3,4,5] : [6,3,0,7,4,1,5,2];
    setScene(memory ? -1 : summoned ? 3+sceneNumber++%3 : scenes[sceneNumber++ % scenes.length]);
    summoned=false;
    root.dataset.scene = ["orbit", "tunnel", "prism"][turn % 3];
    root.querySelector("small").textContent = lines[0];
    root.querySelector("strong").textContent = lines[1];
    root.querySelector("p").textContent = lines[2];
  }

  function clearPhotos() {
    if (!root.classList.contains("ceremony")) photo.removeAttribute("src");
    photos.forEach(url => URL.revokeObjectURL(url));
    photos = [];
    picker.value = "";
    if (!root.hidden && !root.classList.contains("ceremony")) rotate();
  }
  picker.onchange = () => {
    const files = Array.from(picker.files).filter(f => /^image\/(jpeg|png|webp)$/.test(f.type));
    clearPhotos();
    photos = files.map(f => URL.createObjectURL(f));
    if (photos.length && !root.hidden && !root.classList.contains("ceremony")) {
      round = 2;
      rotate();
    }
  };
  document.addEventListener("keydown", e => {
    if (e.altKey || e.metaKey || e.ctrlKey || e.repeat || e.key.toLowerCase() !== "p") return;
    if (e.shiftKey) clearPhotos();
    else picker.click();
  });

  function reelScene(playing,film) {
    skyFilm = film;
    if (!playing && root.classList.contains("sky-film")) setScene(-2);
    if (playing) setScene(-1);
    else if (!root.hidden && !queued && photo.hidden && !root.classList.contains("ceremony")) setScene(3 + sceneNumber % 3);
  }
  const reelCommand = api && window.startReels?.(root,reelScene);
  window.partyStage = {
    refreshStage,
    ...(api ? {} : {preview: cue, reelScene}),
    remote(command) {
      if (command.startsWith("season:")) {
        stageRequest++; // Ignore any poll started before this live selection.
        setSeason(command.slice(7));
        return;
      }
      if (gameId && ["next","visitor","photos","nature","mix"].includes(command)) return;
      if (reelCommand) reelCommand(command);
      if (command === "clear_local") {
        clearPhotos();
        return;
      }
      if (command === "nature" || command === "mix") {
        natureOnly = command === "nature";
        sceneNumber = natureOnly ? 0 : 1;
        command = "next";
      }
      if (root.hidden || root.classList.contains("ceremony")) return;
      if (command === "visitor") {
        if (queued) return;
        summoned=true;
        command="next";
      }
      if (command === "cheer") {
        window.LuckyShow?.cheer(root);
        return;
      }
      if (command === "photos" && (photos.length || guests.length)) {
        round += (2 - round % 3 + 3) % 3;
      } else if (command !== "next") return;
      clearInterval(timer);
      rotate();
      timer = setInterval(rotate, 10000);
    },
    update(state, hidden) {
      const visible = !(hidden || state.now_playing || state.now_loading || state.now_playing_url);
      const singer = state.up_next && state.next_user || "";
      const prompt=root.querySelector(".singer-cue");
      prompt.hidden = !visible || !state.up_next;
      prompt.textContent = state.autoplay === false ?
        "Ready, "+(singer || "singer")+"? Tap Start on Home" :
        "Starting soon  •  "+(singer || state.up_next || "");
      if (visible === !root.hidden && singer === next && queued === !!state.up_next) return;
      queued = !!state.up_next;
      if (!visible || queued) displayGame(null);
      root.classList.toggle("lobby", visible && !queued);
      next = singer;
      clearInterval(timer);
      clearInterval(galleryTimer);
      clearInterval(stageTimer);
      stageRequest++;
      if (root.classList.contains("ceremony")) {
        index--;
        root.classList.remove("ceremony");
      }
      root.hidden = !visible;
      if (!visible) {
        setScene(-1);
        galleryRequest++;
        guests = [];
        photo.removeAttribute("src");
      }
      if (visible) {
        refreshGuests();
        refreshStage();
        if (api) stageTimer = setInterval(refreshStage, 3000);
        if (api) galleryTimer = setInterval(refreshGuests, 5000);
        if (next && round % 3 === 2) round++;
        rotate();
        timer = setInterval(rotate, 10000);
      }
    }
  };
})();
