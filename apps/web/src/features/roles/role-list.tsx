import type { Edge } from "@atlaskit/pragmatic-drag-and-drop-hitbox/types";
import type { Role } from "@cs-grenade/sync";
import type { ReactNode } from "react";

import { attachClosestEdge } from "@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge/attach-closest-edge";
import { extractClosestEdge } from "@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge/extract-closest-edge";
import { reorderWithEdge } from "@atlaskit/pragmatic-drag-and-drop-hitbox/util/reorder-with-edge";
import { combine } from "@atlaskit/pragmatic-drag-and-drop/combine";
import {
  draggable,
  dropTargetForElements,
  monitorForElements,
} from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import * as Schema from "effect/Schema";
import { ChevronDownIcon, ChevronUpIcon, GripVerticalIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { everyoneRoleId, RoleId, type RoleIdsHighestFirst } from "@cs-grenade/contracts";

import { cn } from "@/lib/utils";
import { RoleDot } from "./role-badge";

const isRoleId = Schema.is(RoleId);
const roleIdOf = (data: Record<string | symbol, unknown>): RoleId | undefined =>
  data["type"] === "role" && isRoleId(data["roleId"]) ? data["roleId"] : undefined;

const step = (order: RoleIdsHighestFirst, roleId: string, by: -1 | 1): RoleIdsHighestFirst => {
  const index = order.findIndex((id) => id === roleId);
  const next = [...order];
  const [moved] = next.splice(index, 1);
  if (moved !== undefined) next.splice(index + by, 0, moved);
  return next;
};

export function RoleList({
  roles,
  selectedId,
  onSelect,
  movable,
  onReorder,
}: {
  roles: ReadonlyArray<Role>;
  selectedId: string | undefined;
  onSelect: (roleId: string) => void;
  movable: (role: Role) => boolean;
  onReorder: (order: RoleIdsHighestFirst) => void;
}) {
  const ranked = roles.filter((role) => role.id !== everyoneRoleId);
  const everyone = roles.find((role) => role.id === everyoneRoleId);
  const order = ranked.map((role) => RoleId.make(role.id));
  const latest = useRef({ order, onReorder });
  latest.current = { order, onReorder };

  useEffect(
    () =>
      monitorForElements({
        canMonitor: ({ source }) => roleIdOf(source.data) !== undefined,
        onDrop: ({ source, location }) => {
          const target = location.current.dropTargets[0];
          const sourceId = roleIdOf(source.data);
          const targetId = target && roleIdOf(target.data);
          if (target === undefined || sourceId === undefined || targetId === undefined) return;
          const { order, onReorder } = latest.current;
          const next = reorderWithEdge({
            list: [...order],
            startIndex: order.indexOf(sourceId),
            indexOfTarget: order.indexOf(targetId),
            closestEdgeOfTarget: extractClosestEdge(target.data),
            axis: "vertical",
          });
          if (next.some((id, index) => id !== order[index])) onReorder(next);
        },
      }),
    [],
  );

  return (
    <ol className="flex flex-col gap-0.5" aria-label="Roles">
      {ranked.map((role, index) => {
        const canMove = movable(role);
        const above = ranked[index - 1];
        const below = ranked[index + 1];
        return (
          <RoleListItem
            key={role.id}
            role={role}
            selected={role.id === selectedId}
            onSelect={() => onSelect(role.id)}
            canMove={canMove}
            canMoveUp={canMove && above !== undefined && movable(above)}
            canMoveDown={canMove && below !== undefined}
            onMove={(by) => onReorder(step(order, role.id, by))}
          />
        );
      })}
      {everyone !== undefined && (
        <li>
          <RoleButton
            role={everyone}
            selected={everyone.id === selectedId}
            onSelect={() => onSelect(everyone.id)}
          />
        </li>
      )}
    </ol>
  );
}

function RoleListItem({
  role,
  selected,
  onSelect,
  canMove,
  canMoveUp,
  canMoveDown,
  onMove,
}: {
  role: Role;
  selected: boolean;
  onSelect: () => void;
  canMove: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMove: (by: -1 | 1) => void;
}) {
  const ref = useRef<HTMLLIElement>(null);
  const handleRef = useRef<HTMLSpanElement>(null);
  const [dragging, setDragging] = useState(false);
  const [edge, setEdge] = useState<Edge | null>(null);

  useEffect(() => {
    const element = ref.current;
    const dragHandle = handleRef.current;
    if (element === null || dragHandle === null || !canMove) return;
    const data = { type: "role", roleId: role.id };
    return combine(
      draggable({
        element,
        dragHandle,
        getInitialData: () => data,
        onDragStart: () => setDragging(true),
        onDrop: () => setDragging(false),
      }),
      dropTargetForElements({
        element,
        canDrop: ({ source }) => {
          const sourceId = roleIdOf(source.data);
          return sourceId !== undefined && sourceId !== role.id;
        },
        getData: ({ input, element }) =>
          attachClosestEdge(data, { input, element, allowedEdges: ["top", "bottom"] }),
        onDrag: ({ self }) => setEdge(extractClosestEdge(self.data)),
        onDragLeave: () => setEdge(null),
        onDrop: () => setEdge(null),
      }),
    );
  }, [role.id, canMove]);

  return (
    <li ref={ref} className={cn("group/role relative", dragging && "opacity-40")}>
      {edge !== null && (
        <span
          aria-hidden
          className={cn(
            "absolute inset-x-1 z-10 h-0.5 rounded-full bg-primary",
            edge === "top" ? "-top-px" : "-bottom-px",
          )}
        />
      )}
      <RoleButton role={role} selected={selected} onSelect={onSelect}>
        <span
          ref={handleRef}
          aria-hidden
          className={cn(
            "text-muted-foreground",
            canMove ? "cursor-grab opacity-0 group-hover/role:opacity-100" : "invisible",
          )}
        >
          <GripVerticalIcon className="size-3.5" />
        </span>
      </RoleButton>
      {canMove && (
        <span className="absolute top-1/2 right-1 flex -translate-y-1/2 opacity-0 group-hover/role:opacity-100 group-focus-within/role:opacity-100">
          <MoveButton
            label={`Move ${role.name} up`}
            disabled={!canMoveUp}
            onClick={() => onMove(-1)}
          >
            <ChevronUpIcon className="size-3.5" />
          </MoveButton>
          <MoveButton
            label={`Move ${role.name} down`}
            disabled={!canMoveDown}
            onClick={() => onMove(1)}
          >
            <ChevronDownIcon className="size-3.5" />
          </MoveButton>
        </span>
      )}
    </li>
  );
}

function RoleButton({
  role,
  selected,
  onSelect,
  children,
}: {
  role: Role;
  selected: boolean;
  onSelect: () => void;
  children?: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-current={selected ? "true" : undefined}
      onClick={onSelect}
      className={cn(
        "flex h-8 w-full items-center gap-2 rounded-md pr-14 pl-1 text-left text-sm hover:bg-muted",
        selected && "bg-muted font-medium",
      )}
    >
      {children ?? <span className="w-3.5" />}
      <RoleDot color={role.color} />
      <span className="truncate">{role.name}</span>
    </button>
  );
}

function MoveButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="rounded-sm p-0.5 text-muted-foreground hover:bg-background hover:text-foreground disabled:invisible"
    >
      {children}
    </button>
  );
}
