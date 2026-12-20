import { useCallback, useEffect, useRef, useState } from 'react';
import type { CircuitDocument } from '@logicforge/shared-types';

export interface UseCircuitHistoryOptions {
  doc: CircuitDocument;
  setDoc: (updater: CircuitDocument | ((prev: CircuitDocument) => CircuitDocument)) => void;
  onDeleteSelected?: () => void;
  maxHistory?: number;
}

export function useCircuitHistory({
  doc,
  setDoc,
  onDeleteSelected,
  maxHistory = 25,
}: UseCircuitHistoryOptions) {
  const [undoStack, setUndoStack] = useState<CircuitDocument[]>([]);
  const [redoStack, setRedoStack] = useState<CircuitDocument[]>([]);
  const docRef = useRef(doc);
  docRef.current = doc;
  const undoStackRef = useRef(undoStack);
  undoStackRef.current = undoStack;
  const redoStackRef = useRef(redoStack);
  redoStackRef.current = redoStack;

  const pushHistory = useCallback(
    (updater: (prev: CircuitDocument) => CircuitDocument) => {
      const prev = docRef.current;
      const next = updater(prev);
      if (next === prev) return;
      const stamped: CircuitDocument = {
        ...next,
        metadata: {
          ...next.metadata,
          updatedAt: new Date().toISOString(),
        },
      };
      docRef.current = stamped;
      setUndoStack((u) => [...u.slice(-(maxHistory - 1)), prev]);
      setRedoStack([]);
      setDoc(stamped);
    },
    [maxHistory, setDoc],
  );

  const handleUndo = useCallback(() => {
    const stack = undoStackRef.current;
    if (stack.length === 0) return;
    const previous = stack[stack.length - 1];
    const current = docRef.current;
    docRef.current = previous;
    setUndoStack(stack.slice(0, -1));
    setRedoStack((r) => [current, ...r]);
    setDoc(previous);
  }, [setDoc]);

  const handleRedo = useCallback(() => {
    const stack = redoStackRef.current;
    if (stack.length === 0) return;
    const [nextDoc, ...rest] = stack;
    const current = docRef.current;
    docRef.current = nextDoc;
    setRedoStack(rest);
    setUndoStack((u) => [...u.slice(-(maxHistory - 1)), current]);
    setDoc(nextDoc);
  }, [maxHistory, setDoc]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        onDeleteSelected?.();
      } else if ((e.ctrlKey || e.metaKey) && (e.code === 'KeyZ' || e.key.toLowerCase() === 'z')) {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
      } else if ((e.ctrlKey || e.metaKey) && (e.code === 'KeyY' || e.key.toLowerCase() === 'y')) {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleRedo, handleUndo, onDeleteSelected]);

  return {
    canUndo: undoStack.length > 0,
    canRedo: redoStack.length > 0,
    pushHistory,
    handleUndo,
    handleRedo,
  };
}
