import { useCallback, useEffect, useRef, useState } from "react";
import { P2PRoom, type PeerInfo } from "@/lib/multiplayer";

export function useVoiceRoom(room: string, name: string) {
  const [selfId] = useState(() => `p-${Math.random().toString(36).slice(2, 10)}`);
  const [peers, setPeers] = useState<PeerInfo[]>([]);
  const [joined, setJoined] = useState(false);
  const [remotes, setRemotes] = useState<Record<string, MediaStream>>({});
  const roomRef = useRef<P2PRoom | null>(null);

  useEffect(() => {
    const p2p = new P2PRoom({
      room,
      selfId,
      name,
      onPeersChanged: setPeers,
      onConnected: () => setJoined(true),
      onRemoteStream: (id, stream) => {
        setRemotes((prev) => {
          const next = { ...prev };
          if (stream) next[id] = stream;
          else delete next[id];
          return next;
        });
      },
    });
    roomRef.current = p2p;
    void p2p.join();
    return () => {
      roomRef.current = null;
      p2p.close();
    };
  }, [name, room, selfId]);

  const setMic = useCallback((stream: MediaStream | null) => {
    roomRef.current?.setMic(stream);
  }, []);

  return { selfId, peers, joined, remotes, setMic };
}
