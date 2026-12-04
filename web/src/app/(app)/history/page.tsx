import { HistoryList } from "@/components/history/history-list";

// The session lives in the browser (localStorage), so on the server the auth
// gate renders a skeleton instead of this page; the real screen appears once the
// client knows who is signed in. That block is deliberate, so this page opts out
// of instant-navigation validation (see Next docs: route-segment-config/instant).
export const instant = false;

export default function HistoryPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-extrabold text-ink">Your plays</h1>
      <HistoryList />
    </div>
  );
}
