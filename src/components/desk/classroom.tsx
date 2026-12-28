import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ChessPiece } from "@/components/desk/pieces";
import { ChessBoard, type BoardTool } from "@/components/desk/board";
import {
  LESSONS,
  deskStatus,
  playMove,
  EMPTY_SCORE,
  START_FEN,
  type GameResult,
  type Seat,
  type Arrow,
  type DeskState,
} from "@/lib/classroom/desk";
import { endGame, naturalResult, undoStep } from "@/lib/classroom/score";
import { GameReview, type ReviewTarget } from "@/components/desk/game-review";
import { Scoreboard } from "@/components/desk/scoreboard";
import { useSharedBoard } from "@/lib/classroom/use-shared-board";
import { useVoiceRoom } from "@/lib/multiplayer/use-voice-room";
import {
  ArrowUpRight,
  Circle,
  Copy,
  FlipHorizontal2,
  Mic,
  MicOff,
  RotateCcw,
  Undo2,
} from "lucide-react";

type Role = "coach" | "student";
type MicState = "off" | "asking" | "live" | "muted" | "denied";

function knock() {
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return;
  const ctx = new Ctx();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.value = 196;
  gain.gain.setValueAtTime(0.05, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.07);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + 0.08);
  osc.onended = () => void ctx.close();
}

function RemoteAudio({ stream }: { stream: MediaStream }) {
  const ref = useRef<HTMLAudioElement>(null);
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.srcObject = stream;
    void el
      .play()
      .then(() => setBlocked(false))
      .catch(() => setBlocked(true));
  }, [stream]);
  return (
    <>
      <audio ref={ref} autoPlay playsInline />
      {blocked ? (
        <button
          type="button"
          className="mt-2 min-h-11 w-full rounded-lg bg-brass px-3 text-sm font-semibold text-ink"
          onClick={() => {
            void ref.current
              ?.play()
              .then(() => setBlocked(false))
              .catch(() => setBlocked(true));
          }}
        >
          Tap to hear them
        </button>
      ) : null}
    </>
  );
}

