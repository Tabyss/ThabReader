import React, { useEffect, useState, useRef, useCallback } from "react";
import ePub, { type Book, type Rendition, type Location } from "epubjs";
import { get, set, del } from "idb-keyval";
import { useReaderState, type Theme } from "../hooks/useReaderState";
import {
    useHighlights,
    HIGHLIGHT_COLORS,
    type HighlightColor,
} from "../hooks/useHighlights";
import { BottomNav, type NavPosition } from "../components/ui/BottomNav";
import { SettingsModal } from "../components/ui/SettingsModal";
import {
    PdfCanvasViewer,
    type PdfSearchHit,
} from "../components/PdfCanvasViewer";

interface ReaderProps {
    fileId: string;
    mimeType: string;
    onClose: () => void;
}

interface SearchResultItem {
    id: string;
    excerpt: string;
    cfi?: string;
    page?: number;
}

const THEME_PALETTE: Record<Theme, { bg: string; fg: string }> = {
    oled: { bg: "#000000", fg: "#E5E5E5" },
    sepia: { bg: "#F4ECD8", fg: "#2C221E" },
    night: { bg: "#1E293B", fg: "#94A3B8" },
    light: { bg: "#D3D3D3", fg: "#333333" },
};

const applyEpubStyles = (
    rendition: Rendition,
    activeTheme: Theme,
    activeFontSize: number,
) => {
    const { bg, fg } = THEME_PALETTE[activeTheme];
    rendition.themes.select(activeTheme);
    rendition.themes.override("background", bg, true);
    rendition.themes.override("color", fg, true);
    rendition.themes.fontSize(`${activeFontSize}px`);

    const contentsList =
        (rendition.getContents() as unknown as Array<{
            document?: Document;
        }>) || [];
    contentsList.forEach((content) => {
        const doc = content?.document;
        if (!doc) return;
        let styleEl = doc.getElementById(
            "thab-theme-override",
        ) as HTMLStyleElement | null;
        if (!styleEl) {
            styleEl = doc.createElement("style");
            styleEl.id = "thab-theme-override";
            doc.head.appendChild(styleEl);
        }
        styleEl.textContent = `
      html, body {
        background-color: ${bg} !important;
        color: ${fg} !important;
        font-size: ${activeFontSize}px !important;
      }
      body p, body span, body div, body li, body blockquote,
      body h1, body h2, body h3, body h4, body h5, body h6 {
        color: ${fg} !important;
      }
      body p, body li, body blockquote {
        font-size: ${activeFontSize}px !important;
      }
    `;
    });
};

