let lastReview;
function getScoreData(scoreValue) {
  function randomPhrase(phrases) {
    const fresh = phrases.filter(line => line !== lastReview);
    const pool = fresh.length ? fresh : phrases;
    lastReview = pool[Math.floor(Math.random() * pool.length)];
    return lastReview;
  }

  if (scoreValue < 30) {
    return { applause: "applause-l.mp3", review: randomPhrase(scoreReviews.low) };
  } else if (scoreValue < 60) {
    return { applause: "applause-m.mp3", review: randomPhrase(scoreReviews.mid) };
  } else {
    return { applause: "applause-h.mp3", review: randomPhrase(scoreReviews.high) };
  }
}

function getScoreValue() {
  const random = Math.random();
  const bias = 2; // adjust this value to control the bias
  const scoreValue = Math.pow(random, 1 / bias) * 99;
  return Math.floor(scoreValue);
}

async function showFinalScoreWithAudio(
  scoreTextElement,
  scoreValue,
  scoreReviewElement,
  scoreData,
  applauseElement
) {
  scoreTextElement.text(String(scoreValue).padStart(2, "0"));
  scoreReviewElement.text(scoreData.review);
  window.LuckyShow.play(scoreValue);
  // The song's end report waits behind this, so applause that never plays or
  // never finishes must not hold the score screen open. The clips run under 8s.
  const applauseTimeout = 10000;
  return new Promise((resolve) => {
    applauseElement.onended = resolve;
    setTimeout(resolve, applauseTimeout);
    applauseElement.play().catch((e) => console.log("Applause blocked", e));
  });
}

async function rotateScore(scoreTextElement, duration) {
  const interval = 100;
  const startTime = performance.now();

  while (true) {
    const elapsed = performance.now() - startTime;

    if (elapsed >= duration) break;

    const randomScore = String(Math.floor(Math.random() * 99) + 1).padStart(
      2,
      "0"
    );
    scoreTextElement.text(randomScore);

    const nextUpdate = interval - (performance.now() - (startTime + elapsed));
    await new Promise((resolve) =>
      setTimeout(resolve, Math.max(0, nextUpdate))
    );
  }
}

function showGeekHighlights(report, sample = false) {
  const reveal = document.getElementById("geek-reveal");
  if (!reveal) return;
  const heading = document.createElement("header");
  heading.textContent = sample ? "Geek Mode  /  Sample results" :
    report.language === "es" ? "Geek Mode  /  Estimaciones" : "Geek Mode  /  Mic estimates";
  reveal.replaceChildren(heading, ClubGeek.card(report.stats, report.language, true));
  reveal.hidden = false;
  document.getElementById("score").classList.add("with-geek");
}

let geekRevision = 0;
function clearGeekHighlights() {
  geekRevision++;
  const reveal = document.getElementById("geek-reveal");
  if (!reveal) return;
  reveal.hidden = true;
  reveal.replaceChildren();
  document.getElementById("score").classList.remove("with-geek");
}

async function startScore(staticPath, geekResult = null) {
  const revision = geekRevision;
  try {
    const r = await fetch(PikaraokeConfig.scorePhrasesUrl, {signal: AbortSignal.timeout(2500)});
    scoreReviews = await r.json();
  } catch (_e) {
    // Network failure: keep the last successfully fetched phrases
  }

  const scoreElement = $("#score");
  const scoreTextElement = $("#score-number-text");
  const scoreReviewElement = $("#score-review-text");

  const scoreValue = getScoreValue();
  const scoreData = getScoreData(scoreValue);

  const drums = new Audio(staticPath + "sounds/score-drums.mp3");
  // Pre-create applause audio NOW to capture the user activation window
  // Mobile Safari only allows audio.play() within a brief window after user events
  const applause = new Audio(staticPath + "sounds/" + scoreData.applause);

  scoreElement.show();
  if(!window.clubScoreStage?.show(scoreElement[0],0)) window.concert?.(scoreElement[0]);
  drums.volume = 0.3;
  drums.play().catch(() => {});
  const drumDuration = 4100;

  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
    scoreTextElement.text("★");
    await new Promise(resolve => setTimeout(resolve, drumDuration));
  } else {
    await rotateScore(scoreTextElement, drumDuration);
  }
  try {
    const report = await geekResult;
    if (report && revision === geekRevision && report.play === nowPlaying.playback_id) {
      showGeekHighlights(report);
    }
    await Promise.all([
      new Promise(resolve => setTimeout(resolve, 4500)),
      showFinalScoreWithAudio(scoreTextElement, scoreValue, scoreReviewElement, scoreData, applause)
    ]);
  } finally {
    clearGeekHighlights();
    window.LuckyShow.stop();
    scoreReviewElement.text("");
    scoreElement.hide();
  }
}
