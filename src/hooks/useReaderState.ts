import { useState, useEffect, useCallback } from "react";

export type Theme = "oled" | "sepia" | "night" | "light";

const SETTINGS_SYNC_EVENT = "thabreader-settings-sync";

export const useReaderState = (bookId?: string) => {
    const [currentLocation, setCurrentLocation] = useState<string | null>(() =>
        bookId ? localStorage.getItem(`${bookId}-cfi`) || null : null,
    );

    const [pdfPage, setPdfPage] = useState<number>(() =>
        bookId ? Number(localStorage.getItem(`${bookId}-pdf-page`)) || 1 : 1,
    );

    const [theme, setThemeState] = useState<Theme>(
        () => (localStorage.getItem("ThabReader-theme") as Theme) || "oled",
    );

    const [fontSize, setFontSizeState] = useState<number>(
        () => Number(localStorage.getItem("ThabReader-fontSize")) || 18,
    );

    const [brightness, setBrightnessState] = useState<number>(
        () => Number(localStorage.getItem("ThabReader-brightness")) || 100,
    );

    useEffect(() => {
        if (!bookId) {
            setCurrentLocation(null);
            setPdfPage(1);
            return;
        }
        setCurrentLocation(localStorage.getItem(`${bookId}-cfi`) || null);
        setPdfPage(Number(localStorage.getItem(`${bookId}-pdf-page`)) || 1);
    }, [bookId]);

    useEffect(() => {
        const syncFromStorage = () => {
            setThemeState(
                (localStorage.getItem("ThabReader-theme") as Theme) || "oled",
            );
            setFontSizeState(
                Number(localStorage.getItem("ThabReader-fontSize")) || 18,
            );
            setBrightnessState(
                Number(localStorage.getItem("ThabReader-brightness")) || 100,
            );
        };
        window.addEventListener(SETTINGS_SYNC_EVENT, syncFromStorage);
        return () =>
            window.removeEventListener(SETTINGS_SYNC_EVENT, syncFromStorage);
    }, []);

    const setTheme = useCallback((next: Theme) => {
        setThemeState(next);
        localStorage.setItem("ThabReader-theme", next);
        window.dispatchEvent(new Event(SETTINGS_SYNC_EVENT));
    }, []);

    const setFontSize = useCallback((next: number) => {
        const clamped = Math.min(32, Math.max(12, next));
        setFontSizeState(clamped);
        localStorage.setItem("ThabReader-fontSize", clamped.toString());
        window.dispatchEvent(new Event(SETTINGS_SYNC_EVENT));
    }, []);

    const setBrightness = useCallback((next: number) => {
        const clamped = Math.min(115, Math.max(45, next));
        setBrightnessState(clamped);
        localStorage.setItem("ThabReader-brightness", clamped.toString());
        window.dispatchEvent(new Event(SETTINGS_SYNC_EVENT));
    }, []);

    const saveLocation = useCallback(
        (cfi: string, percent?: number) => {
            if (!bookId) return;
            setCurrentLocation(cfi);
            localStorage.setItem(`${bookId}-cfi`, cfi);
            if (typeof percent === "number" && !Number.isNaN(percent)) {
                const clamped = Math.min(
                    100,
                    Math.max(0, Math.round(percent * 100)),
                );
                localStorage.setItem(`${bookId}-progress`, String(clamped));
            }
        },
        [bookId],
    );

    const savePdfPage = useCallback(
        (page: number, totalPages?: number) => {
            if (!bookId) return;
            setPdfPage(page);
            localStorage.setItem(`${bookId}-pdf-page`, String(page));
            if (totalPages && totalPages > 0) {
                localStorage.setItem(`${bookId}-pdf-total`, String(totalPages));
                const pct = Math.min(
                    100,
                    Math.max(0, Math.round((page / totalPages) * 100)),
                );
                localStorage.setItem(`${bookId}-progress`, String(pct));
            }
        },
        [bookId],
    );

    return {
        currentLocation,
        saveLocation,
        pdfPage,
        savePdfPage,
        theme,
        setTheme,
        fontSize,
        setFontSize,
        brightness,
        setBrightness,
    };
};
