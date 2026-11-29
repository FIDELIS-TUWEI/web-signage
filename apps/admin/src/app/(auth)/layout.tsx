import { MonitorPlay } from "lucide-react";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center justify-center gap-2 text-lg font-semibold">
          <MonitorPlay className="h-6 w-6 text-primary" aria-hidden />
          Signage CMS
        </div>
        <div className="rounded-xl border bg-card p-6 shadow-sm">{children}</div>
        <p className="mt-6 text-center text-xs text-muted-foreground">
          voco Nairobi Airport Suites · Argyle Grand Hotel
        </p>
      </div>
    </main>
  );
}
