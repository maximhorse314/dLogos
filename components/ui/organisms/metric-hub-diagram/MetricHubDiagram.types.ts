export interface MetricNode {
  label: string;
  value: number | string;
  position: "top-right" | "right" | "bottom-right" | "bottom-left";
}

export interface MetricHubDiagramProps {
  topic: string;
  metrics: MetricNode[];
  className?: string;
}

