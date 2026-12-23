"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { FloatingMiniPlayer } from "@/components/live/FloatingMiniPlayer";
import { canPinRoom, isSameRoomPath, type RoomDetail } from "@/lib/roomTypes";

type RoomSessionContextValue = {
  pipEnabled: boolean;
  setPipEnabled: (enabled: boolean) => void;
  pipRoom: RoomDetail | null;
  rememberRoom: (room: RoomDetail) => void;
  clearMiniPlayer: () => void;
};

const RoomSessionContext = React.createContext<RoomSessionContextValue | null>(null);

export function useRoomSession(): RoomSessionContextValue {
  const context = React.useContext(RoomSessionContext);
  if (!context) {
    throw new Error("useRoomSession must be used within RoomSessionProvider");
  }
  return context;
}

export function RoomSessionProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [pipEnabled, setPipEnabledState] = React.useState(true);
  const [pipRoom, setPipRoom] = React.useState<RoomDetail | null>(null);

  const setPipEnabled = React.useCallback((enabled: boolean) => {
    setPipEnabledState(enabled);
    if (!enabled) setPipRoom(null);
  }, []);

  const rememberRoom = React.useCallback((room: RoomDetail) => {
    setPipRoom(canPinRoom(room) ? room : null);
  }, []);

  const clearMiniPlayer = React.useCallback(() => {
    setPipRoom(null);
  }, []);

  React.useEffect(() => {
    setPipRoom((current) =>
      current && isSameRoomPath(pathname, current.href) ? null : current
    );
  }, [pathname]);

  const value = React.useMemo<RoomSessionContextValue>(
    () => ({
      pipEnabled,
      setPipEnabled,
      pipRoom,
      rememberRoom,
      clearMiniPlayer,
    }),
    [clearMiniPlayer, pipEnabled, pipRoom, rememberRoom, setPipEnabled]
  );

  const showMiniPlayer = Boolean(
    pipRoom && !isSameRoomPath(pathname, pipRoom.href)
  );

  return (
    <RoomSessionContext.Provider value={value}>
      {children}
      {showMiniPlayer && pipRoom ? (
        <FloatingMiniPlayer room={pipRoom} onClose={clearMiniPlayer} />
      ) : null}
    </RoomSessionContext.Provider>
  );
}
