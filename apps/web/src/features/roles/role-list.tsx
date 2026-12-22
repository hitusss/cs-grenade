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
import { Array, Equal, Option, pipe, Schema } from "effect";
import { ChevronDownIcon, ChevronUpIcon, GripVerticalIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { everyoneRoleId, RoleId, type RoleIdsHighestFirst } from "@cs-grenade/contracts/access";

import { cn } from "@/lib/utils";
import { RoleDot } from "./role-badge";

const isRoleId = Schema.is(RoleId);

const roleIdOf = (data: globalThis.Record<string | symbol, unknown>) =>
  data["type"] === "role" && isRoleId(data["roleId"])
    ? Option.some(data["roleId"])
    : Option.none<RoleId>();

const moveRole = (
  order: RoleIdsHighestFirst,
  { index, by }: { readonly index: number; readonly by: -1 | 1 },
): RoleIdsHighestFirst => {
  const roleId = Array.get(order, index);
  if (Option.isNone(roleId)) {
    return order;
  }

  return pipe(
    order,
    Array.remove(index),
    Array.insertAt(index + by, roleId.value),
    Option.getOrElse(() => order),
  );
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
  const ranked = Array.filter(roles, (role) => role.id !== everyoneRoleId);
  const everyoneRole = Array.findFirst(roles, (role) => role.id === everyoneRoleId);
  const order = Array.map(ranked, (role) => RoleId.make(role.id));
  const latest = useRef({ order, onReorder });
  latest.current = { order, onReorder };

  useEffect(
    () =>
      monitorForElements({
        canMonitor: ({ source }) => Option.isSome(roleIdOf(source.data)),
        onDrop: ({ source, location }) => {
          const dropTarget = Array.head(location.current.dropTargets);
          if (Option.isNone(dropTarget)) {
            return;
          }

          const target = dropTarget.value;
          const { order, onReorder } = latest.current;
          const indexOfRole = (data: typeof source.data) =>
            Option.flatMap(roleIdOf(data), (id) =>
              Array.findFirstIndex(order, (roleId) => roleId === id),
            );
          const sourceIndex = indexOfRole(source.data);
          const targetIndex = indexOfRole(target.data);
          if (Option.isNone(sourceIndex) || Option.isNone(targetIndex)) {
            return;
          }

          const nextOrder = reorderWithEdge({
            list: [...order],
            startIndex: sourceIndex.value,
            indexOfTarget: targetIndex.value,
            closestEdgeOfTarget: extractClosestEdge(target.data),
            axis: "vertical",
          });

          if (!Equal.equals(nextOrder, order)) {
            onReorder(nextOrder);
          }
        },
      }),
    [],
  );

  return (
    <ol className="flex flex-col gap-0.5" aria-label="Roles">
      {Array.map(ranked, (role, index) => {
        const canMove = movable(role);
        const canMoveUp = canMove && Option.exists(Array.get(ranked, index - 1), movable);
        const canMoveDown = canMove && index + 1 < ranked.length;

        return (
          <RoleListItem
            key={role.id}
            role={role}
            selected={role.id === selectedId}
            onSelect={() => onSelect(role.id)}
            canMove={canMove}
            canMoveUp={canMoveUp}
            canMoveDown={canMoveDown}
            onMove={(by) => onReorder(moveRole(order, { index, by }))}
          />
        );
      })}
      {Option.isSome(everyoneRole) && (
        <li>
          <RoleButton
            role={everyoneRole.value}
            selected={everyoneRole.value.id === selectedId}
            onSelect={() => onSelect(everyoneRole.value.id)}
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
  const [edge, setEdge] = useState(Option.none<Edge>());

  useEffect(() => {
    const element = ref.current;
    const dragHandle = handleRef.current;

    if (element === null || dragHandle === null || !canMove) {
      return;
    }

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
        canDrop: ({ source }) =>
          Option.exists(roleIdOf(source.data), (sourceId) => sourceId !== role.id),
        getData: ({ input, element }) =>
          attachClosestEdge(data, { input, element, allowedEdges: ["top", "bottom"] }),
        onDrag: ({ self }) => setEdge(Option.fromNullishOr(extractClosestEdge(self.data))),
        onDragLeave: () => setEdge(Option.none()),
        onDrop: () => setEdge(Option.none()),
      }),
    );
  }, [role.id, canMove]);

  return (
    <li ref={ref} className={cn("group/role relative", dragging && "opacity-40")}>
      {Option.isSome(edge) && (
        <span
          aria-hidden
          className={cn(
            "absolute inset-x-1 z-10 h-0.5 rounded-full bg-primary",
            edge.value === "top" ? "-top-px" : "-bottom-px",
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
