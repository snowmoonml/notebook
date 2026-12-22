// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-License-Identifier: Apache-2.0

const allowed = new Set([
  "a", "abbr", "b", "br", "caption", "code", "col", "colgroup", "dd", "del", "details", "div", "dl", "dt",
  "em", "figcaption", "figure", "h1", "h2", "h3", "h4", "h5", "h6", "hr", "i", "ins", "kbd", "li", "mark",
  "ol", "p", "pre", "s", "samp", "small", "span", "strong", "sub", "summary", "sup", "table", "tbody", "td",
  "tfoot", "th", "thead", "tr", "u", "ul", "var", "wbr",
]);
const voidTags = new Set(["br", "col", "hr", "wbr"]);
const removed = new Set([
  "script", "style", "iframe", "object", "embed", "applet", "form", "input", "button", "select", "textarea",
  "option", "optgroup", "link", "meta", "base", "svg", "math", "canvas", "audio", "video", "source", "track",
  "template", "noscript", "frame", "frameset",
]);

function escapeText(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function escapeAttribute(text: string): string {
  return escapeText(text).replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

function safeHref(value: string): string | undefined {
  const href = value.trim();
  if (!href) return;
  const lower = href.toLowerCase();
  if (lower.startsWith("javascript:") || lower.startsWith("data:") || lower.startsWith("vbscript:")) return;
  if (/^(https?:|mailto:|#|\/|\.\/|\.\.\/)/i.test(href)) return href;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(href)) return href;
}

function attributes(tag: string, element: Element): string {
  const parts: string[] = [];
  const add = (name: string, value: string | null, allowedValue = true) => {
    if (value !== null && allowedValue) parts.push(`${name}="${escapeAttribute(value)}"`);
  };
  add("title", element.getAttribute("title"));
  add("lang", element.getAttribute("lang"));
  add("dir", element.getAttribute("dir"), /^(ltr|rtl|auto)$/i.test(element.getAttribute("dir") ?? ""));
  if (tag === "a") {
    const href = safeHref(element.getAttribute("href") ?? "");
    if (href !== undefined) {
      parts.push(`href="${escapeAttribute(href)}"`);
      parts.push('target="_blank"', 'rel="noopener noreferrer"');
    }
  }
  if (tag === "td" || tag === "th") {
    for (const name of ["colspan", "rowspan"]) {
      const value = element.getAttribute(name);
      if (value && /^\d{1,3}$/.test(value) && Number(value) > 0) parts.push(`${name}="${value}"`);
    }
    add("scope", element.getAttribute("scope"), /^(row|col|rowgroup|colgroup)$/i.test(element.getAttribute("scope") ?? ""));
  }
  if (tag === "ol" || tag === "li") {
    const name = tag === "ol" ? "start" : "value";
    const value = element.getAttribute(name);
    if (value && /^-?\d{1,9}$/.test(value)) parts.push(`${name}="${value}"`);
  }
  if (tag === "details" && element.hasAttribute("open")) parts.push("open");
  return parts.length ? " " + parts.join(" ") : "";
}

function walk(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return escapeText(node.textContent ?? "");
  if (node.nodeType !== Node.ELEMENT_NODE) return "";
  const element = node as Element;
  const tag = element.tagName.toLowerCase();
  if (removed.has(tag)) return "";
  const inner = Array.from(element.childNodes).map(walk).join("");
  if (!allowed.has(tag)) return inner;
  return `<${tag}${attributes(tag, element)}>${voidTags.has(tag) ? "" : inner + `</${tag}>`}`;
}

export function sanitizeHtml(raw: string): string {
  const parsed = new DOMParser().parseFromString(raw, "text/html");
  return Array.from(parsed.body.childNodes).map(walk).join("");
}
