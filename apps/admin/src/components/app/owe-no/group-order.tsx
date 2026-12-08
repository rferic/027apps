"use client";

import Link from "next/link";
import { useId, useRef, useState } from "react";
import type { BalanceTone } from "@/lib/app/format";

export interface GroupRow {
  id: string;
  name: string;
  sub: string;
  balance: string;
  tone: BalanceTone;
}

export interface GroupOrderLabels {
  /** "Hold and drag to reorder". */
  hint: string;
  /** "Could not save the order. Try again." */
  failed: string;
}

/** Moves one group before the row at `index` in the remaining list. */
export function moveGroupTo(
  groupIds: readonly string[],
  id: string,
  index: number,
): string[] {
  const remaining = groupIds.filter((candidate) => candidate !== id);
  const at = Math.min(Math.max(index, 0), remaining.length);
  return [...remaining.slice(0, at), id, ...remaining.slice(at)];
}

const LONG_PRESS_MS = 350;
const MOVE_TOLERANCE_PX = 10;

interface Press {
  id: string;
  pointerId: number;
  startX: number;
  startY: number;
  timer: number;
  dragging: boolean;
}

function initial(name: string): string {
  return Array.from(name.trim())[0]?.toUpperCase() ?? "•";
}

/**
 * The group list with the app's reordering: hold a card, pull it, and the card
 * lifts above the rest while the rows swap under it. The order is saved once,
 * on release, through the server action; there are no arrow buttons. A short
 * press still opens the group, so the links keep working.
 */
export function GroupOrder({
  rows,
  labels,
  onReorder,
  lockedIds = [],
}: {
  rows: readonly GroupRow[];
  labels: GroupOrderLabels;
  onReorder: (groupIds: string[]) => Promise<{ status: "idle" | "success" | "error" }>;
  /**
   * Groups the caller also sees but does not drag here (pending invitations).
   * The domain requires the saved order to name every group, so they ride along
   * after the visible ones.
   */
  lockedIds?: readonly string[];
}) {
  const [order, setOrder] = useState<string[]>(() => rows.map((row) => row.id));
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragY, setDragY] = useState(0);
  const [failed, setFailed] = useState(false);
  const listRef = useRef<HTMLUListElement>(null);
  const orderRef = useRef<string[]>(order);
  const press = useRef<Press | null>(null);
  const suppressClick = useRef(false);
  const moved = useRef(false);
  const hintId = useId();

  const byId = new Map(rows.map((row) => [row.id, row] as const));

  function clearPress(): void {
    const current = press.current;
    if (current) window.clearTimeout(current.timer);
    press.current = null;
  }

  function startDrag(id: string, pointerId: number, clientY: number, target: HTMLElement): void {
    setDraggingId(id);
    setDragY(0);
    moved.current = false;
    if (press.current) press.current.dragging = true;
    press.current = {
      id,
      pointerId,
      startX: 0,
      startY: clientY,
      timer: 0,
      dragging: true,
    };
    target.setPointerCapture?.(pointerId);
    navigator.vibrate?.(10);
  }

  function reorderUnderPointer(id: string, clientY: number): void {
    const list = listRef.current;
    if (!list) return;
    const others = Array.from(
      list.querySelectorAll<HTMLElement>("li[data-group-id]"),
    ).filter((element) => element.dataset.groupId !== id);
    let insertAt = others.length;
    for (let index = 0; index < others.length; index += 1) {
      const rect = others[index].getBoundingClientRect();
      if (clientY < rect.top + rect.height / 2) {
        insertAt = index;
        break;
      }
    }
    const next = moveGroupTo(orderRef.current, id, insertAt);
    if (next.join(",") !== orderRef.current.join(",")) {
      moved.current = true;
      orderRef.current = next;
      setOrder(next);
    }
  }

  function endDrag(): void {
    const current = press.current;
    if (!current) return;
    clearPress();
    if (current.dragging) {
      suppressClick.current = true;
      const ids = orderRef.current;
      setDraggingId(null);
      setDragY(0);
      if (moved.current) {
        setFailed(false);
        void onReorder([...ids, ...lockedIds]).then((state) => {
          if (state.status === "error") setFailed(true);
        });
      }
    }
  }

  return (
    <div className="app-reorder">
      <ul
        ref={listRef}
        role="list"
        aria-describedby={hintId}
        className={`app-group-list app-reorder-list${
          draggingId ? " app-reorder-list--dragging" : ""
        }`}
      >
        {order.map((id) => {
          const row = byId.get(id);
          if (!row) return null;
          const lifted = id === draggingId;
          return (
            <li
              key={id}
              data-group-id={id}
              className={`app-reorder-item${lifted ? " app-reorder-item--lifted" : ""}`}
              style={lifted ? { transform: `translateY(${dragY}px)` } : undefined}
              onPointerDown={(event) => {
                if (event.pointerType === "mouse" && event.button !== 0) return;
                clearPress();
                const target = event.currentTarget;
                const downX = event.clientX;
                const downY = event.clientY;
                const pointerId = event.pointerId;
                press.current = {
                  id,
                  pointerId,
                  startX: downX,
                  startY: downY,
                  timer: window.setTimeout(
                    () => startDrag(id, pointerId, downY, target),
                    LONG_PRESS_MS,
                  ),
                  dragging: false,
                };
              }}
              onPointerMove={(event) => {
                const current = press.current;
                if (!current || current.pointerId !== event.pointerId) return;
                if (!current.dragging) {
                  const travelled = Math.hypot(
                    event.clientX - current.startX,
                    event.clientY - current.startY,
                  );
                  if (travelled > MOVE_TOLERANCE_PX) clearPress();
                  return;
                }
                event.preventDefault();
                setDragY(event.clientY - current.startY);
                reorderUnderPointer(id, event.clientY);
              }}
              onPointerUp={(event) => {
                if (press.current?.pointerId === event.pointerId) endDrag();
              }}
              onPointerCancel={() => {
                clearPress();
                setDraggingId(null);
                setDragY(0);
              }}
              onContextMenu={(event) => {
                // The iOS long-press callout would steal the drag gesture.
                event.preventDefault();
              }}
              onClickCapture={(event) => {
                if (!suppressClick.current) return;
                event.preventDefault();
                event.stopPropagation();
                suppressClick.current = false;
              }}
            >
              <Link href={`/app/owe-no/${row.id}`} className="app-group-row" draggable={false}>
                <span className="app-group-tile" aria-hidden="true">
                  {initial(row.name)}
                </span>
                <span className="app-group-info">
                  <span className="app-group-name">{row.name}</span>
                  <span className="app-group-sub">{row.sub}</span>
                  <span className={`app-balance app-balance--${row.tone}`}>{row.balance}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      <p id={hintId} className="app-reorder-hint">
        {labels.hint}
      </p>
      {failed ? (
        <p role="alert" className="app-form-error">
          {labels.failed}
        </p>
      ) : null}
    </div>
  );
}