export function Classroom({ code, name, role }: { code: string; name: string; role: Role }) {
  const { desk, online, conflict, commit } = useSharedBoard(code, name);
  const voice = useVoiceRoom(code, name);
  const [tool, setTool] = useState<BoardTool>("move");
  const [arrowFrom, setArrowFrom] = useState<string | null>(null);
  const [orientation, setOrientation] = useState<"white" | "black">(
    role === "student" ? "black" : "white",
  );
  const [mic, setMic] = useState<MicState>("off");
  const [copied, setCopied] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [lessonArmed, setLessonArmed] = useState<string | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const seenMoves = useRef<number | null>(null);

  const [review, setReview] = useState<{ target: ReviewTarget; openedAt: string } | null>(null);
  const [panelHost, setPanelHost] = useState<HTMLDivElement | null>(null);
  const seat: Seat = role === "coach" ? 0 : 1;
  const { score } = desk;

  const names = ([0, 1] as const).map(
    (i) =>
      (i === seat ? name : score.names[i] || voice.peers[0]?.name) ||
      (i === 0 ? "Coach" : "Student"),
  ) as [string, string];

  const status = useMemo(() => {
    if (!score.ended) return deskStatus(desk.fen);
    const winner =
      score.ended.result === "1-0"
        ? "White wins."
        : score.ended.result === "0-1"
          ? "Black wins."
          : "";
    const label = winner
      ? `${score.ended.reason}. ${winner}`
      : `${score.ended.reason}. The game is a draw.`;
    return { label, over: true, tone: "over" as const };
  }, [desk.fen, score.ended]);

  // Sit each player behind their own pieces when the colours change.
  useEffect(() => {
    setOrientation(score.whiteSeat === seat ? "white" : "black");
  }, [score.whiteSeat, seat]);
  const lastMove = desk.history.length ? desk.history[desk.history.length - 1] : null;
  const link = typeof window === "undefined" ? "" : window.location.href.split("?")[0];

  useEffect(() => {
    if (seenMoves.current === null) {
      seenMoves.current = desk.history.length;
      return;
    }
    if (desk.history.length > seenMoves.current && desk.updatedBy && desk.updatedBy !== name)
      knock();
    seenMoves.current = desk.history.length;
  }, [desk.history.length, desk.updatedBy, name]);

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      voice.setMic(null);
    };
    // The voice room is torn down with this component.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function enableMic() {
    if (!navigator.mediaDevices?.getUserMedia) {
      setMic("denied");
      return;
    }
    setMic("asking");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
        video: false,
      });
      streamRef.current = stream;
      voice.setMic(stream);
      setMic("live");
    } catch {
      setMic("denied");
    }
  }

  function toggleMute() {
    const tracks = streamRef.current?.getAudioTracks() ?? [];
    if (tracks.length === 0) {
      void enableMic();
      return;
    }
    const next = !tracks[0].enabled;
    tracks.forEach((track) => {
      track.enabled = next;
    });
    setMic(next ? "live" : "muted");
  }

  function stopMic() {
    voice.setMic(null);
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setMic("off");
  }

  function publish(next: DeskState) {
    const saved: [string, string] = [...next.score.names];
    saved[seat] = name;
    const other = seat === 0 ? 1 : 0;
    saved[other] ||= voice.peers[0]?.name?.slice(0, 40) ?? "";
    void commit({ ...next, score: { ...next.score, names: saved } });
  }

  function onMove(from: string, to: string, promotion?: "q" | "r" | "b" | "n") {
    if (status.over) return;
    const played = playMove(desk.fen, from, to, promotion);
    if (!played) return;
    knock();
    const next: DeskState = {
      ...desk,
      fen: played.fen,
      history: [...desk.history, { san: played.san, from: played.from, to: played.to }],
    };
    const finished = naturalResult(next.rootFen, next.history);
    publish(finished ? endGame(next, finished.result, finished.reason) : next);
  }

  function newGame(swap = false) {
    const whiteSeat: Seat = swap ? (score.whiteSeat === 0 ? 1 : 0) : score.whiteSeat;
    publish({
      ...desk,
      fen: START_FEN,
      rootFen: START_FEN,
      history: [],
      marks: [],
      arrows: [],
      score: { ...score, whiteSeat, ended: null },
    });
  }

  function openReview(game?: (typeof score.games)[number]) {
    const whiteSeat = game?.whiteSeat ?? score.whiteSeat;
    const ended = game ?? score.ended;
    setReview({
      openedAt: desk.fen,
      target: {
        rootFen: game ? START_FEN : desk.rootFen,
        sans: game ? game.moves.split(" ") : desk.history.map((item) => item.san),
        white: names[whiteSeat],
        black: names[whiteSeat === 0 ? 1 : 0],
        result: ended
          ? `${ended.reason}, ${ended.result.replaceAll("1/2", "½")}.`
          : "Still being played.",
      },
    });
    window.scrollTo({ top: 0 });
  }

  function onSquare(square: string) {
    if (tool === "mark") {
      const marks = desk.marks.includes(square)
        ? desk.marks.filter((item) => item !== square)
        : [...desk.marks, square];
      publish({ ...desk, marks });
      return;
    }
    if (tool === "arrow") {
      if (!arrowFrom) {
        setArrowFrom(square);
        return;
      }
      if (arrowFrom === square) {
        setArrowFrom(null);
        return;
      }
      const exists = desk.arrows.some((arrow) => arrow.from === arrowFrom && arrow.to === square);
      const arrows: Arrow[] = exists
        ? desk.arrows.filter((arrow) => !(arrow.from === arrowFrom && arrow.to === square))
        : [...desk.arrows, { from: arrowFrom, to: square }].slice(-16);
      setArrowFrom(null);
      publish({ ...desk, arrows });
    }
  }

  function undo() {
    if (desk.history.length === 0) return;
    publish(undoStep(desk));
  }

  function loadLesson(id: string) {
    const lesson = LESSONS.find((item) => item.id === id);
    if (!lesson) return;
    if (desk.history.length > 0 && lessonArmed !== id) {
      setLessonArmed(id);
      return;
    }
    setLessonArmed(null);
    publish({
      ...desk,
      fen: lesson.fen,
      rootFen: lesson.fen,
      history: [],
      marks: [],
      arrows: [],
      score: { ...score, ended: null },
    });
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  const connected = voice.peers.filter((peer) => peer.connectionState === "connected");
  const failed =
    voice.peers.length > 0 && voice.peers.every((peer) => peer.connectionState === "failed");
  const remoteStreams = Object.values(voice.remotes);
  const moveRows: { n: number; white?: string; black?: string }[] = [];
  for (let i = 0; i < desk.history.length; i += 2) {
    moveRows.push({
      n: i / 2 + 1,
      white: desk.history[i]?.san,
      black: desk.history[i + 1]?.san,
    });
  }

  const shownNote = note ?? desk.note;

  return (
    <div className="min-h-screen bg-ink">
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-line bg-ink/95 px-3 py-2 backdrop-blur sm:px-5">
        <Link to="/" className="min-w-0">
          <p className="font-display text-xl leading-none text-ivory">King's Desk</p>
          <p className="mt-1 text-xs tracking-widest text-brass uppercase">{code}</p>
        </Link>
        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => (mic === "off" || mic === "denied" ? void enableMic() : toggleMute())}
            className={
              "inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-sm font-semibold " +
              (mic === "live" ? "bg-felt text-ivory" : "bg-brass text-ink")
            }
          >
            {mic === "live" ? <Mic className="size-4" /> : <MicOff className="size-4" />}
            {mic === "asking"
              ? "Asking…"
              : mic === "live"
                ? "Mute"
                : mic === "muted"
                  ? "Unmute"
                  : "Microphone"}
          </button>
          <button
            type="button"
            onClick={() => void copyLink()}
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-panel px-3 text-sm font-semibold text-ivory"
          >
            <Copy className="size-4" />
            {copied ? "Copied" : "Copy link"}
          </button>
        </div>
      </header>

      <main className="mx-auto grid w-full max-w-6xl gap-4 px-3 py-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:px-6">
        <section className="min-w-0">
          {review ? (
            <GameReview
              target={review.target}
              orientation={orientation}
              panelHost={panelHost}
              liveMoved={review.openedAt !== desk.fen}
              onClose={() => setReview(null)}
            />
          ) : (
            <>
              <Scoreboard
                desk={desk}
                names={names}
                turn={desk.fen.split(" ")[1] === "b" ? "b" : "w"}
                over={status.over}
                isCoach={role === "coach"}
                onEnd={(result: GameResult, reason) => publish(endGame(desk, result, reason))}
                onSwap={() => newGame(true)}
                onNext={() => newGame(true)}
                onReset={() =>
                  publish({
                    ...desk,
                    score: {
                      ...EMPTY_SCORE,
                      whiteSeat: score.whiteSeat,
                      ended: score.ended && { ...score.ended, counted: false },
                    },
                  })
                }
                onReview={() => openReview()}
              />
              <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
                <div>
                  <p
                    className={
                      "font-display text-2xl " +
                      (status.tone === "check" || status.tone === "over"
                        ? "text-alert"
                        : "text-ivory")
                    }
                    aria-live="polite"
                  >
                    {status.label}
                  </p>
                  <p className="text-sm text-muted">
                    {role === "coach" ? "You are teaching." : "You are the student."} Either of you
                    can play the side to move.
                  </p>
                </div>
                {desk.updatedBy ? (
                  <p className="text-xs text-muted">Last change by {desk.updatedBy}</p>
                ) : null}
              </div>
              {conflict ? (
                <p className="mb-3 rounded-lg border border-line bg-panel px-3 py-2 text-sm text-ivory">
                  The other person moved first. The board shows their version.
                </p>
              ) : null}
              {!online ? (
                <p className="mb-3 rounded-lg border border-alert/50 bg-panel px-3 py-2 text-sm text-ivory">
                  The classroom link dropped. Still trying.
                </p>
              ) : null}
              <div className="board-fit">
                <ChessBoard
                  fen={desk.fen}
                  orientation={orientation}
                  marks={desk.marks}
                  arrows={desk.arrows}
                  lastMove={lastMove}
                  tool={tool}
                  arrowFrom={arrowFrom}
                  canMove={!status.over && tool === "move"}
                  onMove={onMove}
                  onSquare={onSquare}
                />
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <ToolButton
                  active={tool === "move"}
                  onClick={() => {
                    setTool("move");
                    setArrowFrom(null);
                  }}
                  label="Move"
                  icon={
                    <span className="size-4">
                      <ChessPiece type="n" color="w" />
                    </span>
                  }
                />
                <ToolButton
                  active={tool === "mark"}
                  onClick={() => {
                    setTool("mark");
                    setArrowFrom(null);
                  }}
                  label="Mark"
                  icon={<Circle className="size-4" />}
                />
                <ToolButton
                  active={tool === "arrow"}
                  onClick={() => setTool("arrow")}
                  label="Arrow"
                  icon={<ArrowUpRight className="size-4" />}
                />
              </div>
              {tool === "arrow" ? (
                <p className="mt-2 text-sm text-muted">
                  Tap the square the arrow starts on, then the square it points to.
                </p>
              ) : null}
            </>
          )}
        </section>

        <aside className="flex min-w-0 flex-col gap-3">
          <div ref={setPanelHost} className="empty:hidden" />
          <section className="rounded-desk border border-line bg-panel p-4">
            <h2 className="font-display text-xl">Voice</h2>
            <p className="mt-1 text-sm text-muted">
              {mic === "denied"
                ? "The browser blocked the microphone. Allow it for this page, then try again."
                : mic === "live"
                  ? "Your microphone is on. They can hear you."
                  : mic === "muted"
                    ? "You are muted."
                    : "Turn the microphone on. Both of you use the same link."}
            </p>
            {mic !== "off" && mic !== "denied" ? (
              <button
                type="button"
                onClick={stopMic}
                className="mt-2 text-sm text-brass underline-offset-2 hover:underline"
              >
                Turn microphone off
              </button>
            ) : null}
            <div className="mt-3 space-y-2">
              {voice.peers.length === 0 ? (
                <p className="text-sm text-ivory">
                  {voice.joined ? "Waiting for them to open the link." : "Opening the classroom…"}
                </p>
              ) : (
                voice.peers.map((peer) => (
                  <p key={peer.id} className="flex items-center justify-between gap-2 text-sm">
                    <span className="truncate text-ivory">{peer.name || "Student"}</span>
                    <span className="text-muted">
                      {peer.connectionState === "connected"
                        ? voice.remotes[peer.id]
                          ? "Mic live"
                          : "Here"
                        : peer.connectionState === "failed"
                          ? "Voice blocked"
                          : "Connecting"}
                    </span>
                  </p>
                ))
              )}
            </div>
            {failed ? (
              <p className="mt-2 text-sm text-muted">
                Voice could not open a direct line between you. The board still stays in sync. Try
                the same Wi-Fi if you need to talk.
              </p>
            ) : null}
            {connected.length > 0 && remoteStreams.length === 0 && mic === "live" ? (
              <p className="mt-2 text-sm text-muted">
                You are connected. You will hear them when their microphone is on.
              </p>
            ) : null}
            {remoteStreams.map((stream, index) => (
              <RemoteAudio key={index} stream={stream} />
            ))}
          </section>

          {review ? null : (
            <>
              <section className="rounded-desk border border-line bg-panel p-4">
                <h2 className="font-display text-xl">Lesson</h2>
                <div className="mt-3 flex flex-wrap gap-2">
                  <IconButton label="Undo" onClick={undo} disabled={desk.history.length === 0}>
                    <Undo2 className="size-4" />
                  </IconButton>
                  <IconButton
                    label="Flip"
                    onClick={() =>
                      setOrientation((value) => (value === "white" ? "black" : "white"))
                    }
                  >
                    <FlipHorizontal2 className="size-4" />
                  </IconButton>
                  <IconButton
                    label="Clear marks"
                    onClick={() => publish({ ...desk, marks: [], arrows: [] })}
                    disabled={desk.marks.length === 0 && desk.arrows.length === 0}
                  >
                    <Circle className="size-4" />
                  </IconButton>
                  {role === "coach" ? (
                    <IconButton label="New game" onClick={() => newGame()}>
                      <RotateCcw className="size-4" />
                    </IconButton>
                  ) : null}
                </div>
                {role === "coach" ? (
                  <div className="mt-4">
                    <p className="text-xs tracking-widest text-muted uppercase">Positions</p>
                    <ul className="mt-2 space-y-1">
                      {LESSONS.map((lesson) => (
                        <li key={lesson.id}>
                          <button
                            type="button"
                            onClick={() => loadLesson(lesson.id)}
                            className="w-full rounded-lg px-2 py-2 text-left hover:bg-panel-2"
                          >
                            <span className="block text-sm font-semibold text-ivory">
                              {lessonArmed === lesson.id
                                ? `Replace the game with ${lesson.title}?`
                                : lesson.title}
                            </span>
                            <span className="block text-xs text-muted">{lesson.blurb}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                <label className="mt-4 block">
                  <span className="text-xs tracking-widest text-muted uppercase">
                    Note on the board
                  </span>
                  {role === "coach" ? (
                    <textarea
                      value={shownNote}
                      maxLength={280}
                      rows={3}
                      placeholder="Write what you want them to look at."
                      onChange={(event) => setNote(event.target.value)}
                      onBlur={() => {
                        if (note === null || note === desk.note) {
                          setNote(null);
                          return;
                        }
                        publish({ ...desk, note });
                        setNote(null);
                      }}
                      className="mt-2 w-full resize-none rounded-lg border border-line bg-ink px-3 py-2 text-sm text-ivory placeholder:text-muted"
                    />
                  ) : (
                    <p className="mt-2 text-sm text-ivory">{desk.note || "No note yet."}</p>
                  )}
                </label>
              </section>

              <section className="rounded-desk border border-line bg-panel p-4">
                <h2 className="font-display text-xl">Moves</h2>
                {moveRows.length === 0 ? (
                  <p className="mt-2 text-sm text-muted">No moves yet.</p>
                ) : (
                  <ol className="mt-2 max-h-64 space-y-1 overflow-auto text-sm tabular-nums">
                    {moveRows.map((row) => (
                      <li key={row.n} className="grid grid-cols-[2rem_1fr_1fr] gap-2">
                        <span className="text-muted">{row.n}.</span>
                        <span>{row.white}</span>
                        <span>{row.black}</span>
                      </li>
                    ))}
                  </ol>
                )}
                <p className="mt-3 break-all text-xs text-muted">{link}</p>
              </section>
              {score.games.length > 0 ? (
                <section className="rounded-desk border border-line bg-panel p-4">
                  <h2 className="font-display text-xl">Finished games</h2>
                  <ol className="mt-2 space-y-1 text-sm">
                    {score.games.map((game, i) => (
                      <li key={i} className="flex min-h-11 items-center gap-2">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate">
                            {names[game.whiteSeat]} – {names[game.whiteSeat === 0 ? 1 : 0]}
                          </span>
                          <span className="block text-xs text-muted">{game.reason}</span>
                        </span>
                        <span className="font-semibold tabular-nums">
                          {game.result.replaceAll("1/2", "½")}
                        </span>
                        {game.moves ? (
                          <button
                            type="button"
                            className="min-h-11 px-2 font-semibold text-brass"
                            onClick={() => openReview(game)}
                          >
                            Review
                          </button>
                        ) : null}
                      </li>
                    ))}
                  </ol>
                </section>
              ) : null}
            </>
          )}
        </aside>
      </main>
    </div>
  );
}

function ToolButton({
  active,
  onClick,
  label,
  icon,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  icon: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        "inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-sm font-semibold " +
        (active ? "bg-brass text-ink" : "border border-line bg-panel text-ivory")
      }
    >
      <span className="grid size-5 place-items-center">{icon}</span>
      {label}
    </button>
  );
}

function IconButton({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-panel-2 px-3 text-sm font-semibold text-ivory disabled:opacity-40"
    >
      {children}
      {label}
    </button>
  );
}
