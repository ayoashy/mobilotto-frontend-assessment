import { PlayPanel } from "@/components/play/play-panel";
import { WalletCard } from "@/components/play/wallet-card";

// The session lives in the browser (localStorage), so on the server the auth
// gate renders a skeleton instead of this page; the real screen appears once the
// client knows who is signed in. That block is deliberate, so this page opts out
// of instant-navigation validation (see Next docs: route-segment-config/instant).
export const instant = false;

export default function PlayPage() {
  return (
    <div className="space-y-5">
      <h1 className="sr-only">Lucky Box</h1>
      <WalletCard />
      <PlayPanel />
    </div>
  );
}
