"use client";

import { AppearanceSelect, useAppearance } from "./appearance";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  PlusIcon,
  UploadSimpleIcon,
  FolderOpenIcon,
  MagnifyingGlassIcon,
  DotsThreeIcon,
  PencilSimpleIcon,
  CopyIcon,
  DownloadSimpleIcon,
  TrashIcon,
  PushPinIcon,
  CaretDownIcon,
  SquaresFourIcon,
  ListIcon,
} from "@phosphor-icons/react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogAction,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { Toaster, toast } from "sonner";
import { VelograMark } from "./brand";
import {
  cloneProject,
  deleteProject,
  readProjects,
  saveProject,
  type Project,
} from "./projects";
import { templates, makeProject, type Template } from "./templates";
import {
  FeaturedSketch,
  StarterGallery,
  LibrarySearch,
} from "./starter-gallery";
import Image from "next/image";
import { exportProjectZIP, importProjectZIP } from "./project-archive";

function subscribeLibrary(listener: () => void) {
  window.addEventListener("hashchange", listener);
  return () => window.removeEventListener("hashchange", listener);
}

function ProjectCover({ project }: { project: Project }) {
  if (project.thumbnail)
    return (
      <Image
        src={project.thumbnail.data}
        alt={`Last captured artwork for ${project.name}`}
        fill
        unoptimized
        sizes="(max-width: 600px) 90vw, 25vw"
      />
    );
  const file =
    project.files.find((f) => f.name === "sketch.js" && !f.binary) ??
    project.files.find((f) => !f.binary);
  const lines = file?.content
    .slice(0, 2400)
    .split("\n")
    .filter((line) => line.trim())
    .slice(0, 7);
  return (
    <span
      className="project-source"
      aria-hidden="true"
      style={
        { "--ink": `hsl(${project.params.hue} 75% 72%)` } as React.CSSProperties
      }
    >
      <strong>{file?.name ?? "Sketch"}</strong>
      {lines?.map((line, index) => (
        <span key={index}>{line.slice(0, 80)}</span>
      ))}
    </span>
  );
}

type ProjectDialog = { kind: "rename"; project: Project } | null;

