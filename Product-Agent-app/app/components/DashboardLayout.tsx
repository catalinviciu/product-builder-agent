"use client";

import { useEffect, useCallback } from "react";
import { SectionNav } from "./SectionNav";
import { EntityView } from "./EntityView";
import { MetricTreeView } from "./MetricTreeView";
import { SettingsView } from "./SettingsView";
import { PersonaSlideOver } from "./PersonaSlideOver";
import { StoryDetailSlideOver } from "./StoryDetailSlideOver";
import { AccountMenu } from "./AccountMenu";
import { useAppStore } from "@/app/lib/store";
import { usePageScroll } from "@/app/lib/hooks/usePageScroll";
import { Menu, ChevronLeft, ChevronRight, X } from "lucide-react";
import { cn } from "@/app/lib/utils";
import { initIfConsented } from "@/app/lib/analytics";
import { startAnalyticsSubscribers } from "@/app/lib/analytics-subscribers";
import { ConsentBanner } from "./ConsentBanner";
import { Toaster } from "@/components/ui/toast";

function useIsMobile() {
  // Only used for imperative checks (auto-close on nav).
  // Layout itself is driven by CSS breakpoints.
  const check = useCallback(() => typeof window !== "undefined" && window.innerWidth < 768, []);
  return check;
}

const MERGE_CHECK_MS = 30_000;
/** A little over 5 minutes, so the last check at 5 minutes still runs. */
const MERGE_WAIT_MS = 5 * 60_000 + 5_000;

