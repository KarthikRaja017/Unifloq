"use client";
/**
 * Profile image editor — add / change / remove a member's photo.
 *
 * Flow: pick file → validate (PNG/JPEG/WebP, ≤5 MB, ≥128×128) →
 * crop preview (drag to reposition, zoom slider) → save a 512×512
 * JPEG data URL into the master store (`profileImages`), which every
 * Avatar in the app reads. No image = coloured initials fallback.
 *
 * PRODUCTION: upload the cropped blob to the private Supabase Storage
 * `avatars` bucket instead and store the object path on the employee
 * row; serve via signed URL. See supabase/RUN-FIRST.md.
 */
import { useEffect, useRef, useState } from "react";
import { Icon } from "./icons";
import { Avatar } from "./shell";
import { useMaster, type Employee } from "@/lib/master-store";

const MAX_SOURCE_BYTES = 5 * 1024 * 1024;
const MIN_DIMENSION = 128;
const OUTPUT_SIZE = 512;
const ACCEPTED = ["image/png", "image/jpeg", "image/webp"];

interface CropSource {
  url: string;
  width: number;
  height: number;
}

export function ProfileImageEditor({
  employee,
  canEdit,
  onToast,
}: {
  employee: Employee;
  canEdit: boolean;
  onToast?: (message: string) => void;
}) {
  const { setProfileImage } = useMaster();
  const fileRef = useRef<HTMLInputElement>(null);
  const [source, setSource] = useState<CropSource | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 }); // -1..1 of slack
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const dragRef = useRef<{ startX: number; startY: number; ox: number; oy: number } | null>(null);

  useEffect(() => () => {
    if (source) URL.revokeObjectURL(source.url);
  }, [source]);

  const closeCrop = () => {
    setSource(null);
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    if (fileRef.current) fileRef.current.value = "";
  };

  const pickFile = (file: File | undefined) => {
    setError("");
    if (!file) return;
    if (!ACCEPTED.includes(file.type)) {
      setError("Use a PNG, JPG or WebP image.");
      return;
    }
    if (file.size > MAX_SOURCE_BYTES) {
      setError(`Image is ${(file.size / 1024 / 1024).toFixed(1)} MB — maximum is 5 MB.`);
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      if (img.naturalWidth < MIN_DIMENSION || img.naturalHeight < MIN_DIMENSION) {
        URL.revokeObjectURL(url);
        setError(`Image is ${img.naturalWidth}×${img.naturalHeight} — minimum is ${MIN_DIMENSION}×${MIN_DIMENSION}.`);
        return;
      }
      setZoom(1);
      setOffset({ x: 0, y: 0 });
      setSource({ url, width: img.naturalWidth, height: img.naturalHeight });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setError("That file could not be read as an image.");
    };
    img.src = url;
  };

  /** Source rect (square) implied by zoom + offset, shared by preview + save. */
  const cropRect = () => {
    if (!source) return { sx: 0, sy: 0, side: 0 };
    const side = Math.min(source.width, source.height) / zoom;
    const slackX = source.width - side;
    const slackY = source.height - side;
    return {
      sx: slackX / 2 + (offset.x * slackX) / 2,
      sy: slackY / 2 + (offset.y * slackY) / 2,
      side,
    };
  };

  const save = async () => {
    if (!source || saving) return;
    setSaving(true);
    try {
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("load"));
        img.src = source.url;
      });
      const { sx, sy, side } = cropRect();
      const canvas = document.createElement("canvas");
      canvas.width = OUTPUT_SIZE;
      canvas.height = OUTPUT_SIZE;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("canvas");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
      ctx.drawImage(img, sx, sy, side, side, 0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
      setProfileImage(employee.id, canvas.toDataURL("image/jpeg", 0.85));
      closeCrop();
      onToast?.(`Profile photo updated for ${employee.name}.`);
    } catch {
      setError("Could not process that image — try another file.");
    } finally {
      setSaving(false);
    }
  };

  const remove = () => {
    setProfileImage(employee.id, null);
    setError("");
    onToast?.(`Profile photo removed for ${employee.name}.`);
  };

  const rect = cropRect();
  const previewStyle = source
    ? {
        width: `${(source.width / rect.side) * 100}%`,
        height: `${(source.height / rect.side) * 100}%`,
        left: `${(-rect.sx / rect.side) * 100}%`,
        top: `${(-rect.sy / rect.side) * 100}%`,
      }
    : undefined;

  return (
    <div className="profile-photo">
      <div className="profile-photo-avatar">
        <Avatar initials={employee.initials} color={employee.color} size="large"
          src={employee.avatarUrl} name={employee.name} />
        {canEdit && (
          <button type="button" className="profile-photo-camera" data-testid="profile-photo-open"
            aria-label={employee.avatarUrl ? `Change profile photo for ${employee.name}` : `Add profile photo for ${employee.name}`}
            title={employee.avatarUrl ? "Change photo" : "Add photo"}
            onClick={() => fileRef.current?.click()}>
            <Icon name="camera" size={15} />
          </button>
        )}
      </div>
      {canEdit && (
        <div className="profile-photo-actions">
          <button type="button" className="button secondary small" data-testid="profile-photo-add"
            onClick={() => fileRef.current?.click()}>
            <Icon name="upload" size={14} /> {employee.avatarUrl ? "Change photo" : "Add photo"}
          </button>
          {employee.avatarUrl && (
            <button type="button" className="button secondary small profile-photo-remove"
              data-testid="profile-photo-remove" onClick={remove}>
              <Icon name="trash" size={14} /> Remove
            </button>
          )}
          <small>PNG, JPG or WebP, up to 5 MB. Saved in this browser for now.</small>
        </div>
      )}
      <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden
        data-testid="profile-photo-input" aria-label="Upload profile photo"
        onChange={(e) => pickFile(e.target.files?.[0])} />
      {error && <p className="profile-photo-error" role="alert" data-testid="profile-photo-error">{error}</p>}

      {source && (
        <div className="modal-backdrop" role="presentation" onClick={closeCrop}>
          <div className="modal-card profile-crop" role="dialog" aria-modal="true"
            aria-label={`Crop profile photo for ${employee.name}`} data-testid="profile-photo-crop"
            onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h2>Crop profile photo</h2>
              <button type="button" className="icon-button" aria-label="Cancel crop" onClick={closeCrop}>
                <Icon name="x" size={17} />
              </button>
            </div>
            <p className="muted">Drag the image to reposition, use zoom to frame {employee.name}&apos;s photo.</p>
            <div
              className="profile-crop-frame"
              data-testid="profile-photo-frame"
              onPointerDown={(e) => {
                dragRef.current = { startX: e.clientX, startY: e.clientY, ox: offset.x, oy: offset.y };
                (e.target as HTMLElement).setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                const d = dragRef.current;
                if (!d) return;
                const frame = (e.currentTarget as HTMLElement).getBoundingClientRect().width || 1;
                const clamp = (v: number) => Math.max(-1, Math.min(1, v));
                setOffset({
                  x: clamp(d.ox - ((e.clientX - d.startX) / frame) * 2),
                  y: clamp(d.oy - ((e.clientY - d.startY) / frame) * 2),
                });
              }}
              onPointerUp={() => { dragRef.current = null; }}
              onPointerCancel={() => { dragRef.current = null; }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- local crop preview */}
              <img src={source.url} alt="" draggable={false} style={previewStyle} />
              <span className="profile-crop-ring" aria-hidden />
            </div>
            <label className="field profile-crop-zoom">Zoom
              <input type="range" min={1} max={3} step={0.01} value={zoom}
                data-testid="profile-photo-zoom" aria-label="Zoom"
                onChange={(e) => setZoom(Number(e.target.value))} />
            </label>
            <div className="profile-form-actions">
              <button type="button" className="button secondary" onClick={closeCrop}>Cancel</button>
              <button type="button" className="button" data-testid="profile-photo-save"
                disabled={saving} onClick={save}>
                <Icon name="check" size={15} /> {saving ? "Saving…" : "Save photo"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
