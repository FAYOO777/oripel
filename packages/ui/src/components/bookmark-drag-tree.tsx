import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  MeasuringStrategy,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragMoveEvent,
} from '@dnd-kit/core';
import { Folder, GripVertical, Link } from 'lucide-react';
import {
  bookmarkDropCommand,
  bookmarkEntries,
  bookmarkDisplayName,
  type BookmarkMutation,
  type BookmarkNode,
} from '@oripel/core/bookmarks';
import { Button } from './button';
import { useI18n } from '../lib/use-i18n';

type Edge = 'before' | 'inside' | 'after';
type Session = { id: string; parentId: string; nodes: readonly BookmarkNode[] };
type Hover = { id: string; edge: Edge };

/** Only the management tree participates. Native data is untouched until drop. */
export function BookmarkDragTree({
  nodes,
  enabled,
  onMove,
  children,
}: {
  nodes: readonly BookmarkNode[];
  enabled: boolean;
  onMove: (command: Extract<BookmarkMutation, { type: 'move' }>) => void;
  children: (props: {
    renderRow: (node: BookmarkNode, row: ReactNode) => ReactNode;
    dragging: boolean;
  }) => ReactNode;
}) {
  const { t, language } = useI18n();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
  );
  const session = useRef<Session | null>(null);
  const [drag, setDrag] = useState<Session | null>(null);
  const [hover, setHover] = useState<Hover | null>(null);
  // Leaving the page, losing permission or an external native update invalidates
  // the gesture. Keeping the real tree unchanged makes cancellation lossless.
  if (drag && (!enabled || drag.nodes !== nodes)) {
    setDrag(null);
    setHover(null);
  }
  useLayoutEffect(() => {
    session.current = null;
  }, [enabled, nodes]);
  const entries = bookmarkEntries(nodes);
  const source = drag
    ? entries.find((entry) => entry.node.id === drag.id)?.node
    : undefined;
  const collisionDetection: CollisionDetection = useCallback(
    (args) => {
      const current = session.current;
      if (!enabled || !current || !args.pointerCoordinates) return [];
      for (const hit of pointerWithin(args)) {
        const container = args.droppableContainers.find(
          (item) => item.id === hit.id,
        );
        const element = container?.node.current;
        const rect = args.droppableRects.get(hit.id);
        const viewport = element
          ?.closest('[data-slot="scroll-area-viewport"]')
          ?.getBoundingClientRect();
        const { x, y } = args.pointerCoordinates;
        if (
          !element ||
          element.closest('[inert]') ||
          !rect ||
          !rect.height ||
          !viewport ||
          x < viewport.left ||
          x > viewport.right ||
          y < viewport.top ||
          y > viewport.bottom
        )
          continue;
        const id = String(hit.id).slice(5);
        const folder = container?.data.current?.folder === true;
        const ratio = (y - rect.top) / rect.height;
        const edge: Edge =
          folder && ratio >= 0.25 && ratio <= 0.75
            ? 'inside'
            : ratio < 0.5
              ? 'before'
              : 'after';
        if (bookmarkDropCommand(nodes, current.id, current.parentId, id, edge))
          return [{ ...hit, data: { ...hit.data, edge } }];
      }
      return [];
    },
    [enabled, nodes],
  );
  function destination(event: DragMoveEvent | DragEndEvent): Hover | null {
    const hit = event.collisions?.[0];
    const edge = hit?.data?.edge;
    return hit && (edge === 'before' || edge === 'after' || edge === 'inside')
      ? { id: String(hit.id).slice(5), edge }
      : null;
  }
  function moved(event: DragMoveEvent) {
    const next = destination(event);
    setHover((previous) =>
      previous?.id === next?.id && previous?.edge === next?.edge
        ? previous
        : next,
    );
  }
  function cancel() {
    session.current = null;
    setDrag(null);
    setHover(null);
  }
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collisionDetection}
      measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
      autoScroll={{
        enabled: enabled && Boolean(drag),
        threshold: { x: 0, y: 0.12 },
        acceleration: 6,
        canScroll: (element) =>
          element.matches(
            '.bookmark-management [data-slot="scroll-area-viewport"]',
          ),
      }}
      accessibility={{
        screenReaderInstructions: {
          draggable: t('bookmarks.manage.dragHelp'),
        },
        announcements: {
          onDragStart: () => t('bookmarks.manage.dragStart'),
          onDragOver: () => undefined,
          onDragEnd: () => t('bookmarks.manage.dragEnd'),
          onDragCancel: () => t('bookmarks.manage.dragCancel'),
        },
      }}
      onDragStart={(event) => {
        const entry = entries.find(
          (item) => item.node.id === String(event.active.id),
        );
        if (!enabled || !entry?.editable || !entry.node.parentId) return;
        const next = {
          id: entry.node.id,
          parentId: entry.node.parentId,
          nodes,
        };
        session.current = next;
        setDrag(next);
      }}
      onDragMove={moved}
      onDragOver={moved}
      onDragCancel={cancel}
      onDragEnd={(event) => {
        const current = session.current,
          target = destination(event);
        const command =
          enabled && current && target
            ? bookmarkDropCommand(
                nodes,
                current.id,
                current.parentId,
                target.id,
                target.edge,
              )
            : undefined;
        cancel();
        if (command) onMove(command);
      }}
    >
      {children({
        dragging: Boolean(drag),
        renderRow: (node, row) => (
          <BookmarkDragRow
            key={node.id}
            node={node}
            enabled={enabled}
            editable={
              entries.find((entry) => entry.node.id === node.id)?.editable ??
              false
            }
            dragging={Boolean(drag)}
            source={drag?.id === node.id}
            hover={hover?.id === node.id ? hover.edge : undefined}
          >
            {row}
          </BookmarkDragRow>
        ),
      })}
      {createPortal(
        <DragOverlay dropAnimation={null} adjustScale={false} zIndex={60}>
          {source ? (
            <div className="bookmark-drag-overlay" data-bookmark-drag-overlay>
              {source.kind === 'folder' ? (
                <Folder className="size-4 shrink-0" />
              ) : (
                <Link className="size-4 shrink-0" />
              )}
              <span className="min-w-0 truncate">
                {bookmarkDisplayName(source, language)}
              </span>
            </div>
          ) : null}
        </DragOverlay>,
        document.body,
      )}
    </DndContext>
  );
}

