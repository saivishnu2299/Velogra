import "fake-indexeddb/auto";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cloneProject,
  database,
  deleteProject,
  readProject,
  readProjects,
  saveProject,
} from "../app/studio/projects";
import { makeProject, templates } from "../app/studio/templates";
import { importProjectZIP, projectZIP } from "../app/studio/project-archive";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

test("project library persistence and archive workflows", async (suite) => {
  await suite.test(
    "reads existing v1 records without a migration",
    async () => {
      const project = makeProject();
      const db = await database();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction("projects", "readwrite");
        tx.objectStore("projects").put(project);
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
      });
      assert.equal(db.version, 1);
      db.close();
      assert.deepEqual(await readProject(project.id), project);
      assert.equal(await readProject("missing-project"), undefined);
    },
  );

  await suite.test(
    "saves immutable snapshots and exposes final writes to reads",
    async () => {
      const project = makeProject();
      const save = saveProject(project);
      project.files[0].content = "changed after enqueue";
      project.params.hue = 42;
      await save;
      const stored = await readProject(project.id);
      assert.notEqual(stored?.files[0].content, project.files[0].content);
      assert.equal(stored?.params.hue, 165);
      const final = {
        ...project,
        name: "Final edit",
        updated: Date.now() + 1000,
      };
      const pending = saveProject(final);
      assert.equal((await readProjects())[0].name, "Final edit");
      await pending;
    },
  );

  await suite.test(
    "duplicate has its own identity, files, and parameters",
    async () => {
      const original = makeProject();
      const copy = cloneProject(original);
      assert.notEqual(copy.id, original.id);
      copy.files[0].content = "copy only";
      copy.params.hue = 12;
      copy.variations = [{ ...copy.params }];
      assert.notEqual(copy.files[0].content, original.files[0].content);
      assert.notEqual(copy.params.hue, original.params.hue);
      await saveProject(original);
      await saveProject(copy);
      assert.deepEqual(await readProject(copy.id), copy);
      assert.deepEqual(await readProject(original.id), original);
      assert.equal(
        cloneProject({ ...original, name: "x".repeat(80) }).name.length,
        80,
      );
    },
  );

  await suite.test(
    "pending autosaves cannot resurrect a deleted project",
    async () => {
      const project = makeProject();
      const keep = makeProject();
      await saveProject(keep);
      const queued = saveProject(project);
      const deletion = deleteProject(project.id);
      await assert.rejects(saveProject(project), /deleted/);
      await Promise.all([queued, deletion]);
      assert.equal(await readProject(project.id), undefined);
      assert.deepEqual(await readProject(keep.id), keep);
    },
  );

  await suite.test(
    "failed writes and deletes reject, then the queue recovers",
    async (context) => {
      const project = makeProject();
      await saveProject(project);
      const failure = context.mock.method(indexedDB, "open", () => {
        throw new Error("Storage unavailable");
      });
      await assert.rejects(readProjects(), /Storage unavailable/);
      await assert.rejects(saveProject(project), /Storage unavailable/);
      await assert.rejects(deleteProject(project.id), /Storage unavailable/);
      failure.mock.restore();
      await saveProject({ ...project, name: "Recovered" });
      assert.equal((await readProject(project.id))?.name, "Recovered");
    },
  );

  await suite.test(
    "clears only the deleted project's last-opened marker",
    async () => {
      const project = makeProject();
      let active: string | null = project.id;
      Object.defineProperty(globalThis, "localStorage", {
        configurable: true,
        value: {
          getItem: () => active,
          removeItem: () => {
            active = null;
          },
        },
      });
      await saveProject(project);
      await deleteProject(project.id);
      assert.equal(active, null);
      active = "another-project";
      await deleteProject(crypto.randomUUID());
      assert.equal(active, "another-project");
      Reflect.deleteProperty(globalThis, "localStorage");
    },
  );

  await suite.test(
    "ZIP round trip preserves binary files and project settings",
    async () => {
      const project = makeProject(
        templates.find((template) => template.sound)!,
      );
      project.name = "Sound project";
      project.params = { hue: 90, density: 30, speed: 15 };
      project.files.push({
        name: "assets/bytes.bin",
        binary: true,
        mime: "application/octet-stream",
        content: "data:application/octet-stream;base64,AAECAw==",
      });
      const imported = await importProjectZIP(
        new File([projectZIP(project)], "project.zip"),
      );
      assert.notEqual(imported.id, project.id);
      assert.equal(imported.name, project.name);
      assert.equal(imported.version, project.version);
      assert.equal(imported.template, project.template);
      assert.deepEqual(imported.params, project.params);
      assert.deepEqual(
        imported.files.find((file) => file.binary),
        project.files.find((file) => file.binary),
      );
      assert.equal(
        imported.files.find((file) => file.name === "sketch.js")?.content,
        project.files[0].content,
      );
    },
  );

  await suite.test(
    "repeated exports keep source intact, with one current set of standalone defaults",
    async () => {
      const original = makeProject();
      const index = original.files.find((f) => f.name === "index.html")!;
      index.content = index.content.replace("<head>", '<head lang="en">');
      let project = original;
      for (const hue of [15, 90, 270]) {
        project.params.hue = hue;
        const zip = new File([projectZIP(project)], "repeat.zip");
        const html = strFromU8(
          unzipSync(new Uint8Array(await zip.arrayBuffer()))["index.html"],
        );
        assert.equal(html.match(/window\.studio \?\?=/g)?.length, 1);
        assert.ok(html.includes(JSON.stringify(project.params)));
        project = await importProjectZIP(zip);
        assert.equal(project.params.hue, hue);
        assert.deepEqual(
          project.files.map(({ name, content }) => [name, content]),
          original.files.map(({ name, content }) => [name, content]),
        );
      }
    },
  );

  await suite.test(
    "an authored README and JSON files survive metadata name collisions",
    async () => {
      const project = makeProject();
      project.files = project.files.filter((f) => f.name !== "style.css");
      project.files.push(
        { name: "README.txt", content: "My project notes" },
        { name: "canvas-project.json", content: '{"name":"My own file"}' },
        { name: "canvas-project-1.json", content: "[]" },
      );
      const copy = await importProjectZIP(
        new File([projectZIP(project)], "test.zip"),
      );
      assert.equal(copy.name, project.name);
      assert.deepEqual(
        copy.files.map(({ name, content }) => [name, content]),
        project.files.map(({ name, content }) => [name, content]),
      );
    },
  );

  await suite.test(
    "legacy ZIPs recover from duplicated defaults without changing other scripts",
    async () => {
      const { name, version, params, template } = makeProject();
      const defaults =
        "\n<script>window.studio ??= " + JSON.stringify(params) + ";</script>";
      const authored = "<script>window.studio ??= { custom: true };</script>";
      const zip = zipSync({
        "index.html": strToU8(
          "<head>" + defaults.repeat(3) + authored + "</head>",
        ),
        "canvas-project.json": strToU8(
          JSON.stringify({ name, version, params, template }),
        ),
        "README.txt": strToU8("Keep my notes"),
      });
      const copy = await importProjectZIP(
        new File([zip as Uint8Array<ArrayBuffer>], "legacy.zip"),
      );
      assert.equal(copy.files[0].content, "<head>" + authored + "</head>");
      assert.equal(copy.files[1].content, "Keep my notes");
    },
  );

  await suite.test(
    "old projects already in browser storage keep edited notes and get fresh defaults",
    async () => {
      const project = makeProject();
      const index = project.files.find((file) => file.name === "index.html")!;
      const original = index.content;
      const defaults =
        "\n<script>window.studio ??= " +
        JSON.stringify(project.params) +
        ";</script>";
      index.content = original.replace("<head>", "<head>" + defaults.repeat(2));
      project.files.push({ name: "README.txt", content: "Personal notes" });
      project.params.hue = 310;
      const zip = new File([projectZIP(project)], "previous.zip");
      const entries = unzipSync(new Uint8Array(await zip.arrayBuffer()));
      const exported = strFromU8(entries["index.html"]);
      assert.equal(exported.match(/window\.studio \?\?=/g)?.length, 1);
      assert.ok(exported.includes(JSON.stringify(project.params)));
      assert.equal(strFromU8(entries["README.txt"]), "Personal notes");
      const reopened = await importProjectZIP(zip);
      assert.equal(
        reopened.files.find((file) => file.name === "index.html")!.content,
        original,
      );
    },
  );

  await suite.test(
    "ZIP validates empty, invalid, oversized, and duplicate paths",
    async () => {
      const archive = (files: Record<string, Uint8Array>) =>
        new File([zipSync(files) as Uint8Array<ArrayBuffer>], "test.zip");
      await assert.rejects(importProjectZIP(archive({})), /does not contain/);
      await assert.rejects(importProjectZIP(new File(["bad"], "test.zip")));
      await assert.rejects(
        importProjectZIP(archive({ "bad\\path.js": strToU8("test") })),
        /unsupported/,
      );
      await assert.rejects(
        importProjectZIP(
          archive({
            "folder/index.html": strToU8("a"),
            "index.html": strToU8("b"),
          }),
        ),
        /duplicate/,
      );
      const many = Object.fromEntries(
        Array.from({ length: 201 }, (_, index) => [`${index}.js`, strToU8("")]),
      );
      await assert.rejects(importProjectZIP(archive(many)), /200 files/);
      await assert.rejects(
        importProjectZIP(
          archive({ "large.bin": new Uint8Array(50 * 1024 * 1024 + 1) }),
        ),
        /50 MB/,
      );
    },
  );

  await suite.test(
    "deleting the final projects leaves an empty library",
    async () => {
      for (const project of await readProjects())
        await deleteProject(project.id);
      assert.deepEqual(await readProjects(), []);
    },
  );
});
