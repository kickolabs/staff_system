import { requireSession } from "@/lib/auth";
import { buildTaskReport } from "@/lib/data/reports";
import { ReportDocument } from "@/components/reports/report-document";
import { PrintButton } from "@/components/reports/report-controls";
import { CloseButton } from "./close-button";

export const metadata = { title: "Print preview – Task report" };
export const dynamic = "force-dynamic";

/**
 * Print preview: the report alone on a white page (no app navigation).
 * "Print" opens the browser dialog, where "Save as PDF" is also available.
 * Protected like the rest of the app (middleware + requireSession).
 */
export default async function PrintReportPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireSession();
  const report = await buildTaskReport(await searchParams);

  return (
    <div className="min-h-dvh bg-[#f2f3f5] py-6 print:bg-white print:py-0">
      <div className="no-print mx-auto mb-4 flex max-w-[1100px] items-center justify-between gap-3 px-4">
        <p className="text-sm text-muted-foreground">Print preview · use “Save as PDF” in the print dialog for a PDF copy.</p>
        <div className="flex gap-2">
          <CloseButton />
          <PrintButton label="Print / Save as PDF" />
        </div>
      </div>
      <main className="mx-auto max-w-[1100px] px-4 print:max-w-none print:px-0">
        {report.range.error ? <p className="rounded-xl bg-white p-6 text-sm text-destructive">{report.range.error}</p> : <ReportDocument report={report} />}
      </main>
    </div>
  );
}
