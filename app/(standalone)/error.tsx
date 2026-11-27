"use client";

import { RouteError, type RouteErrorProps } from "@/app/_shared/primitives/RouteError";

export default function Error(props: RouteErrorProps) {
  return <RouteError {...props} label="standalone" />;
}
