import type { Drawings } from "@cs-grenade/contracts/drawing";
import type { Side } from "@cs-grenade/contracts/grenade-lineups";
import type { Mention } from "@/components/markdown/mentions";

import { useQuery } from "@rocicorp/zero/react";
import { useNavigate } from "@tanstack/react-router";
import { Effect, Exit } from "effect";
import {
  CrosshairIcon,
  MapIcon,
  PencilIcon,
  PlusIcon,
  TrashIcon,
  WaypointsIcon,
  XIcon,
} from "lucide-react";
import { useMemo, useState } from "react";

import { mediaUrl } from "@cs-grenade/contracts/media";
import { can, mutators, queries } from "@cs-grenade/sync";

import { ContentState, LoadingState } from "@/components/content-state";
import { MarkdownEditor, MarkdownView } from "@/components/markdown/markdown";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useAccess } from "@/features/access/access-provider";
import { sideNames } from "@/features/grenade-lineups/grenade-lineup-filter";
import { defaultFilter } from "@/features/grenade-lineups/grenade-lineup-filter";
import { GrenadeLineupGuide } from "@/features/grenade-lineups/grenade-lineup-guide";
import { grenadeLabels, sideLabels } from "@/features/grenade-lineups/labels";
import { SidePicker } from "@/features/grenade-lineups/side-picker";
import { useGrenadeLineupEditor } from "@/features/grenade-lineups/use-grenade-lineup-editor";
import { usePreloadGrenadeLineupMedia } from "@/features/grenade-lineups/use-preload-grenade-lineup-media";
import { MapPicker } from "@/features/maps/map-picker";
import { usePendingDelete } from "@/features/maps/use-pending-delete";
import { RestrictedPage } from "@/features/shell/restricted-page";
import { useMutate } from "@/features/sync/use-mutate";
import { TacticBoard } from "./tactic-board";

interface Draft {
  name: string;
  mapId: string;
  side: Side;
  description: string;
  drawings: Drawings;
  grenadeLineupIds: readonly string[];
}

export function NewTactic() {
  const access = useAccess();
  if (!can(access, "tactic.create"))
    return <RestrictedPage title="Add Tactic" action="add Tactics" />;
  return <TacticPage />;
}

export function TacticDetails({ tacticId }: { tacticId: string }) {
  const access = useAccess();
  const navigate = useNavigate();
  const [entry, details] = useQuery(queries.tactics.byId({ id: tacticId }));
  const { mutateConfirmed, error } = useMutate();
  const { deleting, confirmDelete } = usePendingDelete(tacticId);
  if (!can(access, "tactic.read")) return <RestrictedPage title="Tactics" />;
  if (deleting) return <LoadingState label={`Deleting ${deleting}…`} />;
  if (!entry)
    return details.type === "complete" ? (
      <ContentState
        icon={WaypointsIcon}
        heading="h1"
        title="Tactic not found"
        hint="It may have been deleted."
      />
    ) : (
      <LoadingState label="Loading Tactic…" />
    );
  return (
    <>
      {error && <p role="alert">{error}</p>}
      <TacticPage
        current={{
          ...entry,
          side: entry.side ?? "any",
          grenadeLineupIds: entry.links.map((link) => link.grenadeLineupId),
        }}
        onDelete={() =>
          void confirmDelete(
            entry.name,
            mutateConfirmed(mutators.tactics.delete({ id: tacticId })),
            () => void navigate({ to: "/tactics", replace: true }),
          )
        }
      />
    </>
  );
}

