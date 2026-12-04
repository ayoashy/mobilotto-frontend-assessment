import { AppHeader, BottomNav, OfflineBanner } from "@/components/app-chrome";
import { AuthGate } from "@/components/auth-gate";

// Shell for the signed-in screens (Play, History): header, offline banner,
// bottom tabs. Mobile-first: one column, max 28rem wide, fine at 360px.
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-dvh flex-col">
      <div className="mx-auto w-full max-w-md flex-1 px-4 pb-6">
        <AppHeader />
        <OfflineBanner />
        <main>
          <AuthGate>{children}</AuthGate>
        </main>
      </div>
      <BottomNav />
    </div>
  );
}
