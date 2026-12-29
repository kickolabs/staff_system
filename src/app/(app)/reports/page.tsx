import { AlertCircle, Download, Eye } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { buildTaskReport } from "@/lib/data/reports";
import { ReportDocument } from "@/components/reports/report-document";
import { PrintButton, ReportControls } from "@/components/reports/report-controls";
import { Button } from "@/components/ui/button";
import { ReportTabs } from "@/components/reports/report-tabs";
import { reportQuery } from "@/lib/reports";
import { todayIn } from "@/lib/format";

export const metadata = { title: "Reports" };

export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { isSuperAdmin } = await requireSession();
  const sp = await searchParams;
  const report = await buildTaskReport(sp);
  const { range, employee } = report;
  const qs = reportQuery(range, employee);
  const employees = isSuperAdmin ? report.directory.filter((d) => d.role === "employee").map((d) => ({ id: d.id, full_name: d.full_name })) : null;

  return (
    <div className="mx-auto max-w-[1400px] space-y-4">
      <ReportTabs active="tasks" />
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Task reports</h2>
          <p className="text-sm text-muted-foreground">
            {isSuperAdmin ? "Organisation-wide or per-employee task reports." : "Reports of the tasks assigned to you."}
          </p>
        </div>
        {!range.error && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" render={<a href={`/reports/export?${qs}`} />} nativeButton={false}>
              <Download /> Download CSV
            </Button>
            <Button variant="outline" render={<a href={`/print/reports?${qs}`} target="_blank" rel="noopener" />} nativeButton={false}>
              <Eye /> Print preview
            </Button>
            <PrintButton />
          </div>
        )}
      </div>

      <ReportControls
        period={range.period}
        date={range.period === "day" ? range.from : todayIn(report.timezone)}
        from={range.from}
        to={range.to}
        employee={isSuperAdmin ? employee : null}
        employees={employees}
        today={todayIn(report.timezone)}
      />

      {range.error ? (
        <p role="alert" className="flex items-center gap-2 rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          <AlertCircle className="size-4" /> {range.error}
        </p>
      ) : (
        <ReportDocument report={report} linkCounts />
      )}
    </div>
  );
}
