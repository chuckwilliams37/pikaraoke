import { it, expect, vi, afterEach, beforeEach } from "vitest";
import "../../pikaraoke/static/uploads.js";

let uploads, requests;
const file = name => ({name, size: 1024});

beforeEach(() => {
  uploads = window.createClubUploads("/club");
  requests = [];
  vi.stubGlobal("XMLHttpRequest", class {
    upload = {};
    open(method, url) { this.url = url; }
    setRequestHeader() {}
    send() { requests.push(this); }
    reply(status, response) {
      Object.assign(this, {status, response});
      this.onload();
      this.onloadend();
    }
  });
});
afterEach(() => vi.unstubAllGlobals());

it.each([
  ["guest", "movie.mov", "/club/api/reels/submit?format=mov", 201, {submitted:true, receipt:"abc123"}],
  ["host", "movie.mp4", "/club/api/reels/upload?name=movie.mp4", 200, {key:"m", name:"movie.mp4"}],
  ["photo", "photo.jpg", "/club/api/selfies/submit", 201, {submitted:true}],
])("keeps %s uploads and results through a phone page change", async (kind, name, url, status, result) => {
  const home = new AbortController();
  const leftPage = vi.fn();
  uploads.subscribe(leftPage, home.signal);
  const batch = uploads.channel(kind).submit([file(name)]);
  home.abort();
  const remote = vi.fn();
  uploads.subscribe(remote);
  const active = uploads.channel(kind);
  expect(requests[0].url).toBe(url);
  requests[0].upload.onprogress({loaded: 512});
  expect(uploads.percent(active.active)).toBe(50);
  requests[0].upload.onprogress({loaded: 1024});
  expect(active.active.state).toBe("Processing");
  expect(uploads.busy()).toBe(true);
  requests[0].reply(status, result);
  await batch;
  expect(uploads.busy()).toBe(false);
  expect(leftPage).toHaveBeenCalledTimes(1);
  expect(remote).toHaveBeenCalledTimes(3);
  expect(active.items[0].file).toBeNull();
  expect(active.items[0].state).toContain("In review");
  if (kind === "guest") expect(active.items[0].receipt).toBe("ABC123");
  if (kind === "host") expect(active.items[0].saved).toEqual(result);
});

it("stops a queued batch when the host closes submissions and allows individual retries", async () => {
  const guest = uploads.channel("guest");
  const sending = guest.submit([file("one.mov"), file("two.mov")]);
  requests[0].reply(403, {});
  await sending;
  expect(requests).toHaveLength(1);
  expect(guest.message).toContain("closed");
  expect(guest.items[1].state).toBe("Stopped");
  const retry = guest.retry(guest.items[1]);
  requests[1].reply(201, {submitted:true, receipt:"new123"});
  await retry;
  expect(guest.items[1].receipt).toBe("NEW123");
  expect(guest.items[0].error).toContain("closed");
});
