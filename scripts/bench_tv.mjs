// Exercise the shipped TV client over real polling, including multi-event bursts.
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";

const url = new URL(process.argv[2]);
if (url.hostname !== "127.0.0.1") throw Error("Local rehearsal only");
const { window } = new JSDOM("", { url, runScripts: "outside-only" });
const client = new URL("../pikaraoke/static/socket.io-4.8.3.min.js", import.meta.url);
window.eval(readFileSync(client, "utf8"));
const tv = window.io({ transports: ["polling"], reconnection: false });
tv.on("connect", () => console.log("ready"));
tv.on("connect_error", err => { console.error(err.message); process.exit(1); });
tv.on("disconnect", reason => { console.error(reason); process.exit(1); });
tv.on("family_remote", cmd => console.log(cmd));
tv.on("pause", () => console.log("pause"));
tv.on("play", () => console.log("play"));
