// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-License-Identifier: Apache-2.0

import { OutputView } from "./output/OutputView";
import { WidgetOutput } from "./output/WidgetOutput";
import type { OutputItem, WidgetCommit } from "./output/types";

export type {
  OutputItem,
  Slider,
  SliderWidget,
  Widget,
  WidgetValue,
} from "./output/types";
export { readSlider, readWidget } from "./output/widget-model";

export function CellOutput({ items, disabled, onCommit }: {
  items: readonly OutputItem[];
  disabled: boolean;
  onCommit: WidgetCommit;
}) {
  return (
    <div className="output" aria-live="polite">
      {items.map((item, index) => "widget" in item
        ? <WidgetOutput key={item.widget.id} widget={item.widget} disabled={disabled} onCommit={onCommit} />
        : <OutputView key={index} entry={item.entry} />)}
    </div>
  );
}
