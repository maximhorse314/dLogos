import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCents } from "@/lib/pledging/shared";
import { useAdminPledgeMetrics } from "@/legacy/to-port/components/admin/metrics/useMetrics";

export function PledgeCards() {
  const { metrics, error, isLoading } = useAdminPledgeMetrics();

  return (
    <section aria-labelledby="pledge-metrics-heading" className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="pledge-metrics-heading" className="text-xl font-semibold">
          Pledging
        </h3>
        <span className="text-sm text-muted-foreground">All time</span>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
          {[0, 1].map((index) => (
            <Card key={index} className="border-2">
              <CardContent className="flex flex-col items-center px-4 py-6">
                <Skeleton className="mb-2 h-12 w-28" />
                <Skeleton className="h-4 w-24" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : error ? (
        <div role="alert" className="text-red-500">
          {error instanceof Error ? error.message : "Failed to load pledge metrics"}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
          <Card className="border-2">
            <CardContent className="flex flex-col items-center px-4 py-6">
              <div className="text-5xl font-bold">
                {formatCents(metrics?.totalAmountCents ?? 0)}
              </div>
              <div className="mt-2 text-center text-sm text-muted-foreground">
                Pledged total
              </div>
            </CardContent>
          </Card>

          <Card className="border-2">
            <CardContent className="flex flex-col items-center px-4 py-6">
              <div className="text-5xl font-bold">
                {(metrics?.totalPledges ?? 0).toLocaleString()}
              </div>
              <div className="mt-2 text-center text-sm text-muted-foreground">
                Pledges
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      <p className="text-sm text-muted-foreground">
        Countable pledges only. Privacy choices affect names, never these totals.
      </p>
    </section>
  );
}
