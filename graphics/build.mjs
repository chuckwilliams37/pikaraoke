// Rebuild the checked-in TV bundle. The karaoke machine needs no Node runtime.
import {readFile,writeFile} from "node:fs/promises";
import {build} from "esbuild";
const license = await readFile("graphics/THREE-LICENSE.txt", "utf8");
const {outputFiles} = await build({
  write: false,
  entryPoints: ["graphics/stage.js"],
  bundle: true,
  target: "es2020",
  minify: true,
  banner: {js: "/*!\n" + license + "*/"},
  outfile: "pikaraoke/static/concert.js"
});
// The built-in GLSL strings include indentation on otherwise empty lines.
for (const file of outputFiles) await writeFile(file.path, file.text.replace(/[ \t]+$/gm, ""));
