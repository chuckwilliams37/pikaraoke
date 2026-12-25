// Optional TV mode. Everything except the title sample stays in this tab.
(() => {
  const root = document.getElementById("party");
  if (!root || new URLSearchParams(location.search).get("party") !== "1") return;
  root.innerHTML = `
    <div class="portal" aria-hidden="true">${"<i></i>".repeat(12)}</div>
    <img alt="" hidden>
    <section><small></small><strong></strong><p></p></section>`;
  const photo = root.querySelector("img");
  const picker = document.createElement("input");
  picker.type = "file";
  picker.multiple = true;
  picker.accept = "image/jpeg,image/png,image/webp";
  let photos = [], titles = [], timer, lastFetch = -Infinity;
  let game = 0, round = 0, invitation = 0, next = "";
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
    refreshTitles();
    const turn = round++;
    const memory = photos.length && turn % 3 === 2;
    const idea = titles.length && turn % 3 === 1;
    let lines;
    if (memory) {
      photo.src = photos[Math.floor(turn / 3) % photos.length];
      lines = ["Photo break", "Name the soundtrack", "What song goes with this moment?"];
    } else if (next) {
      lines = ["Next on stage", next, invites[invitation++ % invites.length]];
    } else if (idea) {
      lines = ["From the songbook", titles.pop(), "Who wants the first verse?"];
    } else {
      lines = games[game++ % games.length];
    }
    photo.hidden = !memory;
    root.dataset.scene = ["orbit", "tunnel", "prism"][turn % 3];
    root.querySelector("small").textContent = lines[0];
    root.querySelector("strong").textContent = lines[1];
    root.querySelector("p").textContent = lines[2];
  }

  function clearPhotos() {
    photo.removeAttribute("src");
    photos.forEach(url => URL.revokeObjectURL(url));
    photos = [];
    picker.value = "";
    if (!root.hidden) rotate();
  }
  picker.onchange = () => {
    const files = Array.from(picker.files).filter(f => /^image\/(jpeg|png|webp)$/.test(f.type));
    clearPhotos();
    photos = files.map(f => URL.createObjectURL(f));
    if (photos.length && !root.hidden) {
      round = 2;
      rotate();
    }
  };
  document.addEventListener("keydown", e => {
    if (e.altKey || e.metaKey || e.ctrlKey || e.repeat || e.key.toLowerCase() !== "p") return;
    if (e.shiftKey) clearPhotos();
    else picker.click();
  });

  window.partyStage = {
    update(state, hidden) {
      const visible = !(hidden || state.now_playing || state.now_loading || state.now_playing_url);
      const singer = state.up_next && state.next_user || "";
      if (visible === !root.hidden && singer === next) return;
      next = singer;
      clearInterval(timer);
      root.hidden = !visible;
      if (visible) {
        if (next && round % 3 === 2) round++;
        rotate();
        timer = setInterval(rotate, 10000);
      }
    }
  };
})();
