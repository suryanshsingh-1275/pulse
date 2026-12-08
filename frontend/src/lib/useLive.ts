import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { getSocket } from "./socket";
import { useToast } from "./toast";
import type { AlertEvent, LiveEvent } from "./types";

export type SocketStatus = "connected" | "connecting" | "disconnected";

/** Subscribes to the selected app's socket room. On new telemetry it invalidates that app's queries (throttled). */
export function useLive(appId?: string) {
  const qc = useQueryClient();
  const { notify } = useToast();
  const [last, setLast] = useState<LiveEvent | null>(null);
  const [status, setStatus] = useState<SocketStatus>("connecting");

  useEffect(() => {
    if (!appId) {
      setStatus("disconnected");
      setLast(null);
      return;
    }

    const socket = getSocket();
    setStatus(socket.connected ? "connected" : "connecting");

    const subscribe = () => {
      setStatus("connected");
      socket.emit("subscribe", appId);
    };
    const onDisconnect = () => setStatus("disconnected");
    const onConnectError = () => setStatus("disconnected");

    if (socket.connected) subscribe();
    socket.on("connect", subscribe);
    socket.on("disconnect", onDisconnect);
    socket.on("connect_error", onConnectError);

    let timer: number | undefined;
    const refresh = () => {
      if (timer) return;
      timer = window.setTimeout(() => {
        timer = undefined;
        qc.invalidateQueries({ queryKey: ["app", appId] });
      }, 1500);
    };

    const onTelemetry = (e: LiveEvent) => {
      setLast(e);
      refresh();
    };

    const onAlert = (e: AlertEvent) => {
      refresh();
      notify({
        title: e.state === "firing" ? `Alert firing: ${e.ruleName}` : `Alert resolved: ${e.ruleName}`,
        message: e.message,
        tone: e.state === "firing" ? "bad" : "good",
      });
    };

    socket.on("telemetry", onTelemetry);
    socket.on("alert", onAlert);

    return () => {
      socket.emit("unsubscribe", appId);
      socket.off("connect", subscribe);
      socket.off("disconnect", onDisconnect);
      socket.off("connect_error", onConnectError);
      socket.off("telemetry", onTelemetry);
      socket.off("alert", onAlert);
      if (timer) clearTimeout(timer);
      setLast(null);
    };
  }, [appId, qc, notify]);

  return { last, status };
}
