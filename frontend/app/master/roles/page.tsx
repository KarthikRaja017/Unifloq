"use client";
/**
 * Role builder: create/clone/delete custom roles, edit the page × action
 * permission matrix, assign roles to employees and preview any role.
 * Presets are protected (Super Admin locked; other presets view/clone
 * only). Every change saves immediately to the master store.
 */
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAccess } from "@/components/access";
import { Icon } from "@/components/icons";
import { Avatar, PageHeader, Shell } from "@/components/shell";
import { allEmployees, useMaster, type RoleDef } from "@/lib/master-store";
import { Dropdown, EmptyState, dash } from "@/components/ui";
import {
  ACTIONS,
  PAGES,
  ROLE_COLOURS,
  SUPER_ADMIN_ID,
  emptyMatrix,
  normalizeMatrix,
  slugifyRoleId,
  type ActionId,
  type PageId,
  type PermissionMatrix,
} from "@/lib/rbac";

export default function RolesPage() {
  const { state, ready, update } = useMaster();
  const { can, setViewAs } = useAccess();
  const canEdit = !ready || can("master", "edit");
  const roles = state.rbacRoles;

  const [selectedId, setSelectedId] = useState<string>(SUPER_ADMIN_ID);
  const [toast, setToast] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newColour, setNewColour] = useState<string>(ROLE_COLOURS[1]);
  const employees = allEmployees(state);
  const [assignEmployeeId, setAssignEmployeeId] = useState("emp-001");
  // Local drafts for the selected custom role's name/description,
  // committed on blur (matrix/colour/assignment save instantly).
  const [draftName, setDraftName] = useState("");
  const [draftDescription, setDraftDescription] = useState("");

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 4200);
    return () => clearTimeout(t);
  }, [toast]);

  const selected = roles.find((r) => r.id === selectedId) ?? roles[0];
  const selectedRef = useRef<string>("");
  useEffect(() => {
    if (selected && selectedRef.current !== selected.id) {
      selectedRef.current = selected.id;
      setDraftName(selected.name);
      setDraftDescription(selected.description);
    }
  }, [selected]);

  const memberCount = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const roleIds of Object.values(state.employeeRoles))
      for (const id of roleIds) counts[id] = (counts[id] ?? 0) + 1;
    return counts;
  }, [state.employeeRoles]);

  const saveRoles = (next: RoleDef[], message: string) => {
    update({ rbacRoles: next });
    setToast(message);
  };
  const patchRole = (id: string, patch: Partial<RoleDef>, message: string) =>
    saveRoles(roles.map((r) => (r.id === id ? { ...r, ...patch } : r)), message);

  const nameTaken = (name: string, exceptId?: string) =>
    roles.some((r) => r.id !== exceptId && r.name.trim().toLowerCase() === name.trim().toLowerCase());

  const createRole = () => {
    const name = newName.trim();
    if (!name) return setToast("Give the new role a name first.");
    if (nameTaken(name)) return setToast(`A role named “${name}” already exists.`);
    const role: RoleDef = {
      id: slugifyRoleId(name, roles),
      name,
      description: newDescription.trim(),
      colour: newColour,
      isPreset: false,
      permissions: emptyMatrix(),
    };
    saveRoles([...roles, role], `Role “${name}” created — now set its permissions below.`);
    setSelectedId(role.id);
    setNewName("");
    setNewDescription("");
  };

  const cloneRole = (source: RoleDef) => {
    let name = `${source.name} copy`;
    let n = 2;
    while (nameTaken(name)) name = `${source.name} copy ${n++}`;
    const role: RoleDef = {
      id: slugifyRoleId(name, roles),
      name,
      description: source.description,
      colour: source.colour,
      isPreset: false,
      permissions: normalizeMatrix(JSON.parse(JSON.stringify(source.permissions))),
    };
    saveRoles([...roles, role], `Cloned “${source.name}” as editable role “${name}”.`);
    setSelectedId(role.id);
  };

  const deleteRole = (role: RoleDef) => {
    const employeeRoles = Object.fromEntries(
      Object.entries(state.employeeRoles).map(([empId, ids]) => [empId, ids.filter((id) => id !== role.id)]),
    );
    update({
      rbacRoles: roles.filter((r) => r.id !== role.id),
      employeeRoles,
      viewAsRoleId: state.viewAsRoleId === role.id ? null : state.viewAsRoleId,
    });
    setConfirmDeleteId(null);
    if (selectedId === role.id) setSelectedId(SUPER_ADMIN_ID);
    setToast(`Role “${role.name}” deleted and unassigned from everyone.`);
  };

  const editable = canEdit && selected && !selected.isPreset;
  const setMatrix = (permissions: PermissionMatrix, message: string) => {
    if (!editable) return;
    patchRole(selected.id, { permissions: normalizeMatrix(permissions) }, message);
  };

  const togglePerm = (page: PageId, action: ActionId, checked: boolean) => {
    const next: PermissionMatrix = JSON.parse(JSON.stringify(selected.permissions));
    next[page][action] = checked;
    if (action === "view" && !checked)
      for (const a of ACTIONS) next[page][a.id] = false; // no view = no access at all
    const pageLabel = PAGES.find((p) => p.id === page)?.label;
    const actionLabel = ACTIONS.find((a) => a.id === action)?.label;
    setMatrix(next, `${selected.name}: ${actionLabel} on ${pageLabel} ${checked ? "granted" : "removed"}.`);
  };
  const togglePageAll = (page: PageId, checked: boolean) => {
    const next: PermissionMatrix = JSON.parse(JSON.stringify(selected.permissions));
    for (const a of ACTIONS) next[page][a.id] = checked;
    setMatrix(next, `${selected.name}: ${checked ? "all actions granted" : "all actions removed"} on ${PAGES.find((p) => p.id === page)?.label}.`);
  };
  const toggleActionAll = (action: ActionId, checked: boolean) => {
    const next: PermissionMatrix = JSON.parse(JSON.stringify(selected.permissions));
    for (const p of PAGES) {
      next[p.id][action] = checked;
      if (action === "view" && !checked) for (const a of ACTIONS) next[p.id][a.id] = false;
    }
    setMatrix(next, `${selected.name}: ${ACTIONS.find((a) => a.id === action)?.label} ${checked ? "granted" : "removed"} on every page.`);
  };

  const commitDetails = () => {
    if (!editable) return;
    const name = draftName.trim();
    if (!name || nameTaken(name, selected.id)) {
      setDraftName(selected.name);
      setDraftDescription(selected.description);
      if (name && nameTaken(name, selected.id)) setToast(`A role named “${name}” already exists.`);
      return;
    }
    if (name === selected.name && draftDescription.trim() === selected.description) return;
    patchRole(selected.id, { name, description: draftDescription.trim() }, `Role “${name}” updated.`);
  };

  const assignedIds = state.employeeRoles[assignEmployeeId] ?? [];
  const toggleAssignment = (role: RoleDef) => {
    if (!canEdit) return;
    const has = assignedIds.includes(role.id);
    if (has && role.isSuperAdmin && (memberCount[role.id] ?? 0) <= 1) {
      setToast("Super Admin must stay assigned to at least one person.");
      return;
    }
    const next = has ? assignedIds.filter((id) => id !== role.id) : [...assignedIds, role.id];
    update({ employeeRoles: { ...state.employeeRoles, [assignEmployeeId]: next } });
    const emp = employees.find((e) => e.id === assignEmployeeId);
    setToast(`${role.name} ${has ? "removed from" : "assigned to"} ${emp?.name ?? assignEmployeeId}.`);
  };

  const indeterminate = (all: boolean, some: boolean) => (el: HTMLInputElement | null) => {
    if (el) el.indeterminate = some && !all;
  };

  return (
    <Shell>
      <PageHeader
        eyebrow="Master settings"
        title="Roles & permissions"
        text="Build roles page by page — view, create, edit, delete, approve and export. Changes save instantly and the View as preview shows exactly what each role can reach."
        action={<Link className="button secondary" href="/master"><Icon name="arrow-left" size={16} /> Master settings</Link>}
      />

      {!canEdit && (
        <div className="note-banner" data-testid="roles-readonly">
          <Icon name="shield" size={20} />
          <span><strong>Read-only:</strong> your current role can view roles but not change them (Master → edit permission required). You can still preview any role.</span>
        </div>
      )}

      <section className="role-grid" aria-label="Roles">
        {roles.map((role) => (
          <article key={role.id} data-testid={`role-card-${role.id}`}
            className={`card role-card ${selected?.id === role.id ? "selected" : ""}`}
            style={{ "--role-colour": role.colour } as React.CSSProperties}>
            <button type="button" className="role-card-head" data-testid={`role-select-${role.id}`}
              aria-pressed={selected?.id === role.id} onClick={() => setSelectedId(role.id)}>
              <span className="dot role-dot" style={{ background: role.colour }} />
              <span className="role-card-title">
                <strong>{role.name}</strong>
                <small>{memberCount[role.id] ?? 0} member{(memberCount[role.id] ?? 0) === 1 ? "" : "s"}</small>
              </span>
              <span className={`badge ${role.isPreset ? "violet" : "info"}`}>{role.isSuperAdmin ? "Locked" : role.isPreset ? "Preset" : "Custom"}</span>
            </button>
            <p className="muted role-card-desc">{role.description || "No description."}</p>
            <div className="role-card-actions">
              <button type="button" className="button secondary small" data-testid={`view-as-${role.id}`}
                onClick={() => setViewAs(role.isSuperAdmin ? null : role.id)}>
                <Icon name="eye" size={15} /> View as
              </button>
              {!role.isSuperAdmin && (
                <button type="button" className="button secondary small" data-testid={`clone-role-${role.id}`}
                  disabled={!canEdit} onClick={() => cloneRole(role)}>
                  <Icon name="copy" size={15} /> Clone
                </button>
              )}
              {!role.isPreset && confirmDeleteId !== role.id && (
                <button type="button" className="button secondary small danger" data-testid={`delete-role-${role.id}`}
                  disabled={!canEdit} onClick={() => setConfirmDeleteId(role.id)}>
                  <Icon name="trash" size={15} /> Delete
                </button>
              )}
              {!role.isPreset && confirmDeleteId === role.id && (
                <>
                  <button type="button" className="button small danger-solid" data-testid={`confirm-delete-role-${role.id}`}
                    onClick={() => deleteRole(role)}>Confirm delete</button>
                  <button type="button" className="button secondary small" data-testid={`cancel-delete-role-${role.id}`}
                    onClick={() => setConfirmDeleteId(null)}>Cancel</button>
                </>
              )}
            </div>
          </article>
        ))}
      </section>

      <div className="grid-2 roles-layout">
        <section className="card">
          <div className="section-title">
            <span className="stat-icon" style={{ background: "#7c3aed1f", color: "#7c3aed" }}><Icon name="plus" size={22} /></span>
            <h2 style={{ margin: 0 }}>Create role</h2>
          </div>
          <p className="muted">Start from an empty matrix, or clone a preset above and adjust it.</p>
          <div className="form-grid">
            <label className="field">Role name
              <input data-testid="role-name" value={newName} disabled={!canEdit}
                placeholder="e.g. Recruiter" onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") createRole(); }} />
            </label>
            <label className="field">Description
              <input data-testid="role-description" value={newDescription} disabled={!canEdit}
                placeholder="What is this role for?" onChange={(e) => setNewDescription(e.target.value)} />
            </label>
          </div>
          <p className="field-label">Colour</p>
          <div className="swatch-row" role="group" aria-label="Role colour">
            {ROLE_COLOURS.map((colour) => (
              <button key={colour} type="button" disabled={!canEdit}
                data-testid={`role-colour-${colour.replace("#", "")}`}
                aria-label={`Colour ${colour}`} aria-pressed={newColour === colour}
                className={`swatch ${newColour === colour ? "selected" : ""}`}
                style={{ background: colour }} onClick={() => setNewColour(colour)} />
            ))}
          </div>
          <button type="button" className="button" data-testid="role-create" disabled={!canEdit} onClick={createRole}>
            <Icon name="plus" size={17} /> Create role
          </button>
        </section>

        <section className="card">
          <div className="section-title">
            <span className="stat-icon" style={{ background: "#db27771f", color: "#db2777" }}><Icon name="users" size={22} /></span>
            <h2 style={{ margin: 0 }}>Assign roles to employees</h2>
          </div>
          <p className="muted">Pick an employee, then toggle their roles. Assignments save instantly.</p>
          <label className="field">Employee
            <Dropdown testId="assign-employee" ariaLabel="Employee" value={assignEmployeeId}
              placeholder="No employees yet" disabled={employees.length === 0}
              onChange={setAssignEmployeeId}
              options={employees.map((e) => ({ value: e.id, label: e.name, detail: `${dash(e.empCode)} · ${dash(e.department)}` }))} />
          </label>
          {employees.length === 0 && <EmptyState compact icon="users" title="No data yet — add employees first" text="Role assignments appear once people are in the directory." />}
          <div className="chip-toggle-row" role="group" aria-label="Roles for selected employee">
            {roles.map((role) => {
              const active = assignedIds.includes(role.id);
              return (
                <button key={role.id} type="button" disabled={!canEdit}
                  data-testid={`assign-role-${role.id}`} aria-pressed={active}
                  className={`chip-toggle ${active ? "active" : ""}`}
                  style={active ? { background: role.colour, borderColor: role.colour } : undefined}
                  onClick={() => toggleAssignment(role)}>
                  <span className="dot" style={{ background: active ? "#fff" : role.colour }} />
                  {role.name}
                  {active && <Icon name="check" size={14} />}
                </button>
              );
            })}
          </div>
          <div className="assign-list">
            {employees.map((e) => {
              const empRoles = (state.employeeRoles[e.id] ?? [])
                .map((id) => roles.find((r) => r.id === id)).filter(Boolean) as RoleDef[];
              return (
                <div className="assign-row" key={e.id}>
                  <Avatar initials={e.initials} color={e.color} src={e.avatarUrl} name={e.name} />
                  <span className="assign-name"><strong>{e.name}</strong><small className="muted">{dash(e.designation)}</small></span>
                  <span className="role-chip-row">
                    {empRoles.length ? empRoles.map((r) => (
                      <span key={r.id} className="role-chip" style={{ background: `${r.colour}1f`, color: r.colour }}>
                        <span className="dot" style={{ background: r.colour }} />{r.name}
                      </span>
                    )) : <small className="muted">No roles</small>}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {selected && (
        <section className="card" style={{ marginTop: 20 }}>
          <div className="section-title">
            <span className="stat-icon" style={{ background: `${selected.colour}1f`, color: selected.colour }}><Icon name="shield" size={22} /></span>
            <h2 style={{ margin: 0 }}>{selected.name} permissions</h2>
            <span className={`badge ${selected.isPreset ? "violet" : "info"}`}>{selected.isSuperAdmin ? "Locked" : selected.isPreset ? "Preset" : "Custom"}</span>
          </div>

          {selected.isSuperAdmin && (
            <p className="muted" data-testid="role-locked-note">
              <Icon name="lock" size={15} /> Super Admin always has full access and cannot be edited, cloned or deleted.
            </p>
          )}
          {selected.isPreset && !selected.isSuperAdmin && (
            <p className="muted" data-testid="role-preset-note">
              Preset roles are view/clone only — clone “{selected.name}” to make an editable copy.
            </p>
          )}

          <div className="form-grid" style={{ marginTop: 12 }}>
            <label className="field">Role name
              <input data-testid="edit-role-name" value={draftName} disabled={!editable}
                onChange={(e) => setDraftName(e.target.value)} onBlur={commitDetails}
                onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
            </label>
            <label className="field">Description
              <input data-testid="edit-role-description" value={draftDescription} disabled={!editable}
                onChange={(e) => setDraftDescription(e.target.value)} onBlur={commitDetails}
                onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
            </label>
          </div>
          <p className="field-label">Colour</p>
          <div className="swatch-row" role="group" aria-label="Selected role colour">
            {ROLE_COLOURS.map((colour) => (
              <button key={colour} type="button" disabled={!editable}
                data-testid={`edit-role-colour-${colour.replace("#", "")}`}
                aria-label={`Colour ${colour}`} aria-pressed={selected.colour === colour}
                className={`swatch ${selected.colour === colour ? "selected" : ""}`}
                style={{ background: colour }}
                onClick={() => patchRole(selected.id, { colour }, `${selected.name} colour updated.`)} />
            ))}
          </div>

          <div className="perm-col-tools">
            <span className="muted">All pages:</span>
            {ACTIONS.map((action) => {
              const all = PAGES.every((p) => selected.permissions[p.id][action.id]);
              const some = PAGES.some((p) => selected.permissions[p.id][action.id]);
              return (
                <label key={action.id} className="perm-col-toggle">
                  <input type="checkbox" data-testid={`perm-all-action-${action.id}`}
                    checked={all} disabled={!editable} ref={indeterminate(all, some)}
                    aria-label={`${action.label} on all pages`}
                    onChange={(e) => toggleActionAll(action.id, e.target.checked)} />
                  {action.label}
                </label>
              );
            })}
          </div>

          <div className="perm-matrix" data-testid="permission-matrix">
            <div className="perm-row perm-head" aria-hidden>
              <span>Page</span>
              {ACTIONS.map((a) => <span key={a.id}>{a.label}</span>)}
              <span>All</span>
            </div>
            {PAGES.map((page) => {
              const row = selected.permissions[page.id];
              const all = ACTIONS.every((a) => row[a.id]);
              const some = ACTIONS.some((a) => row[a.id]);
              return (
                <div className="perm-row" key={page.id}>
                  <span className="perm-page">
                    <span className="nav-icon" style={{ background: `${page.color}1f`, color: page.color }}>
                      <Icon name={page.icon} size={17} />
                    </span>
                    <strong>{page.label}</strong>
                  </span>
                  {ACTIONS.map((action) => (
                    <label key={action.id} className="perm-toggle">
                      <input type="checkbox" data-testid={`perm-${page.id}-${action.id}`}
                        checked={row[action.id]} disabled={!editable}
                        aria-label={`${selected.name}: ${action.label} ${page.label}`}
                        onChange={(e) => togglePerm(page.id, action.id, e.target.checked)} />
                      <span className="perm-action-label">{action.label}</span>
                    </label>
                  ))}
                  <label className="perm-toggle perm-all">
                    <input type="checkbox" data-testid={`perm-all-${page.id}`}
                      checked={all} disabled={!editable} ref={indeterminate(all, some)}
                      aria-label={`${selected.name}: all actions on ${page.label}`}
                      onChange={(e) => togglePageAll(page.id, e.target.checked)} />
                    <span className="perm-action-label">All</span>
                  </label>
                </div>
              );
            })}
          </div>
          <p className="muted">
            Granting create, edit, delete, approve or export automatically grants view.
            Turning view off removes every action on that page.
          </p>
          <div className="form-actions">
            <span className="muted">Previewing a role without Master access will show the access-denied page — exit from the banner at the top.</span>
            <button type="button" className="button" data-testid={`view-as-selected`}
              onClick={() => setViewAs(selected.isSuperAdmin ? null : selected.id)}>
              <Icon name="eye" size={17} /> View as {selected.name}
            </button>
          </div>
        </section>
      )}

      {toast && <div className="toast" data-testid="roles-toast" role="status"><Icon name="check-circle" size={19} /> {toast}</div>}
    </Shell>
  );
}
