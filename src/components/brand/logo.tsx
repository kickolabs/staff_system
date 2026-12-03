import { cn } from "@/lib/utils";

type LogoProps = {
  collapsed?: boolean;
  className?: string;
};

/** MG-OCC wordmark with the pink→orange brand mark. */
export function Logo({ collapsed = false, className }: LogoProps) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <div
        aria-hidden
        className="bg-brand-gradient flex size-9 shrink-0 items-center justify-center rounded-xl text-sm font-semibold tracking-tight text-white shadow-soft"
      >
        MG
      </div>
      {!collapsed && (
        <div className="leading-tight">
          <p className="text-brand-gradient text-base font-semibold tracking-tight">MG-OCC</p>
          <p className="text-[11px] text-muted-foreground">Operations Control Centre</p>
        </div>
      )}
    </div>
  );
}
