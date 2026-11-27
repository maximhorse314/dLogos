"use client";

import React from "react";
import { SpinMini } from "@/prototypes/spin/components/SpinMini";
import s from "./play.module.css";

/**
 * A page's own Spin, on the page's own card surface: the page's side held, the other side spinning. It stands on its
 * own; the page's Kairon is a separate section an admin can move or hide apart from it.
 */
export function PageSpin(props: React.ComponentProps<typeof SpinMini>) {
  return (
    <div className={s.slab} data-page-spin>
      <SpinMini {...props} className={`rounded-[24px] ${props.className ?? ""}`} />
    </div>
  );
}
