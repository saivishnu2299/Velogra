import { readSettings, readVariations } from "./variations";
import { strToU8, zipSync, unzipSync, strFromU8 } from "fflate";
import { download, validName, type Project, type SketchFile } from "./projects";
import {
  makeProject,
  templates,
  html,
  css,
  P5_LATEST,
  P5_LEGACY,
} from "./templates";

export function toSketchFile(
  name: string,
  data: Uint8Array,
  mime = "",
): SketchFile {
  if (/\.(js|mjs|html|css|json|txt|csv|md|svg|vert|frag|glsl)$/i.test(name)) {
    return { name, content: strFromU8(data), mime };
  }
  const types: Record<string, string> = {
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    gif: "image/gif",
    webp: "image/webp",
    mp3: "audio/mpeg",
    wav: "audio/wav",
    ogg: "audio/ogg",
    mp4: "video/mp4",
    woff: "font/woff",
    woff2: "font/woff2",
    ttf: "font/ttf",
  };
  let binary = "";
  for (let i = 0; i < data.length; i += 8192) {
    binary += String.fromCharCode(...data.subarray(i, i + 8192));
  }
  const type =
    mime ||
    types[name.split(".").pop()?.toLowerCase() ?? ""] ||
    "application/octet-stream";
  return {
    name,
    content: `data:${type};base64,${btoa(binary)}`,
    binary: true,
    mime: type,
  };
}

const format = "velogra/1";
const metadataName = "canvas-project.json";
const instructions = (name: string) =>
  `${name}\nCreated with Velogra. Code becomes form.\n\nOpen index.html in a browser. For loading local data or media,\nserve this folder with a local HTTP server.\np5.js libraries require an internet connection.\n`;

// Older archives inserted one unmarked script per export. Only recognize the
// exact generated preamble directly after <head>, leaving authored JS alone.
function cleanIndex(html: string, legacy: boolean) {
  return html.replace(
    legacy
      ? /(<head\b[^>]*>)(?:\n<script>window\.studio \?\?= \{"hue":[\d.]+,"density":[\d.]+,"speed":[\d.]+\};<\/script>)+/i
      : /(<head\b[^>]*>)\n<script data-velogra-defaults>window\.studio \?\?= \{[^<]*\};<\/script>/i,
    "$1",
  );
}

export function projectZIP(project: Project): Blob {
  const files: Record<string, Uint8Array> = Object.create(null);
  for (const file of project.files) {
    files[file.name] = file.binary
      ? Uint8Array.from(atob(file.content.split(",")[1]), (c) =>
          c.charCodeAt(0),
        )
      : strToU8(file.content);
  }
  const index = project.files.find((file) => file.name === "index.html");
  if (index) {
    // Previously imported projects still have the old preamble in storage,
    // even when the author has since edited their README.
    const source = cleanIndex(index.content, true);
    files["index.html"] = strToU8(
      source.replace(
        /<head\b[^>]*>/i,
        // Standalone defaults must not overwrite the runtime's current controls
        // when this archive is imported and edited again in Velogra.
        `$&\n<script data-velogra-defaults>window.studio ??= ${JSON.stringify(project.params)};</script>`,
      ),
    );
  }
  // Never overwrite a user's file with generated metadata or instructions.
  let manifest = metadataName;
  for (let i = 1; manifest in files; i++) manifest = `canvas-project-${i}.json`;
  const generatedReadme = !("README.txt" in files);
  if (generatedReadme)
    files["README.txt"] = strToU8(instructions(project.name));
  files[manifest] = strToU8(
    JSON.stringify(
      {
        format,
        generatedReadme,
        name: project.name,
        params: project.params,
        variations: project.variations,
        template: project.template,
        version: project.version,
      },
      null,
      2,
    ),
  );
  return new Blob([zipSync(files) as Uint8Array<ArrayBuffer>], {
    type: "application/zip",
  });
}

export function exportProjectZIP(project: Project) {
  download(projectZIP(project), `${project.name}.zip`);
}