export const ReaderView: React.FC<ReaderProps> = ({
    fileId,
    mimeType,
    onClose,
}) => {
    const viewerRef = useRef<HTMLDivElement>(null);
    const bookRef = useRef<Book | null>(null);
    const renditionRef = useRef<Rendition | null>(null);
    const pdfSearchFnRef = useRef<
        ((q: string) => Promise<PdfSearchHit[]>) | null
    >(null);
    const pdfNavRef = useRef<{ prev: () => void; next: () => void } | null>(
        null,
    );
    const themeRef = useRef<Theme>("oled");
    const fontSizeRef = useRef<number>(18);

    const [pdfBlob, setPdfBlob] = useState<Blob | null>(null);
    const [jumpToPdfPage, setJumpToPdfPage] = useState<number | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [progressText, setProgressText] = useState("Preparing book...");

    // Panels
    const [showSettings, setShowSettings] = useState(false);
    const [showSearch, setShowSearch] = useState(false);
    const [showNotes, setShowNotes] = useState(false);

    // Search state
    const [searchQuery, setSearchQuery] = useState("");
    const [searchResults, setSearchResults] = useState<SearchResultItem[]>([]);
    const [isSearching, setIsSearching] = useState(false);

    // EPUB Highlight Popover State
    const [pendingSelection, setPendingSelection] = useState<{
        cfiRange: string;
        quote: string;
    } | null>(null);
    const [pendingColor, setPendingColor] = useState<HighlightColor>("yellow");
    const [pendingComment, setPendingComment] = useState("");

    const [navPosition, setNavPosition] = useState<NavPosition>(() => {
        const saved = localStorage.getItem("reader_navPosition");
        return saved === "left" || saved === "right" ? saved : "bottom";
    });

    useEffect(() => {
        localStorage.setItem("reader_navPosition", navPosition);
    }, [navPosition]);

    const {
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
    } = useReaderState(fileId);

    themeRef.current = theme;
    fontSizeRef.current = fontSize;

    const { highlights, addHighlight, updateHighlight, removeHighlight } =
        useHighlights(fileId);

    // Delete current book directly from ReaderView (including its highlights)
    const handleDeleteCurrentBook = async () => {
        if (
            !window.confirm(
                "Delete this book and all of its highlights from your device?",
            )
        )
            return;

        await del(fileId);
        await del(`${fileId}-cover`);
        await del(`${fileId}-locations`);
        await del(`${fileId}-highlights`);
        localStorage.removeItem(`${fileId}-cfi`);
        localStorage.removeItem(`${fileId}-pdf-page`);
        localStorage.removeItem(`${fileId}-pdf-total`);
        localStorage.removeItem(`${fileId}-progress`);

        const localMeta = localStorage.getItem("ThabReader-library");
        if (localMeta) {
            const parsed: Array<{ id: string }> = JSON.parse(localMeta);
            localStorage.setItem(
                "ThabReader-library",
                JSON.stringify(parsed.filter((b) => b.id !== fileId)),
            );
        }

        onClose();
    };

    // 1. Load & cleanup book lifecycle
    useEffect(() => {
        let active = true;
        let localBook: Book | null = null;
        let localRendition: Rendition | null = null;

        const init = async () => {
            setIsLoading(true);
            setPdfBlob(null);
            pdfNavRef.current = null;
            pdfSearchFnRef.current = null;

            const blob = await get<Blob>(fileId);
            if (!blob || !active) return;

            if (mimeType === "application/pdf") {
                setPdfBlob(blob);
                setIsLoading(false);
                return;
            }

            const arrayBuffer = await blob.arrayBuffer();
            if (!active || !viewerRef.current) return;

            localBook = ePub(arrayBuffer);
            bookRef.current = localBook;

            localRendition = localBook.renderTo(viewerRef.current, {
                width: "100%",
                height: "100%",
                spread: "none",
                flow: "paginated",
            });
            renditionRef.current = localRendition;

            (Object.keys(THEME_PALETTE) as Theme[]).forEach((tKey) => {
                const { bg, fg } = THEME_PALETTE[tKey];
                localRendition?.themes.register(tKey, {
                    "html, body": {
                        background: `${bg} !important`,
                        color: `${fg} !important`,
                    },
                    "p, span, div, li, blockquote, h1, h2, h3, h4, h5, h6": {
                        color: `${fg} !important`,
                    },
                });
            });

            // Re-apply active theme & font size whenever a chapter renders
            localRendition.on("rendered", () => {
                if (localRendition) {
                    applyEpubStyles(
                        localRendition,
                        themeRef.current,
                        fontSizeRef.current,
                    );
                }
            });

            applyEpubStyles(
                localRendition,
                themeRef.current,
                fontSizeRef.current,
            );

            await localRendition.display(currentLocation || undefined);
            if (active) {
                applyEpubStyles(
                    localRendition,
                    themeRef.current,
                    fontSizeRef.current,
                );
                setIsLoading(false);
            }

            // Text selection for highlight + comment + color
            localRendition.on("selected", (cfiRange: string, contents: any) => {
                const text = contents.window.getSelection()?.toString().trim();
                if (text) {
                    setPendingSelection({ cfiRange, quote: text });
                    setPendingComment("");
                }
            });

            localRendition.on("relocated", (location: Location) => {
                if (localBook && localBook.locations.length() > 0) {
                    const percent = localBook.locations.percentageFromCfi(
                        location.start.cfi,
                    );
                    saveLocation(location.start.cfi, percent);
                    const total = localBook.locations.length();
                    const current = Math.max(1, Math.round(percent * total));
                    setProgressText(
                        `${current}/${total} page (${Math.round(percent * 100)}%)`,
                    );
                } else {
                    saveLocation(location.start.cfi);
                }
            });

            await localBook.ready;
            const cacheKey = `${fileId}-locations`;
            const cachedLocations = await get<string>(cacheKey);
            if (cachedLocations) {
                localBook.locations.load(cachedLocations);
            } else {
                await localBook.locations.generate(1600);
                await set(cacheKey, localBook.locations.save());
            }

            const current = localRendition.currentLocation() as any;
            const cfi = current?.start?.cfi ?? current?.cfi;
            if (cfi && active) {
                const percent = localBook.locations.percentageFromCfi(cfi);
                const total = localBook.locations.length() || 100;
                const page = Math.max(1, Math.round(percent * total));
                setProgressText(
                    `${page}/${total} page (${Math.round(percent * 100)}%)`,
                );
            }
        };

        init();

        return () => {
            active = false;
            localRendition?.destroy();
            localBook?.destroy();
            renditionRef.current = null;
            bookRef.current = null;
        };
    }, [fileId, mimeType]);

    // 2. Sync EPUB highlight annotations
    useEffect(() => {
        const rendition = renditionRef.current;
        if (!rendition || isLoading) return;

        const blendMode =
            theme === "oled" || theme === "night" ? "screen" : "multiply";

        highlights.forEach((hl) => {
            if (!hl.cfiRange) return;
            try {
                rendition.annotations.remove(hl.cfiRange, "highlight");
                rendition.annotations.add(
                    "highlight",
                    hl.cfiRange,
                    { id: hl.id },
                    () => setShowNotes(true),
                    "thab-hl",
                    {
                        fill: HIGHLIGHT_COLORS[hl.color].hex,
                        "fill-opacity": "0.35",
                        "mix-blend-mode": blendMode,
                    },
                );
            } catch {
                // Section not active yet
            }
        });
    }, [highlights, isLoading, theme]);

    // 3. ResizeObserver for EPUB container
    useEffect(() => {
        const container = viewerRef.current;
        if (!container) return;

        let rafId = 0;
        const observer = new ResizeObserver(() => {
            cancelAnimationFrame(rafId);
            rafId = requestAnimationFrame(() => {
                if (renditionRef.current && container.clientWidth > 0) {
                    renditionRef.current.resize(
                        container.clientWidth,
                        container.clientHeight,
                    );
                }
            });
        });

        observer.observe(container);
        return () => {
            cancelAnimationFrame(rafId);
            observer.disconnect();
        };
    }, [navPosition]);

    // 4. Real-time theme & font size updates
    useEffect(() => {
        if (renditionRef.current) {
            applyEpubStyles(renditionRef.current, theme, fontSize);
        }
    }, [theme, fontSize]);

    // 5. In-book search (EPUB & PDF)
    const handleSearch = useCallback(
        async (e: React.FormEvent) => {
            e.preventDefault();
            const q = searchQuery.trim();
            if (!q) return;

            setIsSearching(true);
            setSearchResults([]);

            try {
                if (pdfBlob && pdfSearchFnRef.current) {
                    const hits = await pdfSearchFnRef.current(q);
                    setSearchResults(hits);
                    return;
                }

                const book = bookRef.current;
                if (!book) return;

                const results: SearchResultItem[] = [];
                const spineItems = (book.spine as any).spineItems || [];
                for (const item of spineItems) {
                    await item.load(book.load.bind(book));
                    const matches = item.find(q);
                    matches.forEach((m: any, index: number) => {
                        results.push({
                            id: `${item.index}-${index}`,
                            cfi: m.cfi,
                            excerpt: m.excerpt,
                        });
                    });
                    item.unload();
                }
                setSearchResults(results);
            } finally {
                setIsSearching(false);
            }
        },
        [searchQuery, pdfBlob],
    );

    const handleSaveEpubHighlight = () => {
        if (!pendingSelection) return;
        addHighlight({
            cfiRange: pendingSelection.cfiRange,
            quote: pendingSelection.quote,
            comment: pendingComment.trim(),
            color: pendingColor,
        });
        setPendingSelection(null);
        setPendingComment("");
    };

    const handleDeleteHighlightInReader = (id: string, cfiRange?: string) => {
        if (cfiRange && renditionRef.current) {
            try {
                renditionRef.current.annotations.remove(cfiRange, "highlight");
            } catch {
                // Ignore if not mounted
            }
        }
        removeHighlight(id);
    };

    const handleRegisterPdfSearch = useCallback(
        (fn: (q: string) => Promise<PdfSearchHit[]>) => {
            pdfSearchFnRef.current = fn;
        },
        [],
    );

    const handleRegisterPdfNav = useCallback(
        (nav: { prev: () => void; next: () => void }) => {
            pdfNavRef.current = nav;
        },
        [],
    );

    const themeClasses = {
        oled: "bg-[#000000] text-[#E5E5E5]",
        sepia: "bg-[#F4ECD8] text-[#2C221E]",
        night: "bg-[#1E293B] text-[#94A3B8]",
        light: "bg-[#D3D3D3] text-[#333333]",
    };

    const getWrapperPadding = () => {
        if (navPosition === "left") return "pl-4";
        if (navPosition === "right") return "pr-4";
        return "";
    };

    return (
        <div
            style={{ filter: `brightness(${brightness}%)` }}
            className={`min-h-screen w-screen overflow-hidden transition-colors duration-300 ${themeClasses[theme]}`}
        >
            {/* Top Bar */}
            <div
                className={`absolute top-0 left-0 w-full h-8 flex items-center justify-between px-4 z-40 backdrop-blur-md ${themeClasses[theme]} border-b border-current/15`}
            >
                <button
                    onClick={onClose}
                    className="font-bold uppercase tracking-wider text-[0.65rem]"
                >
                    &larr; Library
                </button>

                <span className="text-[0.65rem] font-bold tracking-widest truncate max-w-[38%]">
                    {isLoading ? "Loading..." : progressText}
                </span>

                <div className="flex items-center gap-3 text-[0.65rem] font-bold uppercase">
                    <button
                        onClick={() => {
                            setShowSearch((s) => !s);
                            setShowNotes(false);
                        }}
                    >
                        Search
                    </button>
                    <button
                        onClick={() => {
                            setShowNotes((s) => !s);
                            setShowSearch(false);
                        }}
                    >
                        Highlights ({highlights.length})
                    </button>
                    <button
                        onClick={handleDeleteCurrentBook}
                        className="text-red-500/85 hover:text-red-500"
                        title="Delete Book"
                    >
                        Delete
                    </button>
                </div>
            </div>

            {/* Main Viewer: PDF & EPUB share identical container geometry and BottomNav */}
            {pdfBlob ? (
                <div
                    className={`w-full transition-all duration-300 ${getWrapperPadding()}`}
                    style={{
                        height: "calc(100vh - 3rem)",
                        marginTop: "2rem",
                    }}
                >
                    <PdfCanvasViewer
                        blob={pdfBlob}
                        theme={theme}
                        initialPage={pdfPage}
                        onPageChange={savePdfPage}
                        onProgressText={setProgressText}
                        onAddHighlight={addHighlight}
                        jumpToPage={jumpToPdfPage}
                        onRegisterSearch={handleRegisterPdfSearch}
                        onRegisterNav={handleRegisterPdfNav}
                    />
                </div>
            ) : (
                <>
                    {isLoading && (
                        <div className="absolute inset-0 z-30 flex items-center justify-center">
                            <span className="animate-pulse text-sm">
                                Parsing book...
                            </span>
                        </div>
                    )}

                    <div
                        className={`w-full transition-all duration-300 ${getWrapperPadding()}`}
                        style={{
                            height: "calc(100vh - 3rem)",
                            marginTop: "2rem",
                        }}
                    >
                        <div ref={viewerRef} className="w-full h-full" />
                    </div>
                </>
            )}

            {/* Unified Navigation Bar for both EPUB and PDF */}
            <BottomNav
                position={navPosition}
                onPrev={() =>
                    pdfBlob
                        ? pdfNavRef.current?.prev()
                        : renditionRef.current?.prev()
                }
                onNext={() =>
                    pdfBlob
                        ? pdfNavRef.current?.next()
                        : renditionRef.current?.next()
                }
                onSettings={() => setShowSettings(true)}
                theme={theme}
            />

            {/* Highlight + Comment + Color Popover (EPUB) */}
            {pendingSelection && (
                <div className="fixed inset-x-4 bottom-16 z-50 max-w-md mx-auto p-4 rounded-2xl bg-neutral-900 text-white border border-white/15 shadow-2xl">
                    <p className="text-xs italic opacity-80 line-clamp-2 mb-2">
                        "{pendingSelection.quote}"
                    </p>
                    <input
                        type="text"
                        placeholder="Add a comment (optional)..."
                        value={pendingComment}
                        onChange={(e) => setPendingComment(e.target.value)}
                        className="w-full text-xs bg-black/60 border border-white/20 rounded-lg px-3 py-2 mb-3 focus:outline-none"
                    />
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            {(
                                Object.keys(
                                    HIGHLIGHT_COLORS,
                                ) as HighlightColor[]
                            ).map((colorKey) => (
                                <button
                                    key={colorKey}
                                    onClick={() => setPendingColor(colorKey)}
                                    className={`w-6 h-6 rounded-full border-2 transition-transform ${
                                        pendingColor === colorKey
                                            ? "border-white scale-110"
                                            : "border-transparent opacity-75"
                                    }`}
                                    style={{
                                        backgroundColor:
                                            HIGHLIGHT_COLORS[colorKey].hex,
                                    }}
                                />
                            ))}
                        </div>
                        <div className="flex gap-2 text-xs">
                            <button
                                onClick={() => setPendingSelection(null)}
                                className="px-3 py-1.5 rounded-lg opacity-70 hover:opacity-100"
                            >
                                Cancel
                            </button>
                            <button
                                onClick={handleSaveEpubHighlight}
                                className="px-3 py-1.5 rounded-lg bg-white text-black font-bold"
                            >
                                Save
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Search Drawer */}
            {showSearch && (
                <div className="fixed top-8 right-0 w-full sm:w-80 h-[calc(100vh-2rem)] z-50 bg-neutral-900/95 text-white p-4 border-l border-white/15 flex flex-col">
                    <div className="flex justify-between items-center mb-3">
                        <h3 className="text-xs font-bold uppercase tracking-wider">
                            Search in Book
                        </h3>
                        <button
                            onClick={() => setShowSearch(false)}
                            className="text-xs opacity-70"
                        >
                            Close
                        </button>
                    </div>
                    <form onSubmit={handleSearch} className="flex gap-2 mb-3">
                        <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Enter keyword..."
                            className="flex-1 text-xs bg-black/60 border border-white/20 rounded-lg px-2.5 py-1.5"
                        />
                        <button
                            type="submit"
                            disabled={isSearching}
                            className="px-3 py-1.5 rounded-lg bg-white text-black text-xs font-bold"
                        >
                            {isSearching ? "..." : "Find"}
                        </button>
                    </form>
                    <div className="flex-1 overflow-y-auto space-y-2">
                        {searchResults.length === 0 && !isSearching && (
                            <p className="text-xs opacity-50 italic">
                                Type a keyword to search.
                            </p>
                        )}
                        {searchResults.map((item) => (
                            <button
                                key={item.id}
                                onClick={() => {
                                    if (item.cfi)
                                        renditionRef.current?.display(item.cfi);
                                    if (item.page) setJumpToPdfPage(item.page);
                                    setShowSearch(false);
                                }}
                                className="w-full text-left p-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs leading-relaxed"
                            >
                                {item.excerpt}
                            </button>
                        ))}
                    </div>
                </div>
            )}

            {/* Highlights & Comments Drawer */}
            {showNotes && (
                <div className="fixed top-8 right-0 w-full sm:w-80 h-[calc(100vh-2rem)] z-50 bg-neutral-900/95 text-white p-4 border-l border-white/15 flex flex-col">
                    <div className="flex justify-between items-center mb-3">
                        <h3 className="text-xs font-bold uppercase tracking-wider">
                            Highlights ({highlights.length})
                        </h3>
                        <button
                            onClick={() => setShowNotes(false)}
                            className="text-xs opacity-70"
                        >
                            Close
                        </button>
                    </div>
                    <div className="flex-1 overflow-y-auto space-y-3">
                        {highlights.length === 0 && (
                            <p className="text-xs opacity-50 italic">
                                No highlights yet. Select text in the book to
                                highlight.
                            </p>
                        )}
                        {highlights.map((hl) => (
                            <div
                                key={hl.id}
                                className="p-3 rounded-xl bg-white/5 border border-white/10 space-y-2"
                            >
                                <div className="flex items-center gap-2">
                                    <span
                                        className="w-2.5 h-2.5 rounded-full shrink-0"
                                        style={{
                                            backgroundColor:
                                                HIGHLIGHT_COLORS[hl.color].hex,
                                        }}
                                    />
                                    <span className="text-[10px] font-bold uppercase tracking-wider opacity-50">
                                        {hl.page
                                            ? `Page ${hl.page}`
                                            : "Passage"}
                                    </span>
                                </div>
                                <button
                                    onClick={() => {
                                        if (hl.cfiRange)
                                            renditionRef.current?.display(
                                                hl.cfiRange,
                                            );
                                        if (hl.page) setJumpToPdfPage(hl.page);
                                        setShowNotes(false);
                                    }}
                                    className="text-left text-xs italic opacity-90 hover:underline block"
                                >
                                    "{hl.quote}"
                                </button>
                                <input
                                    type="text"
                                    value={hl.comment}
                                    placeholder="Add a comment..."
                                    onChange={(e) =>
                                        updateHighlight(hl.id, {
                                            comment: e.target.value,
                                        })
                                    }
                                    className="w-full text-[11px] bg-black/50 border border-white/15 rounded px-2 py-1"
                                />
                                <div className="flex items-center justify-between pt-1">
                                    <div className="flex gap-1.5">
                                        {(
                                            Object.keys(
                                                HIGHLIGHT_COLORS,
                                            ) as HighlightColor[]
                                        ).map((c) => (
                                            <button
                                                key={c}
                                                onClick={() =>
                                                    updateHighlight(hl.id, {
                                                        color: c,
                                                    })
                                                }
                                                className="w-3.5 h-3.5 rounded-full"
                                                style={{
                                                    backgroundColor:
                                                        HIGHLIGHT_COLORS[c].hex,
                                                }}
                                            />
                                        ))}
                                    </div>
                                    <button
                                        onClick={() =>
                                            handleDeleteHighlightInReader(
                                                hl.id,
                                                hl.cfiRange,
                                            )
                                        }
                                        className="text-[11px] text-red-400 hover:underline"
                                    >
                                        Delete
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {showSettings && (
                <SettingsModal
                    currentTheme={theme}
                    setTheme={setTheme}
                    currentFont={fontSize}
                    setFont={setFontSize}
                    brightness={brightness}
                    setBrightness={setBrightness}
                    navPosition={navPosition}
                    setNavPosition={setNavPosition}
                    onClose={() => setShowSettings(false)}
                />
            )}
        </div>
    );
};
