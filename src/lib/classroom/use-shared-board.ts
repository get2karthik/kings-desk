import { useCallback, useEffect, useRef, useState } from "react";
import { previewApi } from "@/lib/preview-api";
import { EMPTY_DESK, type DeskState } from "@/lib/classroom/desk";

type ServerBody = { seq: number; payload: DeskState | null };

export function useSharedBoard(room: string, name: string) {
  const [desk, setDesk] = useState<DeskState>(EMPTY_DESK);
  const [seq, setSeq] = useState(0);
  const [online, setOnline] = useState(true);
  const [conflict, setConflict] = useState(false);
  const seqRef = useRef(0);
  const deskRef = useRef(desk);
  deskRef.current = desk;

  const applyRemote = useCallback((body: ServerBody) => {
    if (!body || typeof body.seq !== "number") return;
    if (body.seq <= seqRef.current) return;
    seqRef.current = body.seq;
    setSeq(body.seq);
    if (body.payload) setDesk(body.payload);
  }, []);

  const pull = useCallback(async () => {
    try {
      const res = await fetch(previewApi(`/api/board?room=${encodeURIComponent(room)}`));
      if (!res.ok) throw new Error(String(res.status));
      const body = (await res.json()) as ServerBody;
      setOnline(true);
      applyRemote(body);
    } catch {
      setOnline(false);
    }
  }, [applyRemote, room]);

  useEffect(() => {
    void pull();
    const timer = setInterval(() => void pull(), 700);
    return () => clearInterval(timer);
  }, [pull]);

  const commit = useCallback(
    async (next: DeskState): Promise<boolean> => {
      const stamped = { ...next, updatedBy: name };
      const expected = seqRef.current;
      setDesk(stamped);
      deskRef.current = stamped;
      setConflict(false);
      try {
        const res = await fetch(previewApi("/api/board"), {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ room, expected, payload: stamped }),
        });
        const body = (await res.json()) as ServerBody;
        setOnline(true);
        if (res.status === 409) {
          seqRef.current = body.seq ?? expected;
          setSeq(seqRef.current);
          if (body.payload) setDesk(body.payload);
          setConflict(true);
          return false;
        }
        if (!res.ok) throw new Error(String(res.status));
        seqRef.current = body.seq;
        setSeq(body.seq);
        return true;
      } catch {
        setOnline(false);
        return false;
      }
    },
    [name, room],
  );

  return { desk, seq, online, conflict, commit, clearConflict: () => setConflict(false) };
}
