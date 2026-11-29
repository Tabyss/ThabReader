import { useState, useEffect, useCallback } from "react";
import { get, set } from "idb-keyval";

export type HighlightColor = "yellow" | "green" | "blue" | "pink";

export const HIGHLIGHT_COLORS: Record<
    HighlightColor,
    { label: string; hex: string }
> = {
    yellow: { label: "Kuning", hex: "#FACC15" },
    green: { label: "Hijau", hex: "#4ADE80" },
    blue: { label: "Biru", hex: "#60A5FA" },
    pink: { label: "Merah Muda", hex: "#F472B6" },
};

export interface BookHighlight {
    id: string;
    bookId: string;
    cfiRange?: string; // Untuk EPUB
    page?: number; // Untuk PDF
    quote: string;
    comment: string;
    color: HighlightColor;
    createdAt: number;
}

export const useHighlights = (bookId: string) => {
    const storageKey = `${bookId}-highlights`;
    const [highlights, setHighlights] = useState<BookHighlight[]>([]);

    useEffect(() => {
        let active = true;
        get<BookHighlight[]>(storageKey).then((saved) => {
            if (active && Array.isArray(saved)) {
                setHighlights(saved);
            } else if (active) {
                setHighlights([]);
            }
        });
        return () => {
            active = false;
        };
    }, [storageKey]);

    const commit = useCallback(
        (updater: (prev: BookHighlight[]) => BookHighlight[]) => {
            setHighlights((prev) => {
                const next = updater(prev);
                set(storageKey, next);
                return next;
            });
        },
        [storageKey],
    );

    const addHighlight = useCallback(
        (payload: Omit<BookHighlight, "id" | "bookId" | "createdAt">) => {
            const entry: BookHighlight = {
                ...payload,
                id: crypto.randomUUID(),
                bookId,
                createdAt: Date.now(),
            };
            commit((prev) => [entry, ...prev]);
            return entry;
        },
        [bookId, commit],
    );

    const updateHighlight = useCallback(
        (
            id: string,
            patch: Partial<Pick<BookHighlight, "comment" | "color">>,
        ) => {
            commit((prev) =>
                prev.map((item) =>
                    item.id === id ? { ...item, ...patch } : item,
                ),
            );
        },
        [commit],
    );

    const removeHighlight = useCallback(
        (id: string) => {
            commit((prev) => prev.filter((item) => item.id !== id));
        },
        [commit],
    );

    return { highlights, addHighlight, updateHighlight, removeHighlight };
};
