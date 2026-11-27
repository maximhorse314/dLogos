"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type RefAttributes } from "react";
import { whenNear } from "@/app/_shared/sections/siteFooter/islands/whenNear";
import { FIELD_NODE_KEYS } from "../../../links/_components/field/nodeColors";
import type { MarketRole } from "../../_lib/content";
import { PICK_PAUSE_MS, ROTATE_MS, nodeIndex, roleForNode } from "../../_lib/marketField";
import type { MarketFieldHandle, MarketFieldProps } from "./MarketField";
import { MarketStageView } from "../MarketStageView";

type FieldComponent = ComponentType<MarketFieldProps & RefAttributes<MarketFieldHandle>>;

const loadField = () => import("./MarketField").then((m) => m.MarketField as FieldComponent);

/**
 * `MarketStageView`, live: the orb field (a separate chunk, fetched once the
 * section is within 900px of the viewport) and the turning caption. Loaded late
 * by `LazyMarketStage` (`lazy.tsx`); until then the server's first role (fans)
 * is on screen, so the roles and every caption are in the HTML.
 *
 * The caption turns every ROTATE_MS while the stage is on screen and the reader
 * is not pointing at it; choosing a role (a chip, or hovering, focusing or
 * tapping an orb) shows it and holds the turn for PICK_PAUSE_MS. The chosen
 * role's orb speaks louder. Reduced motion: nothing turns on its own.
 */
export function MarketStage({
  roles,
  fieldLabel,
  rolesLabel,
  hitHint,
}: {
  roles: readonly MarketRole[];
  fieldLabel: string;
  rolesLabel: string;
  hitHint: string;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<MarketFieldHandle>(null);
  const [Field, setField] = useState<FieldComponent | null>(null);
  const [active, setActive] = useState(0);
  const pointing = useRef(false);
  const holdUntil = useRef(0);

  // The orbs' labels, in the engine's node order.
  const labels = useMemo(
    () => FIELD_NODE_KEYS.map((key) => roles.find((role) => role.node === key)?.name ?? key),
    [roles],
  );

  useEffect(() => {
    let live = true;
    const stop = whenNear(stageRef.current, () => {
      void loadField().then((C) => {
        if (live) setField(() => C);
      });
    });
    return () => {
      live = false;
      stop();
    };
  }, []);

  // The chosen role's orb speaks louder (once the field has loaded, and on every change).
  useEffect(() => {
    const role = roles[active];
    if (role) fieldRef.current?.glow(nodeIndex(role.node));
  }, [active, roles, Field]);

  // The idle turn.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || roles.length < 2) return undefined;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
    let onScreen = false;
    const io =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver(([entry]) => {
            onScreen = entry?.isIntersecting ?? false;
          }, { threshold: 0.25 });
    io?.observe(stage);
    const id = window.setInterval(() => {
      if (!onScreen || document.hidden || pointing.current || Date.now() < holdUntil.current) return;
      setActive((a) => (a + 1) % roles.length);
    }, ROTATE_MS);
    return () => {
      io?.disconnect();
      window.clearInterval(id);
    };
  }, [roles.length]);

  const choose = useCallback((index: number) => {
    if (index < 0) return;
    holdUntil.current = Date.now() + PICK_PAUSE_MS;
    setActive(index);
  }, []);

  const onOrbHover = useCallback(
    (i: number | null) => {
      if (i === null) {
        holdUntil.current = Date.now() + PICK_PAUSE_MS;
        return;
      }
      choose(roleForNode(roles, i));
    },
    [choose, roles],
  );

  return (
    <MarketStageView
      roles={roles}
      fieldLabel={fieldLabel}
      rolesLabel={rolesLabel}
      active={active}
      field={Field ? <Field ref={fieldRef} labels={labels} hitHint={hitHint} onHover={onOrbHover} /> : null}
      onChoose={choose}
      stageRef={stageRef}
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") pointing.current = true;
      }}
      onPointerLeave={() => {
        pointing.current = false;
      }}
    />
  );
}