export async function importProjectZIP(file: File): Promise<Project> {
  if (!/\.zip$/i.test(file.name)) throw new Error("Choose a project ZIP file.");
  if (file.size > 50 * 1024 * 1024)
    throw new Error("Choose a ZIP smaller than 50 MB.");
  let expanded = 0,
    count = 0;
  const archive = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: (entry) => {
      if (entry.name.endsWith("/") || entry.name.includes("__MACOSX"))
        return false;
      expanded += entry.originalSize;
      count++;
      if (expanded > 50 * 1024 * 1024 || count > 200) {
        throw new Error(
          "Use at most 200 files and 50 MB of uncompressed data.",
        );
      }
      return true;
    },
  });
  const entries = Object.entries(archive).filter(
    ([name]) =>
      !name.endsWith("/") &&
      !name.includes("__MACOSX") &&
      !name.split("/").some((part) => part.startsWith(".")),
  );
  if (!entries.length)
    throw new Error("This ZIP does not contain any project files.");
  if (
    entries.length > 200 ||
    entries.reduce((sum, [, data]) => sum + data.length, 0) > 50 * 1024 * 1024
  ) {
    throw new Error("Use at most 200 files and 50 MB of uncompressed data.");
  }
  const root =
    entries
      .find(
        ([name]) => name === "index.html" || name.endsWith("/index.html"),
      )?.[0]
      .replace(/index\.html$/, "") ?? "";
  const imported = entries.map(([name, data]) =>
    toSketchFile(name.startsWith(root) ? name.slice(root.length) : name, data),
  );
  if (
    imported.some((entry) => !validName(entry.name)) ||
    new Set(imported.map((entry) => entry.name)).size !== imported.length
  ) {
    throw new Error(
      "The archive contains an unsupported or duplicate file path.",
    );
  }
  const next = makeProject(
    templates.find((template) => template.id === "blank")!,
  );
  next.name =
    file.name
      .replace(/\.zip$/i, "")
      .trim()
      .slice(0, 80) || "Untitled project";
  next.template = "custom";
  next.files = imported;
  let metadata: SketchFile | undefined;
  let generatedReadme = false;
  // Prefer the explicitly marked record even if an authored JSON file has
  // the conventional name. Keep unrelated JSON in the project.
  const manifests = imported.filter((entry) =>
    /^canvas-project(?:-\d+)?\.json$/.test(entry.name),
  );
  // Numbered records are used when canvas-project.json is a project asset.
  manifests.sort(
    (a, b) => Number(a.name === metadataName) - Number(b.name === metadataName),
  );
  for (const entry of manifests) {
    try {
      const info = JSON.parse(entry.content);
      const legacy = info?.format !== format;
      if (
        legacy &&
        (entry.name !== metadataName ||
          !readSettings(info?.params) ||
          typeof info.name !== "string" ||
          typeof info.version !== "string")
      )
        continue;
      metadata = entry;
      const index = imported.find((item) => item.name === "index.html");
      if (index) index.content = cleanIndex(index.content, legacy);
      generatedReadme =
        (legacy || info.generatedReadme === true) &&
        imported.some(
          (item) =>
            item.name === "README.txt" &&
            item.content === instructions(info.name),
        );
      if (typeof info.name === "string")
        next.name = info.name.trim().slice(0, 80) || next.name;
      if (templates.some((template) => template.id === info.template))
        next.template = info.template;
      if ([P5_LATEST, P5_LEGACY].includes(info.version))
        next.version = info.version;
      next.params = readSettings(info.params) ?? next.params;
      const variations = readVariations(info.variations);
      if (variations.length) next.variations = variations;
      break;
    } catch {}
  }
  if (!metadata) {
    const version = imported
      .find((entry) => entry.name === "index.html")
      ?.content.match(/p5@([\d.]+)\/lib\/p5/);
    if (version && [P5_LATEST, P5_LEGACY].includes(version[1]))
      next.version = version[1];
  }
  next.files = next.files.filter(
    (entry) =>
      entry !== metadata && !(generatedReadme && entry.name === "README.txt"),
  );
  if (!next.files.some((entry) => entry.name === "index.html"))
    next.files.push({ name: "index.html", content: html(next.version) });
  if (!metadata && !next.files.some((entry) => entry.name === "style.css"))
    next.files.push({ name: "style.css", content: css });
  return next;
}
