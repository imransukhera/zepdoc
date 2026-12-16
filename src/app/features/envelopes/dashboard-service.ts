import { graphqlRequest } from "@/core/graphql-client";
import type { EnvelopeStatus } from "@/types/api";

export interface OverviewMetrics {
  total: number;
  issued: number;
  completed: number;
  templateCount: number;
  durationSamples: number;
  averageCompletionHours: number | null;
  statuses: { status: EnvelopeStatus; count: number }[];
  days: { day: string; created: number; sent: number; completed: number }[];
}
export interface OverviewRange { from: string; through: string }

export async function getOverview(range: OverviewRange, signal: AbortSignal) {
  const result = await graphqlRequest<{ myEnvelopeDashboard: OverviewMetrics }>(
    `query MyEnvelopeDashboard($range: EnvelopeDashboardRange!) {
      myEnvelopeDashboard(range: $range) {
        total issued completed templateCount durationSamples averageCompletionHours
        statuses { status count }
        days { day created sent completed }
      }
    }`, { variables: { range }, signal, operationName: "MyEnvelopeDashboard" });
  return result.myEnvelopeDashboard;
}