function TacticPage({
  current,
  onDelete,
}: {
  current?: Draft & { id: string };
  onDelete?: () => void;
}) {
  const access = useAccess();
  const navigate = useNavigate();
  const back = () => void navigate({ to: "/tactics" });
  const [draft, setDraft] = useState<Draft | undefined>(() =>
    current
      ? undefined
      : { name: "", mapId: "", side: "any", description: "", drawings: [], grenadeLineupIds: [] },
  );
  const [ids, setIds] = useState<string[]>([]);
  const [guide, setGuide] = useState<string>();
  const [pending, setPending] = useState(false);
  const { mutateConfirmed, error } = useMutate();
  const [maps, mapDetails] = useQuery(queries.maps.list());
  const tactic = draft ?? current;
  const map = maps.find((item) => item.id === tactic?.mapId);
  const [landingSpots, spotDetails] = useQuery(
    map !== undefined && queries.grenadeLineups.landingSpotsOfMap({ mapId: map.id }),
  );
  const options = useMemo(
    () =>
      (landingSpots ?? []).flatMap((spot) =>
        spot.grenadeLineups.map((item) => ({
          id: item.id,
          name: item.name,
          detail: `${spot.name} · ${grenadeLabels[item.grenade]} · ${sideLabels[item.side]}`,
        })),
      ),
    [landingSpots],
  );
  const radars = (map?.radars ?? []).map((radar) => ({
    id: radar.id,
    name: radar.name,
    imageUrl: mediaUrl(radar.imageMediaId),
  }));
  const closeGuide = () => setGuide(undefined);
  const editor = useGrenadeLineupEditor({
    radars,
    landingSpots: landingSpots ?? [],
    filter: defaultFilter,
    onSaved: closeGuide,
  });
  const { linked, shown, shownLineups } = useMemo(() => {
    const linked = new Set([...ids, ...(tactic?.grenadeLineupIds ?? [])]);
    const shown = (landingSpots ?? [])
      .map((spot) => ({
        ...spot,
        grenadeLineups: spot.grenadeLineups.filter((item) => linked.has(item.id)),
      }))
      .filter((spot) => spot.grenadeLineups.length);
    return { linked, shown, shownLineups: shown.flatMap((spot) => spot.grenadeLineups) };
  }, [landingSpots, ids, tactic?.grenadeLineupIds]);
  usePreloadGrenadeLineupMedia(draft ? undefined : shownLineups);
  if (!tactic) return null;
  const mentions = { options, onChange: setIds, onOpen: setGuide };
  async function save() {
    if (!draft || !map || pending) return;
    const id = current?.id ?? crypto.randomUUID();
    const values = {
      id,
      mapId: map.id,
      name: draft.name.trim(),
      side: draft.side,
      description: draft.description,
      drawings: draft.drawings,
      grenadeLineupIds: draft.grenadeLineupIds,
    };
    setPending(true);
    const result = await Effect.runPromiseExit(
      mutateConfirmed(current ? mutators.tactics.update(values) : mutators.tactics.create(values)),
    );
    setPending(false);
    if (Exit.isSuccess(result)) {
      if (current) setDraft(undefined);
      else void navigate({ to: "/tactics/$tacticId", params: { tacticId: id }, replace: true });
    }
  }
  const actions = (
    <footer className="flex flex-wrap justify-end gap-2 empty:hidden">
      {draft ? (
        <>
          <Button
            variant="outline"
            disabled={pending}
            onClick={() => (current ? setDraft(undefined) : back())}
          >
            Cancel
          </Button>
          <Button
            disabled={pending || !map || !draft.name.trim() || draft.description.length > 20000}
            onClick={() => void save()}
          >
            Save Tactic
          </Button>
        </>
      ) : (
        <>
          {can(access, "tactic.update") && (
            <Button
              variant="outline"
              disabled={!map || spotDetails.type !== "complete"}
              onClick={() =>
                setDraft({
                  ...tactic,
                  drawings: tactic.drawings.filter((d) => radars.some((r) => r.id === d.radarId)),
                  grenadeLineupIds: tactic.grenadeLineupIds.filter((id) =>
                    options.some((item) => item.id === id),
                  ),
                })
              }
            >
              <PencilIcon />
              Edit Tactic
            </Button>
          )}
          {can(access, "tactic.delete") && (
            <AlertDialog>
              <AlertDialogTrigger render={<Button variant="destructive" />}>
                <TrashIcon />
                Delete Tactic
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete {tactic.name}?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This removes the Tactic and its drawings, not the Grenade Lineups. This can’t be
                    undone.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction variant="destructive" onClick={onDelete}>
                    Delete Tactic
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </>
      )}
    </footer>
  );
  return (
    <section className="flex min-w-0 flex-col gap-4">
      <div
        inert={pending}
        className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"
      >
        <div className="flex min-w-0 flex-col gap-4 wrap-anywhere">
          {draft ? (
            <>
              <label className="flex flex-col gap-1.5 text-sm font-semibold">
                Tactic name
                <Input
                  placeholder="Tactic name"
                  className="h-10 font-normal"
                  value={draft.name}
                  maxLength={100}
                  onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                />
              </label>
              <div className="flex flex-wrap items-end gap-3">
                <MapPicker
                  maps={new Map(maps.map((item) => [item.id, item]))}
                  value={draft.mapId}
                  disabled={!!current || draft.drawings.length > 0 || linked.size > 0}
                  onChange={(mapId) => setDraft({ ...draft, mapId })}
                />
                <SidePicker value={draft.side} onChange={(side) => setDraft({ ...draft, side })} />
              </div>
              {!current && (draft.drawings.length > 0 || linked.size > 0) && (
                <p className="text-xs text-muted-foreground">
                  Remove drawings and linked Grenade Lineups to change the Map.
                </p>
              )}
              <MarkdownEditor
                className="[&_[contenteditable]]:min-h-96"
                label="Tactic description"
                defaultValue={draft.description}
                placeholder="Describe the round…"
                mentions={mentions}
                onChange={(description) =>
                  setDraft((previous) => previous && { ...previous, description })
                }
              />
              <p className="text-sm text-muted-foreground">
                Type @ to mention a Grenade Lineup by name and show it on the Radar.
              </p>
              {draft.description.length > 20000 && (
                <p role="alert">Use at most 20,000 characters.</p>
              )}
            </>
          ) : (
            <>
              <h1 className="text-xl font-bold wrap-anywhere">{tactic.name}</h1>
              <p className="text-sm font-semibold">
                {map?.name} · {sideNames[tactic.side]}
              </p>
              <MarkdownView markdown={tactic.description} mentions={mentions} />
            </>
          )}
          {map && (
            <div className="flex flex-col gap-2 border-t pt-3">
              <h2 className="text-sm font-semibold">Grenade Lineups</h2>
              {draft && (
                <GrenadeLineupPicker
                  options={options.filter((item) => !linked.has(item.id))}
                  onAdd={(id) =>
                    setDraft({ ...draft, grenadeLineupIds: [...draft.grenadeLineupIds, id] })
                  }
                  disabled={draft.grenadeLineupIds.length >= 256}
                />
              )}
              {options
                .filter((item) => linked.has(item.id))
                .map((item) => (
                  <div key={item.id} className="flex items-center justify-between gap-2">
                    <Button
                      variant="link"
                      className="h-auto min-w-0 flex-wrap justify-start px-0 whitespace-normal"
                      onClick={() => setGuide(item.id)}
                    >
                      {item.name}
                      <span className="text-xs text-muted-foreground">{item.detail}</span>
                    </Button>
                    {draft &&
                      (draft.grenadeLineupIds.includes(item.id) ? (
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Remove ${item.name}`}
                          onClick={() =>
                            setDraft({
                              ...draft,
                              grenadeLineupIds: draft.grenadeLineupIds.filter(
                                (id) => id !== item.id,
                              ),
                            })
                          }
                        >
                          <XIcon />
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground">Mentioned</span>
                      ))}
                  </div>
                ))}
              {!draft && !linked.size && (
                <ContentState icon={CrosshairIcon} title="No Grenade Lineups linked." />
              )}
            </div>
          )}
        </div>
        {map ? (
          <TacticBoard
            key={`${map.id}:${draft ? "edit" : "view"}`}
            radars={radars}
            landingSpots={shown}
            drawings={tactic.drawings}
            onOpen={setGuide}
            onChange={draft ? (drawings) => setDraft({ ...draft, drawings }) : undefined}
          />
        ) : mapDetails.type !== "complete" && (!maps.length || tactic.mapId) ? (
          <LoadingState label="Loading Map…" />
        ) : (
          <ContentState
            icon={MapIcon}
            title={
              tactic.mapId
                ? "Map not found"
                : !maps.length
                  ? "Add a Map before creating a Tactic."
                  : "Choose a Map to see its Radar."
            }
          />
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {actions}
      {guide &&
        (editor.isOpen ? (
          editor.dialog
        ) : (
          <GrenadeLineupGuide
            grenadeLineupId={guide}
            onClose={closeGuide}
            onEdit={editor.edit}
            onDeleted={() => {
              setDraft(
                (previous) =>
                  previous && {
                    ...previous,
                    grenadeLineupIds: previous.grenadeLineupIds.filter((id) => id !== guide),
                  },
              );
            }}
          />
        ))}
    </section>
  );
}

function GrenadeLineupPicker({
  options,
  onAdd,
  disabled,
}: {
  options: readonly Mention[];
  onAdd: (id: string) => void;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const matches = options.filter((item) =>
    `${item.name} ${item.detail}`.toLowerCase().includes(search.trim().toLowerCase()),
  );
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setSearch("");
      }}
    >
      <PopoverTrigger render={<Button variant="outline" disabled={disabled} />}>
        <PlusIcon />
        Add Grenade Lineup
      </PopoverTrigger>
      <PopoverContent className="w-80 max-w-[90vw]">
        <Input
          type="search"
          aria-label="Search Grenade Lineups"
          placeholder="Search by name or Landing Spot"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <div className="max-h-60 overflow-y-auto">
          {matches.map((item) => (
            <Button
              variant="ghost"
              key={item.id}
              className="h-auto w-full flex-col items-start whitespace-normal"
              onClick={() => {
                onAdd(item.id);
                setOpen(false);
                setSearch("");
              }}
            >
              {item.name}
              <span className="text-xs text-muted-foreground">{item.detail}</span>
            </Button>
          ))}
          {!matches.length && (
            <p className="text-sm text-muted-foreground">
              No more matching Grenade Lineups on this Map.
            </p>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
