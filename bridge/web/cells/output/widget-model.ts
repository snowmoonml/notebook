// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-License-Identifier: Apache-2.0

import { isObject, type JsonObject } from "../../documents/ipynb";
import type { Slider, Widget } from "./types";

function validLabel(label: unknown): label is string {
  return typeof label === "string" && label.length > 0 && label.length <= 120;
}

export function readWidget({ comm_id: id, target_name: target, data }: JsonObject): Widget | undefined {
  if (typeof id !== "string" || !isObject(data) || !validLabel(data.label)) return;
  if (target === "snowmoon.slider" || target === "snowmoon.number") {
    const { label, min, max, step, value } = data;
    if (!validLabel(label) || typeof min !== "number" || typeof max !== "number" ||
        typeof step !== "number" || typeof value !== "number" ||
        ![min, max, step, value].every(Number.isFinite) || max <= min || step <= 0) return;
    return { kind: target === "snowmoon.slider" ? "slider" : "number", id, label, min, max, step, value, active: true };
  }
  if (target === "snowmoon.toggle") {
    if (typeof data.value !== "boolean") return;
    return { kind: "toggle", id, label: data.label, value: data.value, active: true };
  }
  if (target === "snowmoon.select") {
    const { options, value } = data;
    if (!Array.isArray(options) || options.length < 1 || options.length > 64 ||
        !options.every((option) => typeof option === "string" && option.length > 0 && option.length <= 120) ||
        new Set(options).size !== options.length || typeof value !== "string" || !options.includes(value)) return;
    return { kind: "select", id, label: data.label, options: options as string[], value, active: true };
  }
  if (target === "snowmoon.text") {
    if (typeof data.value !== "string" || data.value.length > 500) return;
    return { kind: "text", id, label: data.label, value: data.value, active: true };
  }
}

export function readSlider(payload: JsonObject): Slider | undefined {
  const widget = readWidget(payload);
  return widget?.kind === "slider" ? widget : undefined;
}
