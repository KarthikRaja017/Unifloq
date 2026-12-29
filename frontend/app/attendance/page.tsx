"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAccess } from "@/components/access";
import { Icon } from "@/components/icons";
import { Illustration } from "@/components/illustrations";
import { Avatar, PageHeader, Shell, StatCard } from "@/components/shell";
import { Dropdown, EmptyState, dash } from "@/components/ui";
import {
  DEMO_PIN,
  allEmployees,
  hashPinDemo,
  useMaster,
  type AttendanceRecord,
} from "@/lib/master-store";
import { haversineMeters } from "@/lib/payroll";
import { notifyLocal } from "@/lib/notify";

interface Coords { lat: number; lng: number; accuracy: number | null }

const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const timeLabel = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });

function captureLocation(timeoutMs = 6000): Promise<Coords> {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) return reject(new Error("Geolocation is not supported on this device/browser."));
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy ?? null }),
      (err) => reject(new Error(
        err.code === err.PERMISSION_DENIED
          ? "Location permission denied - allow location access in the browser to verify the geofence."
          : "Could not capture location. Check GPS/browser settings and try again.",
      )),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 60000 },
    );
  });
}

export default function AttendancePage() {
  const { state, addAttendance, patchAttendance } = useMaster();
  const { can, ready } = useAccess();
  const canAdmin = !ready || can("attendance", "edit");
  const cfg = state.attendance;
  const employees = allEmployees(state);
  const [employeeId, setEmployeeId] = useState("emp-001");
  const [pin, setPin] = useState("");
  const [biometricVerified, setBiometricVerified] = useState(false);
  const [coords, setCoords] = useState<Coords | null>(null);
  const [locationMsg, setLocationMsg] = useState("Location not captured yet.");
  const [busy, setBusy] = useState(false);
  const [workMode, setWorkMode] = useState<"Office" | "WFH">("Office");
  const [toast, setToast] = useState<{ text: string; error?: boolean } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = (text: string, error = false) => {
    setToast({ text, error });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 5200);
  };
  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  const emp = employees.find((e) => e.id === employeeId) ?? employees[0];
  const today = todayKey();
  const todaysRecords = state.attendanceRecords.filter((r) => r.date === today);
  const openRecord = state.attendanceRecords.find(
    (r) => r.employeeId === employeeId && r.date === today && !r.clockOut,
  );
  const presentIds = new Set(todaysRecords.map((r) => r.employeeId));

  // Office lat/lng 0,0 = not configured in Master yet: no geofence check
  // applies (never measure distance to 0,0 and flag people outside).
  const officeConfigured = !(cfg.lat === 0 && cfg.lng === 0);
  const distance = coords && officeConfigured ? haversineMeters(coords.lat, coords.lng, cfg.lat, cfg.lng) : null;
  const within = distance !== null ? distance <= cfg.radiusM : null;
  const locationStatus = !officeConfigured
    ? "Office location not configured in Master - no geofence check"
    : !coords
      ? "Location not captured"
      : within
        ? `Inside geofence · ${distance} m from office`
        : `Outside geofence · ${distance} m from office (radius ${cfg.radiusM} m)`;
  const attendanceStatus = openRecord
    ? `Present · clocked in ${timeLabel(openRecord.clockIn)}`
    : todaysRecords.some((r) => r.employeeId === employeeId)
      ? "Clocked out for today"
      : "Not clocked in";

  const getLocation = async (silent = false): Promise<Coords | null> => {
    try {
      const c = await captureLocation();
      setCoords(c);
      if (!officeConfigured) {
        setLocationMsg("Location captured. Office location isn't configured in Master yet, so no geofence check applies.");
        return c;
      }
      const d = haversineMeters(c.lat, c.lng, cfg.lat, cfg.lng);
      setLocationMsg(
        d <= cfg.radiusM
          ? `Inside the ${cfg.radiusM} m geofence around ${cfg.officeName} (${d} m away).`
          : `Outside the geofence - ${d} m from ${cfg.officeName} (allowed radius ${cfg.radiusM} m). Clock-in will be flagged for admin review.`,
      );
      return c;
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Location capture failed.";
      setLocationMsg(msg);
      if (!silent) showToast(msg, true);
      return null;
    }
  };

  const verifyBiometric = async () => {
    if (!cfg.allowBiometric) return showToast("Biometric clock-in is disabled in Master settings.", true);
    if (!window.PublicKeyCredential || !navigator.credentials?.create) {
      return showToast("Biometric (passkey) is not available in this browser. Use your PIN instead - fingerprint via phone passkey needs HTTPS and a supported device.", true);
    }
    try {
      const available = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
      if (!available) {
        return showToast("No platform authenticator (fingerprint/face) found on this device. Use your PIN instead.", true);
      }
      setBusy(true);
      const challenge = new Uint8Array(32);
      crypto.getRandomValues(challenge);
      const credential = await navigator.credentials.create({
        publicKey: {
          challenge,
          rp: { name: "Unifloq", id: window.location.hostname },
          user: {
            id: new TextEncoder().encode(emp!.id),
            name: emp!.email,
            displayName: emp!.name,
          },
          pubKeyCredParams: [
            { type: "public-key", alg: -7 },
            { type: "public-key", alg: -257 },
          ],
          authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required" },
          timeout: 60000,
        },
      });
      if (credential) {
        setBiometricVerified(true);
        showToast(`Biometric verified for ${emp!.name} via device passkey. Now clock in.`);
      }
    } catch {
      showToast("Biometric verification was cancelled or failed. Use your PIN instead - passkeys need HTTPS and a supported device.", true);
    } finally {
      setBusy(false);
    }
  };

  const clockIn = async () => {
    if (openRecord) return showToast(`${emp!.name} is already clocked in today.`, true);
    const method: AttendanceRecord["method"] = biometricVerified ? "Biometric" : cfg.requirePin ? "PIN" : "Manual";
    if (cfg.requirePin && !biometricVerified && pin !== DEMO_PIN) {
      return showToast(`Incorrect PIN. Your attendance PIN is ${DEMO_PIN}.`, true);
    }
    setBusy(true);
    let used = coords;
    if (!used) used = await getLocation(true); // auto-capture on clock-in
    setBusy(false);
    if (!used) {
      return showToast("Location is required. Allow location permission and clock in again. WFH is allowed, but geo capture is mandatory.", true);
    }
    const dist = used && officeConfigured ? haversineMeters(used.lat, used.lng, cfg.lat, cfg.lng) : null;
    const inside = dist !== null ? dist <= cfg.radiusM : null;
    const now = new Date();
    const [sh, sm] = cfg.shiftStart.split(":").map(Number);
    const lateAfter = new Date(now);
    lateAfter.setHours(sh || 9, (sm || 0) + cfg.graceMins, 0, 0);
    const status: AttendanceRecord["status"] =
      workMode === "WFH" ? "Present" : inside === false ? "Outside geofence" : now > lateAfter ? "Late" : "Present";
    addAttendance({
      id: `att-${Date.now()}`,
      employeeId,
      date: today,
      clockIn: now.toISOString(),
      clockOut: null,
      lat: used?.lat ?? null,
      lng: used?.lng ?? null,
      distanceM: dist,
      withinGeofence: inside,
      method,
      status,
      pinHash: method === "PIN" ? hashPinDemo(pin, employeeId) : undefined,
    });
    setPin("");
    setBiometricVerified(false);
    showToast(`${emp!.name} clocked in (${method}, ${workMode}) - status: ${status}.`);
    void notifyLocal("Attendance", `${emp!.name} clocked in (${workMode})`, "/attendance/");
  };

  const clockOut = () => {
    if (!openRecord) return showToast(`${emp!.name} has no open clock-in today.`, true);
    patchAttendance(openRecord.id, { clockOut: new Date().toISOString() });
    showToast(`${emp!.name} clocked out at ${timeLabel(new Date().toISOString())}.`);
  };

  // Admin same-location verification: group today's records by rounded coords.
  const locationGroups = useMemo(() => {
    const groups = new Map<string, AttendanceRecord[]>();
    for (const r of todaysRecords) {
      if (r.lat === null || r.lng === null) continue;
      const key = `${r.lat.toFixed(4)}, ${r.lng.toFixed(4)}`;
      groups.set(key, [...(groups.get(key) ?? []), r]);
    }
    return [...groups.entries()].sort((a, b) => b[1].length - a[1].length);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.attendanceRecords, today]);

  // Map-like SVG: office at centre, geofence radius, employee pin by bearing.
  const pinPos = (() => {
    if (!coords || distance === null) return null;
    const scale = 78 / Math.max(cfg.radiusM, 1); // geofence circle r=78 in a 220 box
    const dx = (coords.lng - cfg.lng) * 111320 * Math.cos((cfg.lat * Math.PI) / 180);
    const dy = (coords.lat - cfg.lat) * 110540;
    const clamp = (v: number) => Math.max(12, Math.min(208, v));
    return { x: clamp(110 + dx * scale), y: clamp(110 - dy * scale) };
  })();

  if (!emp) {
    return (
      <Shell>
        <PageHeader eyebrow="Employee management" title="Attendance" text="Clock in with PIN or phone biometric, verified against the office geofence." />
        <section className="card">
          <EmptyState title="No data yet - add employees first"
            text="Attendance needs people in the directory before anyone can clock in."
            action={<Link className="button" href="/employees/new"><Icon name="plus" size={16} /> Add employee</Link>} />
        </section>
      </Shell>
    );
  }

  return (
    <Shell>
      <PageHeader
        eyebrow="Employee management" title="Attendance"
        text={officeConfigured
          ? `Clock in with PIN or phone biometric, verified against the ${cfg.officeName.replace(/\s*\(demo\)/i, "")} geofence (${cfg.radiusM} m). Records feed present status across Unifloq.`
          : "Clock in with PIN or phone biometric. Office location isn't configured in Master yet, so no geofence check applies. Records feed present status across Unifloq."}
        action={!ready || can("master", "view") ? <Link className="button secondary" href="/master"><Icon name="settings" size={17} /> Geofence settings</Link> : undefined}
      />

      <section className="stats-grid" aria-label="Attendance summary">
        <StatCard label="Present today" value={String(presentIds.size)} note="From clock-ins below" color="#0d9488" icon="user-check" />
        <StatCard label="Clocked in now" value={String(todaysRecords.filter((r) => !r.clockOut).length)} note="Open records" color="#2563eb" icon="clock" />
        <StatCard label="Outside geofence" value={String(todaysRecords.filter((r) => r.withinGeofence === false).length)} note="Flagged for admin" color="#db2777" icon="map-pin" />
        <StatCard label="Shift" value={`${cfg.shiftStart}–${cfg.shiftEnd}`} note={`${cfg.graceMins} min grace`} color="#d97706" icon="calendar" />
      </section>

      <div className="grid-2">
        <section className="card">
          <div className="section-title">
            <span className="stat-icon" style={{ background: "#0d94881f", color: "#0d9488" }}><Icon name="fingerprint" size={22} /></span>
            <h2 style={{ margin: 0 }}>Clock in / out</h2>
          </div>
          <label className="field">Employee
            <Dropdown testId="attendance-employee" ariaLabel="Employee" value={emp?.id ?? ""}
              placeholder="No employees yet"
              onChange={(v) => { setEmployeeId(v); setPin(""); setBiometricVerified(false); }}
              options={employees.map((e) => ({ value: e.id, label: e.name, detail: `${dash(e.empCode)} · ${dash(e.department)}` }))} />
          </label>
          <div className="person-row" style={{ marginTop: 8 }}>
            <Avatar initials={emp.initials} color={emp.color} src={emp.avatarUrl} name={emp.name} />
            <span><strong>{emp.name}</strong><br /><small className="muted">{emp.designation}</small></span>
            <span className="badge info" style={{ marginLeft: "auto" }} data-testid="attendance-status">{attendanceStatus}</span>
          </div>

          <h3 style={{ textAlign: "center", margin: "20px 0 4px" }}><Icon name="lock" size={17} /> Enter PIN</h3>
          <p className="muted" style={{ textAlign: "center", margin: 0 }}>
            Your attendance PIN is <strong data-testid="demo-pin">{DEMO_PIN}</strong>.
            Only a hashed value is stored with the record, never the raw PIN.
          </p>
          <div className="pin-display" data-testid="attendance-pin" aria-label={`PIN entered: ${pin.length} digits`} style={{ marginTop: 14 }}>
            {[0, 1, 2, 3].map((i) => <i key={i} className={pin.length > i ? "filled" : ""} />)}
          </div>
          <div className="pin-pad" role="group" aria-label="PIN pad">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((k) => (
              <button key={k} className="pin-key" data-testid={`pin-key-${k}`} onClick={() => setPin((p) => (p + k).slice(0, 4))}>{k}</button>
            ))}
            <button className="pin-key" data-testid="pin-key-clear" aria-label="Clear PIN" onClick={() => setPin("")} style={{ fontSize: 15 }}>Clear</button>
            <button className="pin-key" data-testid="pin-key-0" onClick={() => setPin((p) => (p + "0").slice(0, 4))}>0</button>
            <button className="pin-key" data-testid="pin-key-back" aria-label="Delete last PIN digit" onClick={() => setPin((p) => p.slice(0, -1))} style={{ fontSize: 15 }}>⌫</button>
          </div>

          <button className="button secondary" data-testid="biometric-button" onClick={verifyBiometric} disabled={busy} style={{ width: "100%" }}>
            <Icon name="fingerprint" size={18} /> {biometricVerified ? "Biometric verified ✓" : "Verify with fingerprint / face (passkey)"}
          </button>
          <p className="muted" style={{ fontSize: 13 }}>
            Fingerprint works via your phone&apos;s passkey (WebAuthn platform authenticator).
            It needs HTTPS and a supported device/browser; otherwise use the PIN.
          </p>

          <div className="clock-actions" role="group" aria-label="Work mode">
              <button className={workMode === "Office" ? "button teal" : "button secondary"} onClick={() => setWorkMode("Office")}>Office</button>
              <button className={workMode === "WFH" ? "button teal" : "button secondary"} onClick={() => setWorkMode("WFH")}>WFH</button>
            </div>
            <div className="clock-actions">
            <button className="button teal" data-testid="clock-in" onClick={clockIn} disabled={busy}>
              <Icon name="clock" size={18} /> Clock in
            </button>
            <button className="button secondary" data-testid="clock-out" onClick={clockOut} disabled={busy}>
              <Icon name="log-out" size={18} /> Clock out
            </button>
          </div>
        </section>

        <aside className="card">
          <div className="section-title">
            <span className="stat-icon" style={{ background: "#2563eb1f", color: "#2563eb" }}><Icon name="map-pin" size={22} /></span>
            <h2 style={{ margin: 0 }}>Location &amp; geofence</h2>
          </div>
          <p className="muted" style={{ marginTop: 0 }}>
            {officeConfigured
              ? `${cfg.officeName.replace(/\s*\(demo\)/i, "")} · ${cfg.lat.toFixed(4)}, ${cfg.lng.toFixed(4)} · radius ${cfg.radiusM} m.`
              : "Office location not configured yet - set latitude/longitude in Master to enable the geofence."}
            Location needs browser permission; it is captured on demand and automatically on clock-in.
          </p>
          <svg className="geofence-svg" viewBox="0 0 220 220" role="img" aria-label="Geofence map">
            <defs>
              <linearGradient id="geo-bg" x1="0" x2="1"><stop offset="0" stopColor="#eff6ff" /><stop offset="1" stopColor="#fdf2f8" /></linearGradient>
            </defs>
            <rect x="2" y="2" width="216" height="216" rx="24" fill="url(#geo-bg)" stroke="#dbeafe" />
            {[44, 88, 132, 176].map((v) => (
              <g key={v} stroke="#dbeafe"><path d={`M${v} 8v204`} /><path d={`M8 ${v}h204`} /></g>
            ))}
            <circle cx="110" cy="110" r="78" fill="#0d9488" opacity="0.12" />
            <circle cx="110" cy="110" r="78" fill="none" stroke="#0d9488" strokeWidth="2.5" strokeDasharray="7 6" />
            <circle cx="110" cy="110" r="9" fill="#2563eb" stroke="white" strokeWidth="3" />
            <text x="110" y="86" textAnchor="middle" fontSize="11" fontWeight="700" fill="#1e40af">Office</text>
            <text x="110" y="202" textAnchor="middle" fontSize="11" fill="#0f766e">Geofence {cfg.radiusM} m</text>
            {pinPos && (
              <g>
                <path d={`M110 110 L${pinPos.x} ${pinPos.y}`} stroke="#db2777" strokeWidth="2" strokeDasharray="4 4" />
                <circle cx={pinPos.x} cy={pinPos.y} r="9" fill={within ? "#0d9488" : "#e11d48"} stroke="white" strokeWidth="3" />
                <text x={pinPos.x} y={Math.min(205, pinPos.y + 26)} textAnchor="middle" fontSize="11" fontWeight="700" fill="#9d174d">You</text>
              </g>
            )}
          </svg>
          <p className="status-line" data-testid="location-status">
            <span className={`badge ${within === null ? "info" : within ? "" : "outside"}`}>{locationStatus}</span>
          </p>
          <p className="muted" data-testid="location-message">{locationMsg}</p>
          {coords && (
            <p className="muted">Your coordinates: {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)}
              {coords.accuracy ? ` · accuracy ±${Math.round(coords.accuracy)} m` : ""}</p>
          )}
          <button className="button" data-testid="location-button" onClick={() => getLocation()} disabled={busy} style={{ width: "100%" }}>
            <Icon name="map-pin" size={17} /> Capture my location
          </button>
          <Illustration variant="calendar" />
        </aside>
      </div>

      <section className="card" style={{ marginTop: 22 }}>
        <h2>Attendance history</h2>
        {state.attendanceRecords.length === 0 ? (
          <p className="muted" data-testid="attendance-empty">No data yet - no clock-ins recorded. Select an employee, enter the PIN and clock in; the record will appear here.</p>
        ) : (
          <div className="data-table-wrap"><table className="data-table">
            <thead><tr>
              <th>Employee</th><th className="col-hide">Date</th><th>Clock in</th><th className="col-hide">Clock out</th>
              <th className="col-hide">Location</th><th className="num col-hide">Distance</th><th className="col-hide">Method</th><th>Status</th>
            </tr></thead>
            <tbody>
              {state.attendanceRecords.slice(0, 30).map((r) => {
                const e = employees.find((x) => x.id === r.employeeId);
                return (
                  <tr key={r.id} data-testid={`attendance-record-${r.id}`}>
                    <td><strong>{e?.name ?? r.employeeId}</strong><br /><small className="muted">{e?.empCode}</small></td>
                    <td className="col-hide">{r.date}</td>
                    <td>{timeLabel(r.clockIn)}</td>
                    <td className="col-hide">{r.clockOut ? timeLabel(r.clockOut) : "-"}</td>
                    <td className="col-hide">{r.lat !== null && r.lng !== null ? `${r.lat.toFixed(4)}, ${r.lng.toFixed(4)}` : "Not captured"}</td>
                    <td className="num col-hide">{r.distanceM !== null ? `${r.distanceM} m` : "-"}</td>
                    <td className="col-hide"><span className="badge violet">{r.method}</span></td>
                    <td><span className={`badge ${r.status === "Present" ? "" : r.status === "Late" ? "late" : "outside"}`}>{r.status}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table></div>
        )}
      </section>

      {canAdmin && (
      <section className="card" style={{ marginTop: 22 }}>
        <div className="section-title">
          <span className="stat-icon" style={{ background: "#7c3aed1f", color: "#7c3aed" }}><Icon name="shield" size={22} /></span>
          <h2 style={{ margin: 0 }}>Admin same-location verification</h2>
        </div>
        <p className="muted">Today&apos;s clock-ins grouped by location (rounded to ~11 m). Groups with multiple employees from the identical spot, and any outside-geofence record, should be reviewed by admin.</p>
        <div data-testid="admin-verification">
          {locationGroups.length === 0 && todaysRecords.every((r) => r.withinGeofence !== false) ? (
            <p className="muted">Nothing to verify yet - no located clock-ins today.</p>
          ) : (
            <>
              {locationGroups.map(([key, records]) => (
                <div className="activity-row" key={key}>
                  <span className="dot" style={{ background: records.length > 1 ? "#d97706" : "#0d9488" }} />
                  <div>
                    <strong>{key}</strong>
                    <div className="muted">
                      {records.map((r) => employees.find((e) => e.id === r.employeeId)?.name ?? r.employeeId).join(", ")}
                      {records.length > 1 ? " - same location, verify" : " - single clock-in"}
                    </div>
                  </div>
                  <span className={`badge ${records.length > 1 ? "late" : ""}`}>{records.length} record{records.length === 1 ? "" : "s"}</span>
                </div>
              ))}
              {todaysRecords.filter((r) => r.withinGeofence === false).map((r) => (
                <div className="activity-row" key={`out-${r.id}`}>
                  <span className="dot" style={{ background: "#e11d48" }} />
                  <div>
                    <strong>{employees.find((e) => e.id === r.employeeId)?.name ?? r.employeeId}</strong>
                    <div className="muted">Outside geofence · {r.distanceM} m from office · {timeLabel(r.clockIn)}</div>
                  </div>
                  <span className="badge outside">Review</span>
                </div>
              ))}
            </>
          )}
        </div>
      </section>

      )}

      {toast && (
        <div className={`toast ${toast.error ? "error" : ""}`} data-testid="attendance-toast" role="status">
          <Icon name={toast.error ? "shield" : "check-circle"} size={19} /> {toast.text}
        </div>
      )}
    </Shell>
  );
}
