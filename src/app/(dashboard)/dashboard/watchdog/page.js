import WatchdogPageClient from "./WatchdogPageClient";

export const metadata = {
  title: "Giám sát AI · 9Router",
  description: "Hệ thống AI Watchdog giám sát 4 lớp log, request, provider và sidecar của 9Router bằng AIStudio2API.",
};

export default function WatchdogPage() {
  return <WatchdogPageClient />;
}
