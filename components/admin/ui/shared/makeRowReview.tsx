'use client';

// components/admin/manage/reviews/makeRowReview.tsx
//
// Factory for the common review shape: a RowListEditor whose standard wiring
// (items / onChange / disabled / hideInternalAdd / emptyMessage / onAddRow /
// addLabel) is threaded straight from ReviewProps the same way in every list
// review. Pass just the per-section bits — `newRow` and `renderRow` — and the
// factory owns the boilerplate. Reviews with bespoke chrome (single-item
// payloads, nested rows) keep their own implementation.

import React from 'react';
import { RowListEditor } from './RowListEditor';
import type { ReviewProps } from '@/components/admin/manage/types';

export type RowReviewConfig<TRow> = {
  /** Factory for a fresh row when the admin clicks Add. */
  newRow: (props: ReviewProps<TRow>) => TRow;
  /** Empty-state copy; overridable per-call via `props.emptyMessage`. */
  defaultEmptyMessage: string;
  /** Add-button label; overridable per-call via `props.addRowLabel`. */
  defaultAddLabel: string;
  /** Opt into RowListEditor's up/down reorder controls (e.g. embedded media). */
  showOrderControls?: boolean;
  /** Shown in React devtools for the generated component. */
  displayName?: string;
  /**
   * Render a single row's editable body (everything except the row's
   * up/down/delete controls). `onChange` replaces the row; `ctx.props` exposes
   * the full ReviewProps for sections that read extra options (e.g. showTitle).
   */
  renderRow: (
    row: TRow,
    onChange: (next: TRow) => void,
    ctx: { disabled?: boolean; props: ReviewProps<TRow> },
  ) => React.ReactNode;
};

export function makeRowReview<TRow>(config: RowReviewConfig<TRow>) {
  function RowReview(props: ReviewProps<TRow>) {
    return (
      <RowListEditor<TRow>
        items={props.items}
        onChange={props.onChange}
        disabled={props.disabled}
        hideInternalAdd={props.hideInternalAdd}
        rowSchema={props.rowSchema}
        showOrderControls={config.showOrderControls}
        emptyMessage={props.emptyMessage ?? config.defaultEmptyMessage}
        onAddRow={() => config.newRow(props)}
        addLabel={props.addRowLabel ?? config.defaultAddLabel}
        renderRow={(row, _idx, onItemChange) =>
          config.renderRow(row, onItemChange, { disabled: props.disabled, props })
        }
      />
    );
  }
  RowReview.displayName = config.displayName ?? 'RowReview';
  return RowReview;
}
