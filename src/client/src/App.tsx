import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim, setFailureNoticeText } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";

setFailureNoticeText(() => "操作没成功，请稍后再试。");
const FIELDS = actionFields<typeof Actions>();
type Movie = ApiResponse<typeof api, "getState">["movies"][number];

const MOODS = ["治愈", "温情", "浪漫", "搞笑", "刺激", "悬疑", "烧脑", "经典"];
const MOOD_COLOR: Record<string, string> = {
  治愈: "#6fd3c7", 温情: "#f0b35e", 浪漫: "#e8a0b4", 搞笑: "#f2d06b",
  刺激: "#f07f5e", 悬疑: "#9a8ce8", 烧脑: "#6ea8e8", 经典: "#c9b896",
};

type Phase = { label: string; sec: number; scale: number; color: string; freq: number };
const PATTERNS: { name: string; desc: string; phases: Phase[] }[] = [
  { name: "箱式呼吸 4·4·4·4", desc: "吸气、屏息、呼气、停顿各 4 秒，找回专注与平稳。", phases: [
    { label: "吸气", sec: 4, scale: 1.28, color: "#6fd3c7", freq: 523 },
    { label: "屏息", sec: 4, scale: 1.28, color: "#f0b35e", freq: 440 },
    { label: "呼气", sec: 4, scale: 0.82, color: "#9a8ce8", freq: 392 },
    { label: "停顿", sec: 4, scale: 0.82, color: "#7d86a3", freq: 349 },
  ]},
  { name: "入睡呼吸 4·7·8", desc: "吸 4 秒、屏 7 秒、缓呼 8 秒，适合睡前放空。", phases: [
    { label: "吸气", sec: 4, scale: 1.28, color: "#6fd3c7", freq: 523 },
    { label: "屏息", sec: 7, scale: 1.28, color: "#f0b35e", freq: 440 },
    { label: "呼气", sec: 8, scale: 0.8, color: "#9a8ce8", freq: 392 },
  ]},
  { name: "连贯呼吸 5·5", desc: "吸呼各 5 秒，节奏均匀，像海浪一样来回。", phases: [
    { label: "吸气", sec: 5, scale: 1.28, color: "#6fd3c7", freq: 523 },
    { label: "呼气", sec: 5, scale: 0.82, color: "#9a8ce8", freq: 392 },
  ]},
  { name: "放松呼气 4·6", desc: "呼气比吸气长，慢慢把紧绷呼出去。", phases: [
    { label: "吸气", sec: 4, scale: 1.25, color: "#6fd3c7", freq: 523 },
    { label: "呼气", sec: 6, scale: 0.82, color: "#e8a0b4", freq: 392 },
  ]},
];
const FEELINGS = ["平静了", "困了", "清醒了", "还是有点乱", "很舒服"];

