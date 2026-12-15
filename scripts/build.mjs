import { copyFile, readFile, writeFile } from "node:fs/promises";

const readJSON = async path => JSON.parse(await readFile(path, "utf8"));
const { version } = await readJSON("package.json");
const manifest = await readJSON("src/manifest.json");
const template = await readFile("src/panel.html", "utf8");
manifest.version = version;
manifest.action.default_icon = manifest.icons;

await Promise.all([
  copyFile("LICENSE", "dist/LICENSE"),
  ...Object.values(manifest.icons).map(icon => copyFile("assets/" + icon, "dist/" + icon)),
  writeFile("dist/manifest.json", JSON.stringify(manifest, null, 2) + "\n"),
  writeFile("dist/" + manifest.action.default_popup, template.replace("<body>", '<body class="popup">')),
  writeFile("dist/" + manifest.side_panel.default_path, template),
  copyFile("src/panel.css", "dist/panel.css"),
]);
