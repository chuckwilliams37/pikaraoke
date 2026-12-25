import { it, expect, vi, afterEach } from "vitest";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("refreshes titles, respects playback and overlay, and clears local photos", async () => {
  vi.useFakeTimers();
  history.replaceState(null, "", "/splash?party=1");
  document.body.innerHTML = '<div id="party" hidden></div>';
  const root = document.querySelector("#party");
  vi.stubGlobal("PikaraokeConfig", {ideasUrl: "/ideas"});
  const fetchIdeas = vi.fn(async () => ({ok: true, json: async () => ["New song"]}));
  vi.stubGlobal("fetch", fetchIdeas);
  const click = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => {});
  URL.createObjectURL = () => "blob:test";
  URL.revokeObjectURL = vi.fn();
  await import("../../pikaraoke/static/party.js");
  const stage = window.partyStage;
  stage.update({}, false);
  await vi.advanceTimersByTimeAsync(10000);
  expect(root.textContent).toContain("New song");
  await vi.advanceTimersByTimeAsync(50000);
  expect(fetchIdeas).toHaveBeenCalledTimes(2);
  stage.update({up_next: "Song", next_user: "<b>Alex</b>"}, false);
  expect(root.textContent).toContain("<b>Alex</b>");
  expect(root.querySelector("b")).toBeNull();
  document.dispatchEvent(new KeyboardEvent("keydown", {key: "p"}));
  const picker = click.mock.instances[0];
  Object.defineProperty(picker, "files", {value: [{type: "image/jpeg"}]});
  picker.onchange();
  expect(root.querySelector("img").hidden).toBe(false);
  document.dispatchEvent(new KeyboardEvent("keydown", {key: "P", shiftKey: true}));
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:test");
  expect(root.querySelector("img").hidden).toBe(true);
  stage.update({}, true);
  expect(root.hidden).toBe(true);
  stage.update({now_playing: "Song"}, false);
  expect(root.hidden).toBe(true);
  await vi.advanceTimersByTimeAsync(90000);
  expect(fetchIdeas).toHaveBeenCalledTimes(2);
});
