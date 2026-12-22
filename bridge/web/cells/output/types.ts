// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-License-Identifier: Apache-2.0

import type { JsonObject } from "../../documents/ipynb";

export type WidgetBase = { id: string; label: string; active: boolean };
export type SliderWidget = WidgetBase & { kind: "slider"; min: number; max: number; step: number; value: number };
export type NumberWidget = WidgetBase & { kind: "number"; min: number; max: number; step: number; value: number };
export type ToggleWidget = WidgetBase & { kind: "toggle"; value: boolean };
export type SelectWidget = WidgetBase & { kind: "select"; options: string[]; value: string };
export type TextWidget = WidgetBase & { kind: "text"; value: string };
export type Widget = SliderWidget | NumberWidget | ToggleWidget | SelectWidget | TextWidget;
export type Slider = SliderWidget;
export type WidgetValue = string | number | boolean;
export type OutputItem = { entry: JsonObject } | { widget: Widget };
export type WidgetCommit = (id: string, value: WidgetValue) => Promise<void>;
