import { useEffect, useRef, useState } from "react";
import { api, mediaUrl } from "../../api";

// Pick an uploaded file or upload a new one. Stores the media key.
export default function MediaField({ label, value, onChange, accept = "image/*" }: {
  label: string;
  value: string | null;
  onChange: (key: string | null) => void;
  accept?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [lib, setLib] = useState<any[] | null>(null);
  const isAudio = accept.startsWith("audio");

  useEffect(() => { setError(""); }, [value]);

  const upload = async (f: File) => {
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      form.append("file", f);
      const r = await api<{ key: string }>("/api/admin/media", { form });
      onChange(r.key);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="media-field">
      <div className="media-label">{label}</div>
      <div className="media-row">
        {value && !isAudio && <img src={mediaUrl(value)} alt="" className="media-thumb" />}
        {value && isAudio && <audio src={mediaUrl(value)} controls preload="none" />}
        {!value && <div className="media-thumb empty">None</div>}
        <div className="media-actions">
          <button type="button" className="btn btn-sm" onClick={() => input.current?.click()} disabled={busy}>{busy ? "Uploading…" : "Upload"}</button>
          <button type="button" className="btn btn-sm btn-ghost" onClick={async () => setLib(lib ? null : (await api("/api/admin/media")).media)}>Library</button>
          {value && <button type="button" className="btn btn-sm btn-ghost" onClick={() => onChange(null)}>Remove</button>}
        </div>
        <input ref={input} type="file" accept={accept} hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
      </div>
      {error && <div className="error">{error}</div>}
      {lib && (
        <div className="media-lib">
          {lib.filter((m) => m.content_type.startsWith(isAudio ? "audio" : "image")).map((m) => (
            <button type="button" key={m.key} onClick={() => { onChange(m.key); setLib(null); }} title={m.filename}>
              {isAudio ? <span>🎵 {m.filename}</span> : <img src={mediaUrl(m.key)} alt={m.filename} loading="lazy" />}
            </button>
          ))}
          {!lib.length && <span className="muted small">No files uploaded yet.</span>}
        </div>
      )}
    </div>
  );
}
