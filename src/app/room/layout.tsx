import { RoomSessionProvider } from "@/components/live/RoomSessionProvider";

export default function RoomLayout({ children }: { children: React.ReactNode }) {
  return <RoomSessionProvider>{children}</RoomSessionProvider>;
}
