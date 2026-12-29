"use client";
import "@/components/work.css";
import { useMemo, useState } from "react";
import { Shell } from "@/components/shell";
import { Icon } from "@/components/icons";
import { useAccess } from "@/components/access";
import { Dropdown } from "@/components/ui";
import { notifyLocal } from "@/lib/notify";
import { allEmployees, useMaster } from "@/lib/master-store";
import {
  ME_ID, PRIORITIES, PRIORITY_COLORS, PROJECT_AREAS, PROJECT_COLORS, STATUSES,
  employeeById, uid, useWorkStore,
  type Priority, type Project, type Task, type TaskStatus,
} from "@/lib/work-store";

const today = () => new Date().toISOString().slice(0, 10);
const fmtDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const isOverdue = (t: Task) => t.status !== "done" && t.due < today();

function Avatar({ id, small = false }: { id: string; small?: boolean }) {
  const e = employeeById(id);
  const { state: masterState } = useMaster();
  const src = masterState.profileImages[id];
  const title = e ? `${e.name} - ${e.designation}` : "Unassigned";
  if (src) {
    return (
      <span className={`wk-avatar has-image${small ? " sm" : ""}`} style={{ background: e?.color ?? "#94a3b8" }} title={title} data-testid="avatar-image">
        {/* eslint-disable-next-line @next/next/no-img-element -- data URL avatar */}
        <img src={src} alt={e ? `${e.name} profile photo` : "Profile photo"} />
      </span>
    );
  }
  return <span className={`wk-avatar${small ? " sm" : ""}`} style={{ background: e?.color ?? "#94a3b8" }} title={title}>{e?.initials ?? "-"}</span>;
}