function BookmarkDragRow({
  node,
  enabled,
  editable,
  dragging,
  source,
  hover,
  children,
}: {
  node: BookmarkNode;
  enabled: boolean;
  editable: boolean;
  dragging: boolean;
  source: boolean;
  hover: Edge | undefined;
  children: ReactNode;
}) {
  const { t, language } = useI18n();
  const {
    setNodeRef: setDragNode,
    setActivatorNodeRef,
    attributes,
    listeners,
  } = useDraggable({ id: node.id, disabled: !enabled || !editable });
  const { setNodeRef: setDropNode } = useDroppable({
    id: `drop:${node.id}`,
    disabled: !enabled,
    data: { folder: node.kind === 'folder' },
  });
  const ref = useCallback(
    (element: HTMLDivElement | null) => {
      setDragNode(element);
      setDropNode(element);
    },
    [setDragNode, setDropNode],
  );
  return (
    <div
      ref={ref}
      className="bookmark-drag-row"
      data-bookmark-drop={node.id}
      data-drop-edge={dragging ? hover : undefined}
      data-drag-source={source || undefined}
    >
      {editable ? (
        <Button
          ref={setActivatorNodeRef}
          variant="ghost"
          size="icon-sm"
          className="bookmark-drag-handle"
          disabled={!enabled || (dragging && !source)}
          {...attributes}
          {...listeners}
          aria-label={t('bookmarks.manage.dragAria', {
            name: bookmarkDisplayName(node, language),
          })}
          title={t('bookmarks.manage.dragTitle')}
        >
          <GripVertical className="size-3.5" />
        </Button>
      ) : null}
      {children}
    </div>
  );
}