export default function ProjectLibrary() {
  const router = useRouter();
  const [projects, setProjects] = useState<Project[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("recent");
  const { dark } = useAppearance();
  const mine = useSyncExternalStore(
    subscribeLibrary,
    () => location.hash === "#sketches",
    () => false,
  );
  const [list, setList] = useState(false);
  const [pins, setPins] = useState<string[]>([]);
  const pin = (id: string) => {
    const next = pins.includes(id)
      ? pins.filter((key) => key !== id)
      : [...pins, id];
    setPins(next);
    try {
      localStorage.setItem("velogra-pins", JSON.stringify(next));
    } catch {
      toast.error("Pins could not be saved in this browser.");
    }
  };
  const opening = useRef(false);
  const returnFocus = useRef<HTMLElement | null>(null);
  const [dialog, setDialog] = useState<ProjectDialog>(null);
  const [name, setName] = useState("");
  const [formError, setFormError] = useState("");
  const [deleting, setDeleting] = useState<Project | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const upload = useRef<HTMLInputElement>(null);
  const alive = useRef(true);

  const load = useCallback(async () => {
    try {
      const items = await readProjects();
      if (alive.current) {
        setProjects(items);
        setStatus("ready");
      }
    } catch {
      if (alive.current) setStatus("error");
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    queueMicrotask(() => {
      if (!alive.current) return;
      void load();
      try {
        const stored = JSON.parse(localStorage.getItem("velogra-pins") ?? "[]");
        if (Array.isArray(stored))
          setPins(stored.filter((key) => typeof key === "string"));
        setList(localStorage.getItem("velogra-layout") === "list");
      } catch {}
    });
    return () => {
      alive.current = false;
    };
  }, [load]);

  useEffect(() => {
    try {
      document.documentElement.classList.toggle(
        "reduce-motion",
        localStorage.getItem("velogra-reduce-motion") === "true",
      );
    } catch {}
  }, []);

  const perform = async (operation: () => Promise<void>) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setFormError("");
    try {
      await operation();
    } catch (error) {
      opening.current = false;
      const message =
        error instanceof Error
          ? error.message
          : "Could not update your projects. Try again.";
      setFormError(message);
      toast.error(message);
    } finally {
      // Keep creation/import locked while the saved project's route loads.
      if (!opening.current) {
        pending.current = false;
        if (alive.current) setBusy(false);
      }
    }
  };

  const start = (template: Template, hue?: number) =>
    void perform(async () => {
      const project = makeProject(template);
      if (hue !== undefined) project.params.hue = hue;
      if (template.id === "blank") project.name = "Untitled sketch";
      await saveProject(project);
      opening.current = true;
      router.push(`/studio/${encodeURIComponent(project.id)}`);
    });
  const create = () =>
    start(templates.find((template) => template.id === "blank")!);
  const rename = (project: Project) => {
    returnFocus.current = document.getElementById(
      `project-options-${project.id}`,
    );
    setName(project.name);
    setFormError("");
    setDialog({ kind: "rename", project });
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || trimmed.length > 80) {
      setFormError("Enter a project name between 1 and 80 characters.");
      return;
    }
    if (!dialog) return;
    void perform(async () => {
      const project = {
        ...dialog.project,
        name: trimmed,
        updated: Date.now(),
      };
      await saveProject(project);
      setProjects((items) =>
        items.map((item) => (item.id === project.id ? project : item)),
      );
      setDialog(null);
      toast.success("Project renamed");
    });
  };
  const duplicate = (project: Project) =>
    void perform(async () => {
      const copy = cloneProject(project);
      await saveProject(copy);
      setProjects((items) => [copy, ...items]);
      toast.success("Project duplicated");
    });
  const importZIP = (file: File | undefined) => {
    if (!file) return;
    void perform(async () => {
      const project = await importProjectZIP(file);
      await saveProject(project);
      opening.current = true;
      router.push(`/studio/${encodeURIComponent(project.id)}`);
    });
  };
  const remove = () => {
    if (!deleting) return;
    const project = deleting;
    void perform(async () => {
      await deleteProject(project.id);
      setProjects((items) => items.filter((item) => item.id !== project.id));
      if (pins.includes(project.id)) pin(project.id);
      setDeleting(null);
      toast.success("Project deleted");
    });
  };
  const visible = projects
    .filter((project) =>
      project.name
        .toLocaleLowerCase()
        .includes(search.trim().toLocaleLowerCase()),
    )
    .sort(
      (a, b) =>
        Number(pins.includes(b.id)) - Number(pins.includes(a.id)) ||
        (sort === "name"
          ? a.name.localeCompare(b.name)
          : b.updated - a.updated),
    );

  return (
    <main className={`project-library ${dark ? "dark" : ""}`} aria-busy={busy}>
      <a className="skip-link" href={mine ? "#sketches" : "#starters"}>
        Skip to sketches
      </a>
      <header className="topbar library-topbar">
        <Link href="/" className="brand" aria-label="Velogra home">
          <VelograMark className="brand-mark" />
          <strong>velogra</strong>
        </Link>
        <nav aria-label="Library">
          <a href="#explore" aria-current={!mine ? "page" : undefined}>
            Explore
          </a>
          <a href="#sketches" aria-current={mine ? "page" : undefined}>
            My sketches {projects.length > 0 && <span>{projects.length}</span>}
          </a>
        </nav>
        <div className="top-actions">
          <AppearanceSelect compact />
          <button
            className="import-button"
            disabled={busy || status !== "ready"}
            onClick={() => upload.current?.click()}
            aria-label="Import ZIP"
            title="Import ZIP"
          >
            <UploadSimpleIcon size={17} /> <span>Import ZIP</span>
          </button>
          <button
            id="new-project"
            className="primary-button"
            disabled={busy || status !== "ready"}
            onClick={create}
          >
            <PlusIcon size={17} weight="bold" /> Blank sketch
          </button>
        </div>
      </header>
      <section
        className="library-content"
        aria-label={mine ? "Your sketches" : "Explore"}
      >
        {!mine && (
          <FeaturedSketch onRemix={start} busy={busy || status !== "ready"} />
        )}
        {mine && (
          <div className="collection-heading" id="sketches" tabIndex={-1}>
            <h1>
              My sketches <span>{projects.length}</span>
            </h1>
            {projects.length > 0 && (
              <div className="library-toolbar">
                <LibrarySearch
                  label="Search projects"
                  value={search}
                  onChange={setSearch}
                />
                <label className="library-sort">
                  <select
                    aria-label="Sort projects"
                    value={sort}
                    onChange={(event) => setSort(event.target.value)}
                  >
                    <option value="recent">Recently edited</option>
                    <option value="name">Name</option>
                  </select>
                  <CaretDownIcon size={13} />
                </label>
                <button
                  aria-label={list ? "Grid view" : "List view"}
                  title={list ? "Grid view" : "List view"}
                  className="icon-button cycle-starters"
                  onClick={() => {
                    setList(!list);
                    try {
                      localStorage.setItem(
                        "velogra-layout",
                        list ? "grid" : "list",
                      );
                    } catch {}
                  }}
                >
                  {list ? (
                    <SquaresFourIcon size={18} />
                  ) : (
                    <ListIcon size={18} />
                  )}
                </button>
              </div>
            )}
            <span className="sr-only" role="status">
              {visible.length}{" "}
              {visible.length === 1 ? "matching project" : "matching projects"}
            </span>
          </div>
        )}
        {status === "loading" ? (
          <div className="library-empty" role="status">
            <FolderOpenIcon size={36} />
            <h2>Opening your library…</h2>
          </div>
        ) : status === "error" ? (
          <div className="library-empty" role="alert">
            <FolderOpenIcon size={36} />
            <h2>Your library couldn’t be opened.</h2>
            <p>
              Device storage is unavailable. Your projects have not been
              changed.
            </p>
            <button
              className="outline-button"
              onClick={() => {
                setStatus("loading");
                void load();
              }}
            >
              Try again
            </button>
          </div>
        ) : !mine ? (
          <div id="starters" tabIndex={-1}>
            <StarterGallery onSelect={start} busy={busy} />
          </div>
        ) : projects.length === 0 ? (
          <div className="library-empty">
            <FolderOpenIcon size={32} />
            <h2>Start your first sketch</h2>
            <p>
              Open a starter or create a blank sketch. Velogra saves your work
              in this browser.
            </p>
            <a href="#explore" className="outline-button">
              Explore starters
            </a>
          </div>
        ) : visible.length === 0 ? (
          <div className="library-empty">
            <MagnifyingGlassIcon size={36} />
            <h2>No projects found.</h2>
            <p>Try a different name or clear your search.</p>
            <button className="outline-button" onClick={() => setSearch("")}>
              Clear search
            </button>
          </div>
        ) : (
          <div className={`project-grid ${list ? "project-list" : ""}`}>
            {visible.map((project) => {
              const pinned = pins.includes(project.id);
              return (
                <article className="library-card" key={project.id}>
                  <button
                    className="library-card-open"
                    disabled={busy}
                    aria-label={`Open ${project.name}`}
                    onClick={() =>
                      router.push(`/studio/${encodeURIComponent(project.id)}`)
                    }
                  >
                    <span className="project-art">
                      <ProjectCover project={project} />
                    </span>
                    <span className="library-card-copy">
                      <strong title={project.name}>{project.name}</strong>
                      <span className="library-card-meta">
                        <time
                          dateTime={new Date(project.updated).toISOString()}
                          title={new Date(project.updated).toLocaleString()}
                        >
                          {new Date(project.updated).toLocaleDateString(
                            undefined,
                            { month: "short", day: "numeric", year: "numeric" },
                          )}
                        </time>
                        {" · "}
                        {project.files.length}{" "}
                        {project.files.length === 1 ? "file" : "files"}
                      </span>
                    </span>
                  </button>
                  <div className="library-card-actions">
                    <button
                      className="icon-button pin"
                      aria-pressed={pinned}
                      aria-label={`${pinned ? "Unpin" : "Pin"} ${project.name}`}
                      title={pinned ? "Unpin sketch" : "Pin to top"}
                      disabled={busy}
                      onClick={() => pin(project.id)}
                    >
                      <PushPinIcon
                        size={17}
                        weight={pinned ? "fill" : "regular"}
                      />
                    </button>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button
                          id={`project-options-${project.id}`}
                          className="icon-button"
                          disabled={busy}
                          aria-label={`Options for ${project.name}`}
                        >
                          <DotsThreeIcon size={23} />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem
                          onSelect={() =>
                            router.push(
                              `/studio/${encodeURIComponent(project.id)}`,
                            )
                          }
                        >
                          <FolderOpenIcon /> Open
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => rename(project)}>
                          <PencilSimpleIcon /> Rename
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => duplicate(project)}>
                          <CopyIcon /> Duplicate
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onSelect={() => {
                            try {
                              exportProjectZIP(project);
                              toast.success("Project exported");
                            } catch {
                              toast.error("Could not export this project.");
                            }
                          }}
                        >
                          <DownloadSimpleIcon /> Export ZIP
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          variant="destructive"
                          onSelect={() => {
                            returnFocus.current = document.getElementById(
                              `project-options-${project.id}`,
                            );
                            setFormError("");
                            setDeleting(project);
                          }}
                        >
                          <TrashIcon /> Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </article>
              );
            })}
          </div>
        )}
        <footer className="library-footer">
          <span>Velogra · Creative coding with p5.js</span>
          <span>Saved in this browser. Export a ZIP to keep a backup.</span>
        </footer>
      </section>
      <input
        ref={upload}
        type="file"
        accept=".zip,application/zip"
        className="sr-only"
        aria-label="Import project ZIP"
        tabIndex={-1}
        onChange={(event) => {
          importZIP(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
      <Dialog
        open={dialog !== null}
        onOpenChange={(open) => {
          if (!open && !pending.current) setDialog(null);
        }}
      >
        <DialogContent
          className="studio-dialog"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            returnFocus.current?.focus();
          }}
          onEscapeKeyDown={(event) => {
            if (busy) event.preventDefault();
          }}
          onPointerDownOutside={(event) => {
            if (busy) event.preventDefault();
          }}
        >
          <DialogHeader>
            <DialogTitle>Rename sketch</DialogTitle>
            <DialogDescription>
              Choose a name that makes this sketch easy to find.
            </DialogDescription>
          </DialogHeader>
          <form className="project-form" onSubmit={submit}>
            <label htmlFor="project-name">Project name</label>
            <input
              id="project-name"
              value={name}
              maxLength={80}
              disabled={busy}
              aria-invalid={!!formError}
              aria-describedby={formError ? "project-form-error" : undefined}
              onChange={(event) => {
                setName(event.target.value);
                setFormError("");
              }}
              autoFocus
            />
            {formError && (
              <p id="project-form-error" className="form-error" role="alert">
                {formError}
              </p>
            )}
            <div className="project-form-actions">
              <button
                type="button"
                className="outline-button"
                disabled={busy}
                onClick={() => setDialog(null)}
              >
                Cancel
              </button>
              <button type="submit" className="primary-button" disabled={busy}>
                {busy ? "Saving…" : "Save name"}
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      <AlertDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open && !pending.current) setDeleting(null);
        }}
      >
        <AlertDialogContent
          className="studio-dialog"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const target = returnFocus.current;
            if (target?.isConnected) target.focus();
            else document.getElementById("new-project")?.focus();
          }}
        >
          <AlertDialogTitle>Delete “{deleting?.name}”?</AlertDialogTitle>
          <AlertDialogDescription>
            This permanently removes this project and its files from this
            browser. Export a ZIP first if you want to keep a copy.
          </AlertDialogDescription>
          {formError && (
            <p className="form-error" role="alert">
              {formError}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Keep project</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={busy}
              onClick={(event) => {
                event.preventDefault();
                remove();
              }}
            >
              {busy ? "Deleting…" : "Delete project"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Toaster
        position="bottom-right"
        theme={dark ? "dark" : "light"}
        richColors
      />
    </main>
  );
}