export default function ProjectsPage() {
  const { state, update } = useWorkStore();
  const { state: masterState } = useMaster();
  const employees = allEmployees(masterState);
  const departments = masterState.departments;
  const { can, ready: accessReady } = useAccess();
  const canCreate = !accessReady || can("projects", "create");
  const canEdit = !accessReady || can("projects", "edit");
  const canDelete = !accessReady || can("projects", "delete");

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [view, setView] = useState<"board" | "list">("board");
  const [search, setSearch] = useState("");
  const [areaFilter, setAreaFilter] = useState("All");
  const [priorityFilter, setPriorityFilter] = useState("All");
  const [myTasks, setMyTasks] = useState(false);
  const [showProjectForm, setShowProjectForm] = useState(false);
  const [showTaskForm, setShowTaskForm] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<TaskStatus | null>(null);
  const [notice, setNotice] = useState("");

  const [pForm, setPForm] = useState({ name: "", area: PROJECT_AREAS[0], leadId: ME_ID, due: today(), description: "" });
  const [tForm, setTForm] = useState<{ title: string; assigneeId: string; priority: Priority; status: TaskStatus; due: string }>(
    { title: "", assigneeId: ME_ID, priority: "Medium", status: "todo", due: today() });

  const selected: Project | undefined =
    state.projects.find((p) => p.id === selectedId) ?? state.projects[0];

  const stats = useMemo(() => {
    const total = state.tasks.length;
    const done = state.tasks.filter((t) => t.status === "done").length;
    return {
      projects: state.projects.length,
      open: total - done,
      overdue: state.tasks.filter(isOverdue).length,
      completion: total ? Math.round((done / total) * 100) : 0,
      done, total,
    };
  }, [state]);

  const visibleProjects = state.projects.filter((p) =>
    (areaFilter === "All" || p.area === areaFilter) &&
    (`${p.name} ${p.area} ${p.description}`.toLowerCase().includes(search.toLowerCase()) ||
      state.tasks.some((t) => t.projectId === p.id && t.title.toLowerCase().includes(search.toLowerCase()))));

  const projectTasks = (projectId: string) => state.tasks.filter((t) => t.projectId === projectId);
  const progressOf = (projectId: string) => {
    const list = projectTasks(projectId);
    return list.length ? Math.round((list.filter((t) => t.status === "done").length / list.length) * 100) : 0;
  };

  const boardTasks = selected ? projectTasks(selected.id).filter((t) =>
    (!myTasks || t.assigneeId === ME_ID) &&
    (priorityFilter === "All" || t.priority === priorityFilter) &&
    t.title.toLowerCase().includes(search.toLowerCase())) : [];

  const flash = (msg: string) => { setNotice(msg); window.setTimeout(() => setNotice(""), 3500); };

  const createProject = () => {
    if (!pForm.name.trim()) return;
    const project: Project = {
      id: uid("prj"), name: pForm.name.trim(), area: pForm.area, leadId: pForm.leadId,
      due: pForm.due || today(), description: pForm.description.trim(),
      color: PROJECT_COLORS[state.projects.length % PROJECT_COLORS.length],
    };
    update((s) => ({ ...s, projects: [project, ...s.projects] }));
    setSelectedId(project.id);
    setPForm({ name: "", area: PROJECT_AREAS[0], leadId: ME_ID, due: today(), description: "" });
    setShowProjectForm(false);
    flash(`Project “${project.name}” created.`);
  };

  const deleteProject = (p: Project) => {
    if (!window.confirm(`Delete project “${p.name}” and its ${projectTasks(p.id).length} task(s)?`)) return;
    update((s) => ({
      ...s,
      projects: s.projects.filter((x) => x.id !== p.id),
      tasks: s.tasks.filter((t) => t.projectId !== p.id),
    }));
    if (selectedId === p.id) setSelectedId(null);
    flash(`Project “${p.name}” deleted.`);
  };

  const createTask = () => {
    if (!selected || !tForm.title.trim()) return;
    const task: Task = {
      id: uid("tsk"), projectId: selected.id, title: tForm.title.trim(),
      assigneeId: tForm.assigneeId, priority: tForm.priority,
      status: tForm.status, due: tForm.due || today(),
    };
    update((s) => ({ ...s, tasks: [task, ...s.tasks] }));
    setTForm({ title: "", assigneeId: ME_ID, priority: "Medium", status: "todo", due: today() });
    setShowTaskForm(false);
    void notifyLocal("Task assigned", `${task.title} - ${employeeById(task.assigneeId)?.name ?? "Unassigned"}`, "/projects/");
    flash(`Task “${task.title}” added to ${selected.name}.`);
  };

  const moveTask = (taskId: string, status: TaskStatus) =>
    update((s) => ({ ...s, tasks: s.tasks.map((t) => (t.id === taskId ? { ...t, status } : t)) }));

  const deleteTask = (t: Task) => {
    if (!window.confirm(`Delete task “${t.title}”?`)) return;
    update((s) => ({ ...s, tasks: s.tasks.filter((x) => x.id !== t.id) }));
  };

  const taskMeta = (t: Task) => (
    <div className="wk-task-meta">
      <span className="wk-badge" style={{ background: `${PRIORITY_COLORS[t.priority]}1f`, color: PRIORITY_COLORS[t.priority] }}>{t.priority}</span>
      <Avatar id={t.assigneeId} small />
      <span>{employeeById(t.assigneeId)?.name ?? "Unassigned"}</span>
      <span className={isOverdue(t) ? "wk-overdue" : "wk-muted"}>
        <Icon name="calendar" size={12} /> {fmtDate(t.due)}{isOverdue(t) ? " · overdue" : ""}
      </span>
    </div>
  );

  const taskControls = (t: Task) => (
    <div className="wk-task-actions">
      <Dropdown size="sm" ariaLabel={`Move “${t.title}” to status`} testId={`task-status-${t.id}`}
        value={t.status} disabled={!canEdit}
        onChange={(v) => moveTask(t.id, v as TaskStatus)}
        options={STATUSES.map((s) => ({ value: s.id, label: s.label }))} />
      {canDelete && (
        <button className="wk-icon-btn danger" aria-label={`Delete task ${t.title}`}
          data-testid={`task-delete-${t.id}`} onClick={() => deleteTask(t)}>
          <Icon name="trash" size={14} />
        </button>
      )}
    </div>
  );

  return (
    <Shell>
      <div className="wk">
        <div className="wk-head">
          <div>
            <p className="eyebrow">Module 3 · Project management</p>
            <h1><span className="wk-head-icon" style={{ background: "linear-gradient(135deg,#ea580c,#db2777)" }}><Icon name="kanban" size={20} /></span>Projects</h1>
            <p>Kanban and list views across every Orynez product - assign, prioritise and track work to done.</p>
          </div>
          <div className="wk-head-actions">
            {canCreate && (
              <button className="wk-btn" data-testid="project-new" onClick={() => setShowProjectForm(!showProjectForm)}>
                <Icon name="plus" size={16} /> New project
              </button>
            )}
          </div>
        </div>

        {notice && <div className="wk-notice" role="status"><Icon name="check-circle" size={16} /><span>{notice}</span></div>}
        {!canCreate && !canEdit && (
          <div className="wk-notice" role="status"><Icon name="lock" size={16} />
            <span>Your current role can view projects but not create or edit them. Switch roles in the top bar to preview other access levels.</span></div>
        )}

        <section className="wk-stats" aria-label="Project statistics">
          {[
            { label: "Projects", value: stats.projects, note: "across Orynez", icon: "layers" as const, color: "#2563eb" },
            { label: "Open tasks", value: stats.open, note: `${stats.total} total`, icon: "clipboard-check" as const, color: "#d97706" },
            { label: "Overdue", value: stats.overdue, note: "past due, not done", icon: "clock" as const, color: "#e11d48" },
            { label: "Completion", value: stats.total ? `${stats.completion}%` : "-", note: stats.total ? `${stats.done} of ${stats.total} done` : "No tasks yet", icon: "check-circle" as const, color: "#0d9488" },
          ].map((s) => (
            <article className="wk-stat" key={s.label}>
              <span className="wk-stat-icon" style={{ background: `${s.color}1f`, color: s.color }}><Icon name={s.icon} size={19} /></span>
              <div><p>{s.label}</p><strong>{s.value}</strong><small>{s.note}</small></div>
            </article>
          ))}
        </section>

        {showProjectForm && canCreate && (
          <form className="wk-card wk-form" data-testid="project-form"
            onSubmit={(e) => { e.preventDefault(); createProject(); }}>
            <h2>Create project</h2>
            <div className="wk-form-grid">
              <label className="wk-field">Project name *
                <input data-testid="project-name" required value={pForm.name} placeholder="e.g. Rivaa pilot rollout"
                  onChange={(e) => setPForm({ ...pForm, name: e.target.value })} /></label>
              <label className="wk-field">Product / department
                <Dropdown testId="project-area" ariaLabel="Product or department" value={pForm.area}
                  onChange={(v) => setPForm({ ...pForm, area: v })}
                  options={[
                    ...PROJECT_AREAS.slice(0, 6).map((a) => ({ value: a, label: a, group: "Products" })),
                    ...departments.map((d) => ({ value: d, label: d, group: "Departments" })),
                  ]} /></label>
              <label className="wk-field">Project lead
                <Dropdown testId="project-lead" ariaLabel="Project lead" value={pForm.leadId}
                  placeholder="No people yet"
                  onChange={(v) => setPForm({ ...pForm, leadId: v })}
                  options={employees.map((e) => ({ value: e.id, label: e.name, detail: e.role || e.designation }))} /></label>
              <label className="wk-field">Due date
                <input type="date" data-testid="project-due" value={pForm.due}
                  onChange={(e) => setPForm({ ...pForm, due: e.target.value })} /></label>
              <label className="wk-field full">Description
                <textarea rows={2} value={pForm.description} placeholder="What does done look like?"
                  onChange={(e) => setPForm({ ...pForm, description: e.target.value })} /></label>
            </div>
            <div className="wk-form-actions">
              <button type="button" className="wk-btn secondary" onClick={() => setShowProjectForm(false)}>Cancel</button>
              <button type="submit" className="wk-btn" data-testid="project-create"><Icon name="plus" size={15} /> Create project</button>
            </div>
          </form>
        )}

        <div className="wk-toolbar">
          <label className="wk-search"><Icon name="search" size={16} />
            <input data-testid="project-search" placeholder="Search projects and tasks…" value={search}
              onChange={(e) => setSearch(e.target.value)} aria-label="Search projects and tasks" /></label>
          <Dropdown ariaLabel="Filter by product or department" value={areaFilter}
            onChange={setAreaFilter}
            options={[{ value: "All", label: "All areas" }, ...PROJECT_AREAS.map((a) => ({ value: a, label: a }))]} />
          <Dropdown ariaLabel="Filter tasks by priority" value={priorityFilter}
            onChange={setPriorityFilter}
            options={[{ value: "All", label: "All priorities" }, ...PRIORITIES.map((p) => ({ value: p, label: p }))]} />
          <button className={`wk-btn secondary small${myTasks ? " active" : ""}`} data-testid="my-tasks-toggle"
            aria-pressed={myTasks} onClick={() => setMyTasks(!myTasks)}>
            <Icon name="user-check" size={14} /> My tasks
          </button>
          <div className="wk-seg" role="group" aria-label="Task view">
            <button data-testid="view-board" className={view === "board" ? "active" : ""} onClick={() => setView("board")}>
              <Icon name="kanban" size={14} /> Board</button>
            <button data-testid="view-list" className={view === "list" ? "active" : ""} onClick={() => setView("list")}>
              <Icon name="file-text" size={14} /> List</button>
          </div>
        </div>

        {visibleProjects.length === 0 ? (
          <section className="wk-card wk-empty">
            <h3>{state.projects.length === 0 ? "No data yet - add your first project" : "No projects match"}</h3>
            <p>{state.projects.length === 0
              ? "Projects and their tasks will appear here once created."
              : `Try a different search or filter${canCreate ? ", or create a new project above" : ""}.`}</p>
            {state.projects.length === 0 && canCreate && (
              <button className="wk-btn" onClick={() => setShowProjectForm(true)}><Icon name="plus" size={15} /> New project</button>
            )}
          </section>
        ) : (
          <section className="wk-projects" aria-label="Projects">
            {visibleProjects.map((p) => {
              const list = projectTasks(p.id);
              const overdue = list.filter(isOverdue).length;
              return (
                <button key={p.id} type="button" data-testid={`project-card-${p.id}`}
                  className={`wk-card wk-project${selected?.id === p.id ? " selected" : ""}`}
                  style={{ ["--accent" as string]: p.color }}
                  onClick={() => setSelectedId(p.id)} aria-pressed={selected?.id === p.id}>
                  <div className="wk-project-top">
                    <h3>{p.name}</h3>
                    <span className="wk-badge" style={{ background: `${p.color}1f`, color: p.color }}>{p.area}</span>
                  </div>
                  <p>{p.description || "No description yet."}</p>
                  <div className="wk-progress" role="progressbar" aria-valuenow={progressOf(p.id)} aria-valuemin={0} aria-valuemax={100} aria-label={`${p.name} progress`}>
                    <i style={{ width: `${progressOf(p.id)}%`, background: p.color }} />
                  </div>
                  <div className="wk-project-meta">
                    <strong>{list.length ? `${progressOf(p.id)}%` : "-"}</strong>
                    <span>{list.filter((t) => t.status === "done").length}/{list.length} tasks</span>
                    {overdue > 0 && <span className="wk-overdue">{overdue} overdue</span>}
                    <span style={{ marginLeft: "auto", display: "inline-flex", gap: 6, alignItems: "center" }}>
                      <Avatar id={p.leadId} small /> {employeeById(p.leadId)?.name ?? "-"}
                    </span>
                  </div>
                  <div className="wk-project-meta" style={{ marginTop: 5 }}>
                    <span className="wk-muted"><Icon name="calendar" size={12} /> Due {fmtDate(p.due)}</span>
                  </div>
                </button>
              );
            })}
          </section>
        )}

        {selected && (
          <>
            <div className="wk-board-head">
              <span className="wk-chan-hash" style={{ background: selected.color }}><Icon name="kanban" size={16} /></span>
              <h2>{selected.name}</h2>
              <span className="wk-badge" style={{ background: `${selected.color}1f`, color: selected.color }}>{selected.area}</span>
              <span className="wk-muted">Lead {employeeById(selected.leadId)?.name ?? "-"} · due {fmtDate(selected.due)} · {projectTasks(selected.id).length ? `${progressOf(selected.id)}% complete` : "no tasks yet"}</span>
              <span style={{ marginLeft: "auto", display: "inline-flex", gap: 8, flexWrap: "wrap" }}>
                {canDelete && (
                  <button className="wk-btn danger small" data-testid="project-delete" onClick={() => deleteProject(selected)}>
                    <Icon name="trash" size={14} /> Delete project</button>
                )}
                {canCreate && (
                  <button className="wk-btn small" data-testid="task-new" onClick={() => setShowTaskForm(!showTaskForm)}>
                    <Icon name="plus" size={14} /> Add task</button>
                )}
              </span>
            </div>

            {showTaskForm && canCreate && (
              <form className="wk-card wk-form" data-testid="task-form"
                onSubmit={(e) => { e.preventDefault(); createTask(); }}>
                <h2>Add task to {selected.name}</h2>
                <div className="wk-form-grid">
                  <label className="wk-field">Task title *
                    <input data-testid="task-title" required value={tForm.title} placeholder="e.g. Review onboarding copy"
                      onChange={(e) => setTForm({ ...tForm, title: e.target.value })} /></label>
                  <label className="wk-field">Assignee
                    <Dropdown testId="task-assignee" ariaLabel="Assignee" value={tForm.assigneeId}
                      placeholder="No people yet"
                      onChange={(v) => setTForm({ ...tForm, assigneeId: v })}
                      options={employees.map((e) => ({ value: e.id, label: e.name, detail: e.department }))} /></label>
                  <label className="wk-field">Priority
                    <Dropdown testId="task-priority" ariaLabel="Priority" value={tForm.priority}
                      onChange={(v) => setTForm({ ...tForm, priority: v as Priority })}
                      options={PRIORITIES.map((p) => ({ value: p, label: p }))} /></label>
                  <label className="wk-field">Status
                    <Dropdown testId="task-status-new" ariaLabel="Status" value={tForm.status}
                      onChange={(v) => setTForm({ ...tForm, status: v as TaskStatus })}
                      options={STATUSES.map((s) => ({ value: s.id, label: s.label }))} /></label>
                  <label className="wk-field">Due date
                    <input type="date" data-testid="task-due" value={tForm.due}
                      onChange={(e) => setTForm({ ...tForm, due: e.target.value })} /></label>
                </div>
                <div className="wk-form-actions">
                  <button type="button" className="wk-btn secondary" onClick={() => setShowTaskForm(false)}>Cancel</button>
                  <button type="submit" className="wk-btn" data-testid="task-create"><Icon name="plus" size={15} /> Create task</button>
                </div>
              </form>
            )}

            {boardTasks.length === 0 && (
              <section className="wk-card wk-empty" style={{ marginBottom: 12 }}>
                <h3>No tasks here{myTasks ? " assigned to you" : ""}</h3>
                <p>{search || priorityFilter !== "All" ? "Adjust the search or priority filter." : canCreate ? "Add the first task with “Add task”." : "Tasks will appear here once created."}</p>
              </section>
            )}

            {view === "board" ? (
              <section className="wk-board" aria-label={`${selected.name} board`}>
                {STATUSES.map((status) => {
                  const col = boardTasks.filter((t) => t.status === status.id);
                  return (
                    <div key={status.id} data-testid={`column-${status.id}`}
                      className={`wk-col${dragOver === status.id ? " drag-over" : ""}`}
                      onDragOver={(e) => { if (canEdit) { e.preventDefault(); setDragOver(status.id); } }}
                      onDragLeave={() => setDragOver(null)}
                      onDrop={(e) => {
                        e.preventDefault(); setDragOver(null);
                        const id = e.dataTransfer.getData("text/plain") || dragId;
                        if (id && canEdit) moveTask(id, status.id);
                        setDragId(null);
                      }}>
                      <div className="wk-col-head" style={{ color: status.color }}>
                        <span className="dot" style={{ background: status.color, width: 9, height: 9 }} />
                        {status.label}<span className="wk-count">{col.length}</span>
                      </div>
                      {col.length === 0 && <div className="wk-col-empty">No tasks{canEdit ? " - drag one here" : ""}</div>}
                      {col.map((t) => (
                        <article key={t.id} data-testid={`task-card-${t.id}`}
                          className={`wk-task${dragId === t.id ? " dragging" : ""}`}
                          style={{ ["--accent" as string]: PRIORITY_COLORS[t.priority] }}
                          draggable={canEdit}
                          onDragStart={(e) => { setDragId(t.id); e.dataTransfer.setData("text/plain", t.id); }}
                          onDragEnd={() => { setDragId(null); setDragOver(null); }}>
                          <h4>{t.title}</h4>
                          {taskMeta(t)}
                          {taskControls(t)}
                        </article>
                      ))}
                    </div>
                  );
                })}
              </section>
            ) : (
              <section className="wk-list" aria-label={`${selected.name} task list`}>
                {boardTasks.map((t) => {
                  const status = STATUSES.find((s) => s.id === t.status)!;
                  return (
                    <div key={t.id} data-testid={`task-row-${t.id}`} className="wk-list-row"
                      style={{ ["--accent" as string]: PRIORITY_COLORS[t.priority] }}>
                      <span className="wk-list-title">{t.title}</span>
                      <span className="wk-badge" style={{ background: `${status.color}1f`, color: status.color }}>{status.label}</span>
                      {taskMeta(t)}
                      <Dropdown size="sm" ariaLabel={`Move “${t.title}” to status`} value={t.status} disabled={!canEdit}
                        onChange={(v) => moveTask(t.id, v as TaskStatus)}
                        options={STATUSES.map((s) => ({ value: s.id, label: s.label }))} />
                      {canDelete && (
                        <button className="wk-icon-btn danger" aria-label={`Delete task ${t.title}`} onClick={() => deleteTask(t)}>
                          <Icon name="trash" size={14} /></button>
                      )}
                    </div>
                  );
                })}
              </section>
            )}
            {canEdit && boardTasks.length > 0 && (
              <p className="wk-muted" style={{ marginTop: 12 }}>Drag cards between columns or use the status menu on each card.</p>
            )}
          </>
        )}
      </div>
    </Shell>
  );
}
