import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";

import type { Diagnostic } from "../contracts";
import { buildByteRail } from "../highlight";
import { useI18n } from "../i18n";
import type { SourceIndex } from "../source-index";

interface ByteRailProps {
  source: string;
  sourceIndex: SourceIndex;
  diagnostics: readonly Diagnostic[];
  scrollTop: number;
  onSelect(offset: number): void;
}

export function ByteRail({
  source,
  sourceIndex,
  diagnostics,
  scrollTop,
  onSelect,
}: ByteRailProps) {
  const { messages } = useI18n();
  const tooltipPrefix = useId();
  const layerRef = useRef<HTMLDivElement | null>(null);
  const buttonRefs = useRef(new Map<number, HTMLButtonElement>());
  const tooltipRefs = useRef(new Map<number, HTMLDivElement>());
  const [hoveredOffset, setHoveredOffset] = useState<number | null>(null);
  const [focusedOffset, setFocusedOffset] = useState<number | null>(null);
  const [dismissedOffset, setDismissedOffset] = useState<number | null>(null);
  const [tooltipTop, setTooltipTop] = useState(8);
  const [viewport, setViewport] = useState({ height: 520, lineHeight: 26, padding: 14 });
  const marks = useMemo(
    () => buildByteRail(source, diagnostics, sourceIndex),
    [source, diagnostics, sourceIndex],
  );
  const candidateOffset = hoveredOffset ?? focusedOffset;
  const activeOffset = candidateOffset === dismissedOffset ? null : candidateOffset;
  const visibleMarks = useMemo(() => {
    const start = Math.min(marks.length - 1, Math.max(0, Math.floor((scrollTop - viewport.padding) / viewport.lineHeight) - 3));
    const end = Math.min(marks.length, start + Math.ceil(viewport.height / viewport.lineHeight) + 7);
    const visible = marks.slice(start, end);
    // A focused row remains mounted while scrolling, preserving keyboard focus.
    if (focusedOffset !== null) {
      const focused = marks[sourceIndex.lineAtByte(focusedOffset)];
      if (focused?.offset === focusedOffset && !visible.includes(focused)) visible.push(focused);
    }
    return visible.sort((left, right) => left.line - right.line);
  }, [marks, scrollTop, viewport, focusedOffset, sourceIndex]);

  useLayoutEffect(() => {
    const layer = layerRef.current;
    if (layer === null) return;
    const measure = () => {
      const stage = layer.closest(".editor-stage") ?? layer;
      const list = layer.querySelector("ol");
      const next = {
        height: layer.clientHeight || 520,
        lineHeight: Number.parseFloat(getComputedStyle(stage).getPropertyValue("--editor-line-height")) || 26,
        padding: list === null ? 14 : Number.parseFloat(getComputedStyle(list).paddingTop) || 14,
      };
      setViewport((current) => current.height === next.height && current.lineHeight === next.lineHeight && current.padding === next.padding ? current : next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(layer);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    if (activeOffset === null) {
      return;
    }
    const layer = layerRef.current;
    const button = buttonRefs.current.get(activeOffset);
    const tooltip = tooltipRefs.current.get(activeOffset);
    if (layer === null || button === undefined || tooltip === undefined) {
      return;
    }
    const layerRect = layer.getBoundingClientRect();
    const buttonRect = button.getBoundingClientRect();
    const tooltipRect = tooltip.getBoundingClientRect();
    const inset = 8;
    const preferred =
      buttonRect.top -
      layerRect.top +
      (buttonRect.height - tooltipRect.height) / 2;
    const maximum = Math.max(
      inset,
      layerRect.height - tooltipRect.height - inset,
    );
    const next = Math.min(Math.max(inset, preferred), maximum);
    setTooltipTop((current) =>
      Math.abs(current - next) < 0.25 ? current : next,
    );
  }, [activeOffset, marks, scrollTop]);

  return (
    <div
      className="byte-rail-layer"
      onMouseLeave={() => setHoveredOffset(null)}
      ref={layerRef}
    >
      <aside className="byte-rail" aria-label={messages.byteRail.label}>
        <ol style={{ height: marks.length * viewport.lineHeight, transform: `translateY(${-scrollTop}px)` }}>
          {visibleMarks.map((mark) => {
            const tooltipId = byteRailTooltipId(
              tooltipPrefix,
              mark.line,
              mark.offset,
            );
            const hasDiagnostics = mark.diagnostics.length > 0;
            return (
              <li
                aria-posinset={mark.line}
                aria-setsize={marks.length}
                style={{ top: viewport.padding + (mark.line - 1) * viewport.lineHeight }}
                className={
                  mark.severity === null
                    ? undefined
                    : `rail-mark--${mark.severity}`
                }
                key={`${mark.line}:${mark.offset}`}
              >
                <button
                  ref={(node) => {
                    if (node === null) {
                      buttonRefs.current.delete(mark.offset);
                    } else {
                      buttonRefs.current.set(mark.offset, node);
                    }
                  }}
                  type="button"
                  aria-describedby={hasDiagnostics ? tooltipId : undefined}
                  aria-label={messages.byteRail.lineLabel(
                    mark.line,
                    mark.offset,
                    mark.severity,
                    mark.diagnostics.length,
                  )}
                  onBlur={() => setFocusedOffset(null)}
                  onClick={() => onSelect(mark.offset)}
                  onFocus={() => {
                    setFocusedOffset(mark.offset);
                    setDismissedOffset(null);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Escape" && hasDiagnostics) {
                      event.preventDefault();
                      setDismissedOffset(mark.offset);
                      setHoveredOffset(null);
                    }
                  }}
                  onMouseEnter={() => {
                    setHoveredOffset(hasDiagnostics ? mark.offset : null);
                    setDismissedOffset(null);
                  }}
                >
                  <span>{mark.label}</span>
                  <i aria-hidden="true">
                    <span>
                      {mark.severity === null
                        ? ""
                        : messages.diagnostics.severity[mark.severity].slice(
                            0,
                            1,
                          )}
                    </span>
                  </i>
                </button>
              </li>
            );
          })}
        </ol>
      </aside>
      {visibleMarks.map((mark) => {
        if (mark.diagnostics.length === 0) {
          return null;
        }
        const tooltipId = byteRailTooltipId(
          tooltipPrefix,
          mark.line,
          mark.offset,
        );
        const visible = activeOffset === mark.offset;
        return (
          <div
            className="byte-rail-tooltip"
            hidden={!visible}
            id={tooltipId}
            key={tooltipId}
            onMouseEnter={() => setHoveredOffset(mark.offset)}
            ref={(node) => {
              if (node === null) {
                tooltipRefs.current.delete(mark.offset);
              } else {
                tooltipRefs.current.set(mark.offset, node);
              }
            }}
            role="tooltip"
            style={visible ? { top: `${tooltipTop}px` } : undefined}
          >
            {visible ? <ul>
              {mark.diagnostics.map((diagnostic, index) => (
                <li
                  key={`${diagnostic.code}:${diagnostic.range.start}:${index}`}
                >
                  <span className="byte-rail-tooltip__heading">
                    <strong data-severity={diagnostic.severity}>
                      {messages.diagnostics.severity[diagnostic.severity]}
                    </strong>
                    <code>{diagnostic.code}</code>
                  </span>
                  <span className="byte-rail-tooltip__message">
                    {diagnostic.message}
                  </span>
                  <small>{messages.diagnostics.location(diagnostic)}</small>
                </li>
              ))}
            </ul> : null}
          </div>
        );
      })}
    </div>
  );
}

function byteRailTooltipId(prefix: string, line: number, offset: number): string {
  return `${prefix}-byte-rail-${line}-${offset}`;
}
