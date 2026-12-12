import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { api, mediaUrl } from "../../api";
import ImageViewer, { type Point } from "../../components/ImageViewer";
import MediaField from "./MediaField";
import { useEditBase } from "./base";
import { gradeHotspot, requiredHits, maxClicks, type HotspotData, type HotspotTarget } from "../../../shared/grading";

const rid = () => Math.random().toString(36).slice(2, 8);

const DEFAULTS: Record<string, any> = {
  mcq: { options: [{ id: rid(), text: "" }, { id: rid(), text: "" }, { id: rid(), text: "" }, { id: rid(), text: "" }], correct: [], multiple: false },
  scale: { min: 1, max: 10, minLabel: "", maxLabel: "", correct: 5, tolerance: 0 },
  hotspot: { targets: [], aspect: 0.75 },
};

export default function QuestionEditor() {
  const { id } = useParams();
  const base = useEditBase();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const [q, setQ] = useState<any>(null);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [testClicks, setTestClicks] = useState<Point[]>([]);

  useEffect(() => {
    if (id) api(`/api/admin/questions/${id}`).then((r) => setQ(r.question));
    else setQ({
      lesson_id: params.get("lesson"), position: Number(params.get("position") ?? 0), type: "mcq", prompt: "",
      image_key: null, reveal_image_key: null, data: structuredClone(DEFAULTS.mcq), explanation: "", exam_eligible: 1,
    });
  }, [id]);

  if (!q) return <div className="loading">Loading…</div>;
  const set = (k: string, v: any) => setQ((x: any) => ({ ...x, [k]: v }));
  const setData = (patch: any) => setQ((x: any) => ({ ...x, data: { ...x.data, ...patch } }));
  const data = q.data;

  const save = async () => {
    setError("");
    try {
      const { id: _id, ...body } = q;
      if (id) await api(`/api/admin/questions/${id}`, { method: "PUT", body });
      else await api("/api/admin/questions", { body });
      nav(`${base}/lessons/${q.lesson_id}`);
    } catch (e: any) { setError(e.message); }
  };

  const changeType = (t: string) => {
    if (t === q.type) return;
    setQ((x: any) => ({ ...x, type: t, data: structuredClone(DEFAULTS[t]) }));
  };

  const targets: HotspotTarget[] = data.targets ?? [];
  const sel = targets.find((t) => t.id === selected);
  const test = q.type === "hotspot" && testing ? gradeHotspot(data as HotspotData, { clicks: testClicks }) : null;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <p className="eyebrow"><Link to={base === "/admin" ? "/admin" : "/instructor"}>{base === "/admin" ? "Content" : "Instructor"}</Link> › <Link to={`${base}/lessons/${q.lesson_id}`}>Lesson</Link> › Question</p>
          <h1>{id ? "Edit question" : "New question"}</h1>
        </div>
      </div>
      <section className="card form">
        <label>Question type
          <div className="seg">
            {[["mcq", "Multiple choice"], ["scale", "Scale 1–10"], ["hotspot", "Click on lesion(s)"]].map(([v, l]) => (
              <button type="button" key={v} className={q.type === v ? "on" : ""} onClick={() => changeType(v)}>{l}</button>
            ))}
          </div>
        </label>
        <label>Question<textarea rows={2} value={q.prompt} onChange={(e) => set("prompt", e.target.value)} placeholder="e.g. Click on both distal radius fractures." /></label>
        <div className="grid2">
          <MediaField label={q.type === "hotspot" ? "Image to click on (required)" : "Image (optional)"} value={q.image_key} onChange={(k) => set("image_key", k)} />
          <MediaField label="Annotated image shown in feedback (optional)" value={q.reveal_image_key} onChange={(k) => set("reveal_image_key", k)} />
        </div>

        {q.type === "mcq" && (
          <div className="opt-editor">
            <div className="media-label">Options <span className="muted small">(tick the correct answer)</span></div>
            {data.options.map((o: any, i: number) => (
              <div key={o.id} className="opt-row">
                <input
                  type={data.multiple ? "checkbox" : "radio"}
                  name="correct"
                  checked={data.correct.includes(o.id)}
                  onChange={(e) => setData({ correct: data.multiple ? (e.target.checked ? [...data.correct, o.id] : data.correct.filter((c: string) => c !== o.id)) : [o.id] })}
                />
                <span className="mcq-letter">{String.fromCharCode(65 + i)}</span>
                <input value={o.text} onChange={(e) => setData({ options: data.options.map((x: any) => x.id === o.id ? { ...x, text: e.target.value } : x) })} />
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => setData({ options: data.options.filter((x: any) => x.id !== o.id), correct: data.correct.filter((c: string) => c !== o.id) })}>✕</button>
              </div>
            ))}
            <div className="row gap">
              <button type="button" className="btn btn-sm" onClick={() => setData({ options: [...data.options, { id: rid(), text: "" }] })}>+ Option</button>
              <label className="check"><input type="checkbox" checked={!!data.multiple} onChange={(e) => setData({ multiple: e.target.checked, correct: e.target.checked ? data.correct : data.correct.slice(0, 1) })} /> More than one correct answer</label>
            </div>
          </div>
        )}

        {q.type === "scale" && (
          <div className="grid3">
            <label>Lowest<input type="number" value={data.min} onChange={(e) => setData({ min: Number(e.target.value) })} /></label>
            <label>Highest<input type="number" value={data.max} onChange={(e) => setData({ max: Number(e.target.value) })} /></label>
            <label>Correct value<input type="number" value={data.correct} onChange={(e) => setData({ correct: Number(e.target.value) })} /></label>
            <label>Label for lowest<input value={data.minLabel} onChange={(e) => setData({ minLabel: e.target.value })} placeholder="e.g. Purely degenerative" /></label>
            <label>Label for highest<input value={data.maxLabel} onChange={(e) => setData({ maxLabel: e.target.value })} placeholder="e.g. Purely inflammatory" /></label>
            <label>Accept ± (tolerance)<input type="number" min={0} value={data.tolerance ?? 0} onChange={(e) => setData({ tolerance: Number(e.target.value) })} /></label>
          </div>
        )}

        {q.type === "hotspot" && (
          <div className="hotspot-editor">
            {!q.image_key ? (
              <div className="card empty">Upload or choose the image first, then draw circles on it.</div>
            ) : (
              <>
                <div className="section-row">
                  <div className="seg">
                    <button type="button" className={!testing ? "on" : ""} onClick={() => setTesting(false)}>Draw answer circles</button>
                    <button type="button" className={testing ? "on" : ""} onClick={() => { setTesting(true); setTestClicks([]); }}>Test as a learner</button>
                  </div>
                </div>
                <p className="q-hint">
                  {testing
                    ? "Click where a learner would click. Each marker turns green if it falls inside a circle."
                    : "Click on the image to add a circle over each lesion. Drag a circle to move it, and drag its edge (or the white handle) to resize. Scroll or pinch to zoom; drag empty space to pan."}
                </p>
                <ImageViewer
                  src={mediaUrl(q.image_key)}
                  mode={testing ? "test" : "edit"}
                  targets={targets}
                  hitTargets={test?.hitTargets}
                  clicks={testing ? testClicks : []}
                  clickHits={test?.clickHits}
                  onTargetsChange={(t) => setData({ targets: t })}
                  selectedTarget={selected}
                  onSelectTarget={setSelected}
                  onAspect={(a) => { if (Math.abs((data.aspect ?? 0) - a) > 1e-4) setData({ aspect: a }); }}
                  maxHeight="70vh"
                  maxClicks={maxClicks(data)}
                  onClicksChange={setTestClicks}
                />
                {testing && test && (
                  <div className={`test-result ${test.correct ? "ok" : "bad"}`}>
                    {test.correct ? "✓ Would be marked correct" : "✗ Would be marked incorrect"} · found {test.hitTargets?.length ?? 0} of {targets.length}
                    , {requiredHits(data)} needed · {testClicks.length}/{maxClicks(data)} clicks
                    <button type="button" className="link" onClick={() => setTestClicks([])}>Clear</button>
                  </div>
                )}
                {!testing && (
                  <div className="targets">
                    {targets.map((t, i) => (
                      <div key={t.id} className={`target-row ${selected === t.id ? "on" : ""}`} onClick={() => setSelected(t.id)}>
                        <span className="target-num">{i + 1}</span>
                        <input placeholder="Label (e.g. Left distal radius)" value={t.label ?? ""} onChange={(e) => setData({ targets: targets.map((x) => x.id === t.id ? { ...x, label: e.target.value } : x) })} />
                        <label className="small">Size
                          <input type="range" min={0.005} max={0.25} step={0.0025} value={t.r} onChange={(e) => setData({ targets: targets.map((x) => x.id === t.id ? { ...x, r: Number(e.target.value) } : x) })} />
                        </label>
                        <button type="button" className="btn btn-sm btn-ghost" onClick={() => setData({ targets: targets.filter((x) => x.id !== t.id) })}>Delete</button>
                      </div>
                    ))}
                    {!targets.length && <p className="muted small">No circles yet.</p>}
                    {sel && <p className="muted small">Circle {targets.indexOf(sel) + 1} selected.</p>}
                  </div>
                )}
                <div className="grid2">
                  <label>Lesions the learner must find
                    <input type="number" min={1} max={Math.max(1, targets.length)} value={data.required ?? targets.length} onChange={(e) => setData({ required: Number(e.target.value) })} />
                  </label>
                  <label>Markers the learner may place
                    <input type="number" min={1} value={data.maxClicks ?? targets.length} onChange={(e) => setData({ maxClicks: Number(e.target.value) })} />
                  </label>
                </div>
              </>
            )}
          </div>
        )}

        <label>Teaching point shown after answering<textarea rows={3} value={q.explanation} onChange={(e) => set("explanation", e.target.value)} /></label>
        <label className="check"><input type="checkbox" checked={!!q.exam_eligible} onChange={(e) => set("exam_eligible", e.target.checked ? 1 : 0)} /> Include in the semester exam pool</label>
        {error && <div className="error">{error}</div>}
        <div className="row gap">
          <button className="btn btn-primary" onClick={save}>Save question</button>
          <Link className="btn btn-ghost" to={`${base}/lessons/${q.lesson_id}`}>Cancel</Link>
        </div>
      </section>
    </div>
  );
}