export function DashboardLayout() {
  const hydrate = useAppStore((s) => s.hydrate);
  const startPolling = useAppStore((s) => s.startPolling);
  const stopPolling = useAppStore((s) => s.stopPolling);
  const isHydrated = useAppStore((s) => s.isHydrated);
  const sidebarOpen = useAppStore((s) => s.sidebarOpen);
  const toggleSidebar = useAppStore((s) => s.toggleSidebar);
  const setSidebarOpen = useAppStore((s) => s.setSidebarOpen);
  const currentEntityId = useAppStore((s) => s.currentEntityId);
  const viewMode = useAppStore((s) => s.viewMode);
  const settingsOpen = useAppStore((s) => s.settingsOpen);
  const hasProductLine = useAppStore(
    (s) => Boolean(s.productLines[s.currentProductLineId] ?? Object.values(s.productLines)[0])
  );
  const isDataFileDamaged = useAppStore((s) => s.isDataFileDamaged);
  const isMobile = useIsMobile();
  const { pageRef, onScroll } = usePageScroll();
  const openLinkedId = useAppStore((s) => (s.isHydrated && s.sharing[s.currentProductLineId] ? s.currentProductLineId : null));
  const checkForNewer = useAppStore((s) => s.checkForNewer);

  useEffect(() => {
    if (!openLinkedId) return;
    let timer: ReturnType<typeof setInterval>;
    // The merge can finish while the person is already back on the page
    const keepChecking = () => {
      clearInterval(timer);
      const end = Date.now() + MERGE_WAIT_MS;
      timer = setInterval(() => {
        if (Date.now() > end) clearInterval(timer);
        else if (document.visibilityState === "visible") void checkForNewer(openLinkedId, "wait");
      }, MERGE_CHECK_MS);
    };
    void checkForNewer(openLinkedId);
    keepChecking();
    // The person can have merged the request in another tab or window
    const onReturn = () => {
      if (document.visibilityState !== "visible") return;
      void checkForNewer(openLinkedId, "return");
      keepChecking();
    };
    window.addEventListener("focus", onReturn);
    document.addEventListener("visibilitychange", onReturn);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", onReturn);
      document.removeEventListener("visibilitychange", onReturn);
    };
  }, [openLinkedId, checkForNewer]);

  useEffect(() => {
    hydrate().then(() => {
      startPolling();
      initIfConsented();
      startAnalyticsSubscribers();
    });
    return () => stopPolling();
  }, [hydrate, startPolling, stopPolling]);

  // Auto-close sidebar on mobile when navigating
  useEffect(() => {
    if (isMobile()) {
      setSidebarOpen(false);
    }
  }, [currentEntityId, viewMode, isMobile, setSidebarOpen]);

  if (!isHydrated) {
    return (
      <div className="h-screen flex items-center justify-center bg-background">
        <p className="text-muted-foreground text-sm animate-pulse">Loading…</p>
      </div>
    );
  }

  if (!hasProductLine && isDataFileDamaged) {
    return (
      <div className="h-screen flex items-center justify-center bg-background px-6">
        <div className="max-w-md space-y-3 text-sm text-muted-foreground [&_code]:font-mono [&_code]:text-xs [&_code]:text-foreground">
          <p className="text-foreground font-medium">Your data file is damaged</p>
          <p>
            Product Agent can&apos;t read <code>data/store.json</code>, so it left the file as it is. Your latest
            backups are in <code>data/.backups</code>. Both are inside the <code>Product-Agent-app</code> folder.
          </p>
          <p>To go back to a backup:</p>
          <ol className="list-decimal pl-5 space-y-1">
            <li>Rename <code>store.json</code>, so you keep it.</li>
            <li>Copy the newest backup into <code>data</code> and name it <code>store.json</code>.</li>
            <li>Refresh this page.</li>
          </ol>
        </div>
      </div>
    );
  }

  // Hydrated but no product line resolved (empty/failed-to-load store). Render a
  // calm fallback instead of letting product-line consumers crash on undefined.
  if (!hasProductLine) {
    return (
      <div className="h-screen flex items-center justify-center bg-background px-6">
        <div className="max-w-sm text-center space-y-2">
          <p className="text-foreground text-sm font-medium">No product data loaded</p>
          <p className="text-muted-foreground text-sm">
            No product lines were found. Your data may have failed to load — try refreshing the
            page.
          </p>
        </div>
      </div>
    );
  }

  // Settings is a full-screen takeover: its own left nav sits where the app
  // sidebar would be, and nothing of the dashboard shell renders behind it.
  if (settingsOpen) {
    return (
      <div className="h-screen overflow-hidden bg-background">
        <SettingsView />
        <Toaster />
      </div>
    );
  }

  return (
    <div className="h-screen flex flex-col overflow-hidden bg-background">
      <div className="flex flex-1 overflow-hidden relative">

        {/* ── Mobile: hamburger button (visible < md, only when sidebar closed) ── */}
        {!sidebarOpen && (
          <button
            onClick={toggleSidebar}
            aria-label="Show sidebar"
            className="cursor-pointer md:hidden fixed top-3 left-3 z-50 p-2 rounded-lg bg-popover border border-border-default text-muted-foreground hover:text-foreground transition-colors"
          >
            <Menu size={18} />
          </button>
        )}

        {/* ── Mobile: backdrop overlay ── */}
        {sidebarOpen && (
          <div
            onClick={() => setSidebarOpen(false)}
            className="md:hidden fixed inset-0 bg-overlay z-30"
          />
        )}

        {/* ── Sidebar ── */}
        {/* Desktop: inline with transition. Mobile: fixed overlay. */}
        <div
          className={cn(
            // Base
            "shrink-0 border-r border-border overflow-y-auto bg-background transition-all duration-300",
            // Mobile: fixed overlay
            "fixed inset-y-0 left-0 z-40 md:relative md:inset-auto",
            // Width
            sidebarOpen ? "w-72" : "w-0",
            // Hide content when collapsed
            !sidebarOpen && "overflow-hidden"
          )}
        >
          {/* Mobile close button */}
          <div className="md:hidden flex justify-end p-2">
            <button
              onClick={() => setSidebarOpen(false)}
              aria-label="Hide sidebar"
              className="cursor-pointer p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-surface-hover transition-colors"
            >
              <X size={16} />
            </button>
          </div>
          <SectionNav />
        </div>

        {/* ── Main content ── */}
        <main ref={pageRef} onScroll={onScroll} className={cn("flex-1 overflow-y-auto transition-[padding] duration-300", !sidebarOpen && "md:pl-10")}>
          {/* Desktop: toggle button (visible >= md) */}
          <button
            onClick={toggleSidebar}
            aria-label={sidebarOpen ? "Hide sidebar" : "Show sidebar"}
            title={sidebarOpen ? "Hide sidebar" : "Show sidebar"}
            className={cn(
              "cursor-pointer hidden md:flex items-center justify-center",
              "absolute top-3 z-20 p-1.5 rounded-lg",
              "bg-popover border border-border-default text-muted-foreground hover:text-foreground transition-all duration-300",
              sidebarOpen ? "left-[282px]" : "left-3"
            )}
          >
            {sidebarOpen ? <ChevronLeft size={14} /> : <ChevronRight size={14} />}
          </button>
          <AccountMenu />
          {viewMode === "metric-tree" ? <MetricTreeView /> : <EntityView />}
        </main>

        <PersonaSlideOver />
        <StoryDetailSlideOver />
        <ConsentBanner />
        <Toaster />
      </div>
    </div>
  );
}
