import { Logo, ThemeToggle } from "@/components/app-chrome";
import { SignInForm } from "@/components/sign-in/sign-in-form";

export default function SignInPage() {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-4">
      <header className="flex items-center justify-between py-4">
        <Logo />
        <ThemeToggle />
      </header>
      <main className="flex-1 pt-6">
        <h1 className="text-2xl font-extrabold text-ink">Sign in</h1>
        <p className="mb-6 mt-1 text-sm text-ink-muted">Play Lucky Box from your Mobilotto wallet.</p>
        <SignInForm />
      </main>
    </div>
  );
}