function fmtClock(sec: number) {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
function fmtDate(iso: string) {
  const d = new Date(iso);
  return `${d.getMonth() + 1}月${d.getDate()}日 ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function App() {
  const queryClient = useQueryClient();
  const state = useQuery({ queryKey: ["state"], queryFn: () => api.getState({}) });
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["state"] });
  const onErr = () => {};
  const addMovie = useMutation({ mutationFn: (v: Parameters<typeof api.addMovie>[0]) => api.addMovie(v), onSuccess: invalidate, onError: onErr });
  const updateMovie = useMutation({ mutationFn: (v: Parameters<typeof api.updateMovie>[0]) => api.updateMovie(v), onSuccess: invalidate, onError: onErr });
  const deleteMovie = useMutation({ mutationFn: (id: number) => api.deleteMovie({ id }), onSuccess: invalidate, onError: onErr });
  const setWatched = useMutation({ mutationFn: (v: Parameters<typeof api.setWatched>[0]) => api.setWatched(v), onSuccess: invalidate, onError: onErr });
  const recordPick = useMutation({ mutationFn: (id: number) => api.recordPick({ id }), onSuccess: invalidate, onError: onErr });
  const logSession = useMutation({ mutationFn: (v: Parameters<typeof api.logSession>[0]) => api.logSession(v), onSuccess: invalidate, onError: onErr });
  const deleteSession = useMutation({ mutationFn: (id: number) => api.deleteSession({ id }), onSuccess: invalidate, onError: onErr });

  const movies = state.data?.movies ?? [];
  const sessions = state.data?.sessions ?? [];
  const want = movies.filter((m) => m.status === "want");
  const watched = movies.filter((m) => m.status === "watched");
  const totalMinutes = Math.round(sessions.reduce((a, s) => a + s.seconds, 0) / 60);

  // ---------- breathing ----------
  const [patternIdx, setPatternIdx] = useState(0);
  const pattern = PATTERNS[patternIdx] ?? PATTERNS[0]!;
  const [durationMin, setDurationMin] = useState(3);
  const [running, setRunning] = useState(false);
  const [phaseIdx, setPhaseIdx] = useState(0);
  const [phaseLeft, setPhaseLeft] = useState(pattern.phases[0]?.sec ?? 4);
  const [elapsed, setElapsed] = useState(0);
  const [cycles, setCycles] = useState(0);
  const [soundOn, setSoundOn] = useState(false);
  const [finished, setFinished] = useState(false);
  const [feeling, setFeeling] = useState("");
  const [savedNote, setSavedNote] = useState("");
  const audioRef = useRef<AudioContext | null>(null);
  const phase = pattern.phases[phaseIdx] ?? pattern.phases[0]!;
  const totalSec = durationMin * 60;

  const chime = (freq: number) => {
    if (!soundOn) return;
    try {
      audioRef.current ??= new AudioContext();
      const ctx = audioRef.current;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq; osc.type = "sine";
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 1.1);
      osc.connect(gain).connect(ctx.destination);
      osc.start(); osc.stop(ctx.currentTime + 1.2);
    } catch { /* sound is optional */ }
  };
  const chimeRef = useRef(chime); chimeRef.current = chime;

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => {
      setElapsed((e) => e + 0.25);
      setPhaseLeft((left) => {
        if (left > 0.25) return left - 0.25;
        const next = (phaseIdx + 1) % pattern.phases.length;
        if (next === 0) setCycles((c) => c + 1);
        setPhaseIdx(next);
        const np = pattern.phases[next];
        if (np) chimeRef.current(np.freq);
        return np?.sec ?? 4;
      });
    }, 250);
    return () => clearInterval(t);
  }, [running, phaseIdx, pattern]);

  useEffect(() => {
    if (running && elapsed >= totalSec) { setRunning(false); setFinished(true); }
  }, [elapsed, totalSec, running]);

  const resetBreath = (idx = patternIdx) => {
    const p = PATTERNS[idx] ?? PATTERNS[0]!;
    setRunning(false); setPhaseIdx(0); setPhaseLeft(p.phases[0]?.sec ?? 4);
    setElapsed(0); setCycles(0); setFinished(false); setFeeling(""); setSavedNote("");
  };
  const startBreath = () => {
    if (finished || elapsed >= totalSec) resetBreath();
    setFinished(false); setSavedNote("");
    setRunning(true);
    chime(phase.freq);
  };
  const saveSession = () => {
    logSession.mutate(
      { patternName: pattern.name, seconds: Math.max(1, Math.round(elapsed)), cycles, feeling },
      { onSuccess: () => { setSavedNote("已记下这次冥想 🌙"); resetBreath(); } },
    );
  };

  // ---------- film picker ----------
  const [moodFilter, setMoodFilter] = useState("全部");
  const pool = useMemo(
    () => want.filter((m) => moodFilter === "全部" || m.mood === moodFilter),
    [movies, moodFilter], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const [spinning, setSpinning] = useState(false);
  const [display, setDisplay] = useState<Movie | null>(null);
  const [result, setResult] = useState<Movie | null>(null);
  const [pickNotice, setPickNotice] = useState("");
  const spinTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (spinTimer.current) clearTimeout(spinTimer.current); }, []);

  const spin = () => {
    if (spinning) return;
    if (pool.length === 0) { setPickNotice(want.length === 0 ? "片单还是空的，先在下面加几部想看的电影。" : `「${moodFilter}」氛围下没有待看的片，换个氛围或加一部。`); return; }
    setPickNotice(""); setResult(null); setSpinning(true);
    const final = pool[Math.floor(Math.random() * pool.length)] ?? pool[0]!;
    let step = 0;
    const totalSteps = 22 + Math.floor(Math.random() * 8);
    const tick = () => {
      step += 1;
      if (step >= totalSteps) {
        setDisplay(final); setResult(final); setSpinning(false);
        recordPick.mutate(final.id);
        return;
      }
      setDisplay(pool[Math.floor(Math.random() * pool.length)] ?? final);
      const delay = 55 + Math.pow(step / totalSteps, 2.2) * 420;
      spinTimer.current = setTimeout(tick, delay);
    };
    tick();
  };

  // ---------- movie form / list ----------
  const [tab, setTab] = useState<"want" | "watched">("want");
  const [search, setSearch] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [title, setTitle] = useState("");
  const [mood, setMood] = useState("治愈");
  const [genre, setGenre] = useState("");
  const [duration, setDuration] = useState("");
  const [note, setNote] = useState("");
  const [formError, setFormError] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const submitMovie = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) { setFormError("先写片名，再加入片单。"); return; }
    setFormError("");
    const dur = duration.trim() ? Number(duration) : null;
    const payload = { title: title.trim(), mood, genre: genre.trim(), durationMin: dur && dur > 0 ? Math.round(dur) : null, note: note.trim() };
    const done = () => { setTitle(""); setGenre(""); setDuration(""); setNote(""); setEditingId(null); };
    if (editingId != null) updateMovie.mutate({ id: editingId, ...payload }, { onSuccess: done });
    else addMovie.mutate(payload, { onSuccess: done });
  };
  const startEdit = (m: Movie) => {
    setEditingId(m.id); setTitle(m.title); setMood(m.mood); setGenre(m.genre);
    setDuration(m.durationMin ? String(m.durationMin) : ""); setNote(m.note); setFormError("");
    document.getElementById("movie-form")?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const list = (tab === "want" ? want : watched).filter(
    (m) => !search.trim() || m.title.includes(search.trim()) || m.genre.includes(search.trim()) || m.mood.includes(search.trim()),
  );
  const shown = display ?? result;
  const inputCls = "w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--text)] placeholder:text-[var(--dim)]";
  const chip = (active: boolean) =>
    `rounded-full px-3.5 py-1.5 text-sm border transition-colors ${active ? "bg-[var(--accent)] text-[var(--on-accent)] border-transparent font-medium" : "border-[var(--border)] text-[var(--dim)]"}`;

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <main className="mx-auto max-w-3xl px-4 pb-16">
        {/* ===== breathing cinema ===== */}
        <section aria-label="冥想呼吸" className="relative mt-3 overflow-hidden rounded-3xl bg-[#0b0e1a] px-5 pb-7 pt-6 text-[#e8eaf4] shadow-xl">
          <div aria-hidden className="pointer-events-none absolute inset-0 opacity-70" style={{ background: "radial-gradient(ellipse 70% 45% at 50% 38%, rgba(240,179,94,.20), transparent 70%), radial-gradient(ellipse 50% 35% at 50% 100%, rgba(111,211,199,.14), transparent 70%)" }} />
          <div className="relative">
            <div className="flex items-baseline justify-between gap-3">
              <h1 className="font-serif text-2xl tracking-wide">先静下来，再选片</h1>
              <span className="text-sm text-[#8b93b0]">{fmtClock(totalSec - elapsed)} 剩余</span>
            </div>
            <p className="mt-1 text-sm text-[#8b93b0]">{pattern.desc}</p>

            <div className="relative mx-auto my-6 flex h-60 w-60 items-center justify-center">
              <div aria-hidden className="absolute inset-0 rounded-full border border-white/10" />
              <div aria-hidden className="absolute inset-6 rounded-full border border-dashed border-white/10" />
              <div
                aria-hidden
                className="h-36 w-36 rounded-full"
                style={{
                  background: `radial-gradient(circle at 38% 34%, #ffffffcc, ${phase.color} 55%, ${phase.color}55 100%)`,
                  boxShadow: `0 0 70px 18px ${phase.color}55`,
                  transform: `scale(${running || elapsed > 0 ? phase.scale : 1})`,
                  transition: running ? `transform ${phase.sec}s ease-in-out, background .6s, box-shadow .6s` : "transform .8s ease, background .6s",
                }}
              />
              <div className="absolute text-center">
                <div className="font-serif text-3xl text-[#141a2e] drop-shadow-[0_1px_0_rgba(255,255,255,.5)]">
                  {finished ? "完成" : running || elapsed > 0 ? phase.label : "准备"}
                </div>
                <div className="text-sm font-medium text-[#2a3350]">
                  {running || elapsed > 0 ? `${Math.ceil(phaseLeft)} 秒 · 第 ${cycles + 1} 轮` : `${durationMin} 分钟`}
                </div>
              </div>
            </div>

            <div className="h-1.5 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-label="冥想进度" aria-valuenow={Math.round((elapsed / totalSec) * 100)} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full rounded-full bg-[#f0b35e] transition-all duration-300" style={{ width: `${Math.min(100, (elapsed / totalSec) * 100)}%` }} />
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              {running ? (
                <button type="button" onClick={() => setRunning(false)} className="rounded-full bg-[#f0b35e] px-7 py-2.5 font-medium text-[#2a1a05]">暂停</button>
              ) : (
                <button type="button" onClick={startBreath} className="rounded-full bg-[#f0b35e] px-7 py-2.5 font-medium text-[#2a1a05]">{elapsed > 0 && !finished ? "继续呼吸" : "开始呼吸"}</button>
              )}
              <button type="button" onClick={() => resetBreath()} className="rounded-full border border-white/25 px-5 py-2.5 text-sm">重置</button>
              <button type="button" aria-pressed={soundOn} onClick={() => setSoundOn((s) => !s)} className="rounded-full border border-white/25 px-5 py-2.5 text-sm">
                {soundOn ? "🔔 提示音开" : "🔕 提示音关"}
              </button>
              {elapsed >= 10 && !finished && (
                <button type="button" onClick={() => { setRunning(false); setFinished(true); }} className="rounded-full border border-[#6fd3c7]/60 px-5 py-2.5 text-sm text-[#6fd3c7]">结束并记录</button>
              )}
            </div>

            {finished && elapsed >= 10 && (
              <div className="mt-5 rounded-2xl bg-white/5 p-4 text-center">
                <p className="font-serif text-lg">这一段呼吸 {fmtClock(elapsed)}，共 {cycles} 轮。现在感觉如何？</p>
                <div className="mt-3 flex flex-wrap justify-center gap-2">
                  {FEELINGS.map((f) => (
                    <button key={f} type="button" aria-pressed={feeling === f} onClick={() => setFeeling(f)}
                      className={`rounded-full px-3.5 py-1.5 text-sm border ${feeling === f ? "bg-[#6fd3c7] text-[#06231f] border-transparent font-medium" : "border-white/25 text-[#c7cde0]"}`}>{f}</button>
                  ))}
                </div>
                <button type="button" disabled={logSession.isPending} onClick={saveSession} className="mt-4 rounded-full bg-[#6fd3c7] px-6 py-2.5 font-medium text-[#06231f] disabled:opacity-50">
                  {logSession.isPending ? "保存中…" : "记下这次冥想"}
                </button>
              </div>
            )}
            {savedNote && <p role="status" className="mt-4 text-center text-[#6fd3c7]">{savedNote}</p>}

            <div className="mt-6 space-y-3">
              <div className="flex flex-wrap gap-2" role="group" aria-label="呼吸法">
                {PATTERNS.map((p, i) => (
                  <button key={p.name} type="button" aria-pressed={i === patternIdx}
                    onClick={() => { setPatternIdx(i); resetBreath(i); }}
                    className={`rounded-full px-3.5 py-1.5 text-sm border ${i === patternIdx ? "bg-white text-[#141a2e] border-transparent font-medium" : "border-white/25 text-[#c7cde0]"}`}>{p.name}</button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label="冥想时长">
                <span className="text-sm text-[#8b93b0]">时长</span>
                {[1, 3, 5, 10].map((m) => (
                  <button key={m} type="button" aria-pressed={durationMin === m} onClick={() => { setDurationMin(m); resetBreath(); }}
                    className={`rounded-full px-3.5 py-1.5 text-sm border ${durationMin === m ? "bg-[#f0b35e] text-[#2a1a05] border-transparent font-medium" : "border-white/25 text-[#c7cde0]"}`}>{m} 分钟</button>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* ===== stats ===== */}
        <section aria-label="统计" className="mt-4 grid grid-cols-4 gap-2 text-center">
          {[
            [`${totalMinutes}`, "冥想分钟"], [`${sessions.length}`, "冥想次数"],
            [`${want.length}`, "待看电影"], [`${watched.length}`, "已看电影"],
          ].map(([v, l]) => (
            <div key={l} className="rounded-2xl bg-[var(--surface)] px-2 py-3">
              <div className="font-serif text-2xl">{v}</div>
              <div className="text-xs text-[var(--dim)]">{l}</div>
            </div>
          ))}
        </section>

        {/* ===== film reel picker ===== */}
        <section aria-label="胶片选片转盘" className="mt-6 overflow-hidden rounded-3xl bg-[#10142a] text-[#e8eaf4] shadow-xl">
          <div aria-hidden className="flex justify-between px-4 py-2.5">
            {Array.from({ length: 14 }).map((_, i) => <span key={i} className="h-3 w-2 rounded-[3px] bg-white/25" />)}
          </div>
          <div className="px-5 py-4 text-center">
            <h2 className="font-serif text-xl tracking-wide">今晚看哪部？</h2>
            <p className="mt-1 text-sm text-[#8b93b0]">从你的待看片单里转出一部，交给缘分。</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2" role="group" aria-label="按氛围筛选">
              {["全部", ...MOODS].map((m) => (
                <button key={m} type="button" aria-pressed={moodFilter === m} onClick={() => setMoodFilter(m)}
                  className={`rounded-full px-3 py-1 text-sm border ${moodFilter === m ? "bg-[#f0b35e] text-[#2a1a05] border-transparent font-medium" : "border-white/25 text-[#c7cde0]"}`}>{m}</button>
              ))}
            </div>

            <div className="mx-auto mt-5 flex min-h-32 max-w-md flex-col items-center justify-center rounded-2xl border border-white/15 bg-white/5 px-4 py-5">
              {shown ? (
                <>
                  <div className={`font-serif text-3xl leading-snug ${spinning ? "opacity-70 blur-[0.6px]" : ""}`}>{shown.title}</div>
                  <div className="mt-2 text-sm text-[#c7cde0]">
                    <span style={{ color: MOOD_COLOR[shown.mood] ?? "#f0b35e" }}>● {shown.mood}</span>
                    {shown.genre && <span> · {shown.genre}</span>}
                    {shown.durationMin && <span> · {shown.durationMin} 分钟</span>}
                  </div>
                  {!spinning && shown.note && <p className="mt-2 text-sm text-[#8b93b0]">“{shown.note}”</p>}
                </>
              ) : (
                <p className="text-[#8b93b0]">{want.length === 0 ? "片单还是空的——先在下面加几部想看的电影，再来转动胶片。" : "胶片已装好，按下按钮开转。"}</p>
              )}
            </div>

            {result && !spinning && (
              <p role="status" className="mt-3 text-[#f0b35e]">✨ 今晚就它了：《{result.title}》{result.pickCount > 0 ? `（第 ${result.pickCount + 1} 次被选中）` : ""}</p>
            )}
            {pickNotice && <p role="status" className="mt-3 text-sm text-[#e8a0b4]">{pickNotice}</p>}

            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <button type="button" disabled={spinning} onClick={spin} className="rounded-full bg-[#f0b35e] px-8 py-3 font-medium text-[#2a1a05] disabled:opacity-50">
                {spinning ? "胶片转动中…" : result ? "再转一次" : "转动胶片"}
              </button>
              {result && !spinning && (
                <button type="button" onClick={() => { setWatched.mutate({ id: result.id, watched: true, rating: null }); setResult(null); setDisplay(null); setPickNotice(`《${result.title}》已移到已看，记得在下面给它打分。`); }}
                  className="rounded-full border border-[#6fd3c7]/60 px-6 py-3 text-[#6fd3c7]">看完了，标记已看</button>
              )}
            </div>
          </div>
          <div aria-hidden className="flex justify-between px-4 py-2.5">
            {Array.from({ length: 14 }).map((_, i) => <span key={i} className="h-3 w-2 rounded-[3px] bg-white/25" />)}
          </div>
        </section>

        {/* ===== add movie ===== */}
        <section aria-label="添加电影" className="mt-6 rounded-3xl bg-[var(--surface)] p-5">
          <h2 className="font-serif text-xl">{editingId != null ? "编辑这部电影" : "往片单里加一部"}</h2>
          <form id="movie-form" onSubmit={submitMovie} className="mt-4 space-y-3">
            <div>
              <label htmlFor="mv-title" className="mb-1 block text-sm text-[var(--dim)]">片名 *</label>
              <input id="mv-title" {...FIELDS.addMovie.title} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="想看的电影名" className={inputCls} />
              {formError && <p role="alert" className="mt-1 text-sm text-red-500">{formError}</p>}
            </div>
            <div>
              <span className="mb-1 block text-sm text-[var(--dim)]">想要的氛围</span>
              <div className="flex flex-wrap gap-2" role="group" aria-label="选择氛围">
                {MOODS.map((m) => (
                  <button key={m} type="button" aria-pressed={mood === m} onClick={() => setMood(m)} className={chip(mood === m)}>
                    <span style={{ color: mood === m ? undefined : MOOD_COLOR[m] }}>●</span> {m}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="mv-genre" className="mb-1 block text-sm text-[var(--dim)]">类型（可选）</label>
                <input id="mv-genre" {...FIELDS.addMovie.genre} value={genre} onChange={(e) => setGenre(e.target.value)} placeholder="如 剧情 / 动画" className={inputCls} />
              </div>
              <div>
                <label htmlFor="mv-duration" className="mb-1 block text-sm text-[var(--dim)]">时长分钟（可选）</label>
                <input id="mv-duration" type="number" min={1} max={600} inputMode="numeric" value={duration} onChange={(e) => setDuration(e.target.value)} placeholder="如 120" className={inputCls} />
              </div>
            </div>
            <div>
              <label htmlFor="mv-note" className="mb-1 block text-sm text-[var(--dim)]">为什么想看（可选）</label>
              <input id="mv-note" {...FIELDS.addMovie.note} value={note} onChange={(e) => setNote(e.target.value)} placeholder="朋友推荐 / 配乐很绝 / 想二刷…" className={inputCls} />
            </div>
            <div className="flex gap-2">
              <button type="submit" disabled={addMovie.isPending || updateMovie.isPending} className="rounded-full bg-[var(--accent)] px-6 py-2.5 font-medium text-[var(--on-accent)] disabled:opacity-50">
                {editingId != null ? "保存修改" : "加入片单"}
              </button>
              {editingId != null && (
                <button type="button" onClick={() => { setEditingId(null); setTitle(""); setGenre(""); setDuration(""); setNote(""); }} className="rounded-full border border-[var(--border)] px-5 py-2.5 text-sm">取消编辑</button>
              )}
            </div>
          </form>
        </section>

        {/* ===== movie list ===== */}
        <section aria-label="片单" className="mt-6">
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" aria-pressed={tab === "want"} onClick={() => setTab("want")} className={chip(tab === "want")}>待看（{want.length}）</button>
            <button type="button" aria-pressed={tab === "watched"} onClick={() => setTab("watched")} className={chip(tab === "watched")}>已看（{watched.length}）</button>
            <input aria-label="搜索片单" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="搜片名 / 类型 / 氛围"
              className="min-w-40 flex-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 py-1.5 text-sm" />
          </div>

          {state.isPending && <p className="mt-6 text-center text-[var(--dim)]">正在打开影院…</p>}
          {state.isError && <p className="mt-6 text-center text-red-500">片单没加载出来，<button type="button" className="underline" onClick={() => state.refetch()}>点这里重试</button></p>}
          {!state.isPending && list.length === 0 && (
            <p className="mt-6 rounded-2xl bg-[var(--surface)] p-6 text-center text-[var(--dim)]">
              {search ? "没搜到符合的电影。" : tab === "want" ? "待看片单是空的，把攒了很久想看的那部加进来吧。" : "还没标记过已看的电影，看完一部就来这里打分。"}
            </p>
          )}
          <ul className="mt-4 space-y-3">
            {list.map((m) => (
              <li key={m.id} className="flex gap-3 rounded-2xl bg-[var(--surface)] p-4">
                <div aria-hidden className="flex flex-col items-center justify-between py-0.5">
                  {Array.from({ length: 5 }).map((_, i) => <span key={i} className="h-2 w-1.5 rounded-[2px] bg-[var(--border)]" />)}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <span className="font-serif text-lg">{m.title}</span>
                    <span className="text-sm" style={{ color: MOOD_COLOR[m.mood] ?? "var(--accent)" }}>● {m.mood}</span>
                    {m.genre && <span className="text-sm text-[var(--dim)]">{m.genre}</span>}
                    {m.durationMin && <span className="text-sm text-[var(--dim)]">{m.durationMin} 分钟</span>}
                    {m.pickCount > 0 && <span className="text-xs text-[var(--dim)]">被选中 {m.pickCount} 次</span>}
                  </div>
                  {m.note && <p className="mt-1 text-sm text-[var(--dim)]">{m.note}</p>}
                  {m.status === "watched" && (
                    <div className="mt-2 flex items-center gap-1" role="group" aria-label={`给《${m.title}》评分`}>
                      {[1, 2, 3, 4, 5].map((r) => (
                        <button key={r} type="button" aria-label={`${r} 星`} aria-pressed={m.rating === r}
                          onClick={() => setWatched.mutate({ id: m.id, watched: true, rating: r })}
                          className={`px-1 text-xl leading-none ${(m.rating ?? 0) >= r ? "text-[#f0b35e]" : "text-[var(--border)]"}`}>★</button>
                      ))}
                      {m.watchedAt && <span className="ml-2 text-xs text-[var(--dim)]">{fmtDate(m.watchedAt)} 看完</span>}
                    </div>
                  )}
                  <div className="mt-3 flex flex-wrap gap-2 text-sm">
                    {m.status === "want" ? (
                      <button type="button" onClick={() => setWatched.mutate({ id: m.id, watched: true, rating: null })} className="rounded-full bg-[var(--accent)] px-4 py-1.5 font-medium text-[var(--on-accent)]">看过了</button>
                    ) : (
                      <button type="button" onClick={() => setWatched.mutate({ id: m.id, watched: false, rating: null })} className="rounded-full border border-[var(--border)] px-4 py-1.5">移回待看</button>
                    )}
                    <button type="button" onClick={() => startEdit(m)} className="rounded-full border border-[var(--border)] px-4 py-1.5">编辑</button>
                    {confirmDeleteId === m.id ? (
                      <>
                        <button type="button" onClick={() => { deleteMovie.mutate(m.id); setConfirmDeleteId(null); }} className="rounded-full bg-red-500 px-4 py-1.5 font-medium text-white">确认删除</button>
                        <button type="button" onClick={() => setConfirmDeleteId(null)} className="rounded-full border border-[var(--border)] px-4 py-1.5">不删了</button>
                      </>
                    ) : (
                      <button type="button" onClick={() => setConfirmDeleteId(m.id)} className="rounded-full border border-[var(--border)] px-4 py-1.5 text-[var(--dim)]">删除</button>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>

        {/* ===== session history ===== */}
        {sessions.length > 0 && (
          <section aria-label="冥想记录" className="mt-8">
            <h2 className="font-serif text-xl">冥想记录</h2>
            <ul className="mt-3 space-y-2">
              {sessions.slice(0, 12).map((s) => (
                <li key={s.id} className="flex items-center gap-3 rounded-2xl bg-[var(--surface)] px-4 py-3 text-sm">
                  <span aria-hidden>🌙</span>
                  <span className="flex-1">
                    {s.patternName} · {fmtClock(s.seconds)} · {s.cycles} 轮
                    {s.feeling && <span className="text-[var(--dim)]"> · {s.feeling}</span>}
                  </span>
                  <span className="text-xs text-[var(--dim)]">{fmtDate(s.createdAt)}</span>
                  <button type="button" aria-label={`删除 ${fmtDate(s.createdAt)} 的冥想记录`} onClick={() => deleteSession.mutate(s.id)} className="px-2 text-[var(--dim)]">✕</button>
                </li>
              ))}
            </ul>
          </section>
        )}
        <p className="mt-10 text-center text-xs text-[var(--dim)]">呼吸慢一点，选片交给缘分，今晚好好享受。🍿</p>
      </main>
    </div>
  );
}
