import React, { useEffect, useRef, useState, useCallback } from "react";
import * as pdfjsLib from "pdfjs-dist";
import type {
    PDFDocumentProxy,
    PDFDocumentLoadingTask,
    RenderTask,
} from "pdfjs-dist";
import type { Theme } from "../hooks/useReaderState";
import {
    HIGHLIGHT_COLORS,
    type HighlightColor,
    type BookHighlight,
} from "../hooks/useHighlights";

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url,
).toString();

export type PdfFitMode = "fit-width" | "fit-page";

export interface PdfSearchHit {
    id: string;
    page: number;
    excerpt: string;
}

interface PdfCanvasViewerProps {
    blob: Blob;
    theme: Theme;
    initialPage: number;
    onPageChange: (page: number) => void;
    onProgressText: (text: string) => void;
    onAddHighlight: (
        item: Omit<BookHighlight, "id" | "bookId" | "createdAt">,
    ) => void;
    jumpToPage: number | null;
    onRegisterSearch?: (
        searchFn: (query: string) => Promise<PdfSearchHit[]>,
    ) => void;
}

const extractTextFromItems = (items: Array<unknown>): string =>
    items
        .map((item) =>
            typeof item === "object" && item !== null && "str" in item
                ? String((item as { str: unknown }).str)
                : "",
        )
        .join(" ");

export const PdfCanvasViewer: React.FC<PdfCanvasViewerProps> = ({
    blob,
    theme,
    initialPage,
    onPageChange,
    onProgressText,
    onAddHighlight,
    jumpToPage,
    onRegisterSearch,
}) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const renderTaskRef = useRef<RenderTask | null>(null);
    const textCacheRef = useRef(new Map<number, string>());

    const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
    const [pageNum, setPageNum] = useState<number>(initialPage || 1);
    const [numPages, setNumPages] = useState<number>(0);
    const [fitMode, setFitMode] = useState<PdfFitMode>("fit-width");
    const [zoom, setZoom] = useState<number>(1);
    const [currentPageText, setCurrentPageText] = useState<string>("");

    // Modal buat highlight/catatan PDF
    const [showNoteModal, setShowNoteModal] = useState(false);
    const [quoteText, setQuoteText] = useState("");
    const [commentText, setCommentText] = useState("");
    const [selectedColor, setSelectedColor] =
        useState<HighlightColor>("yellow");

    // 1. Load dokumen PDF sekali
    useEffect(() => {
        let active = true;
        let loadingTask: PDFDocumentLoadingTask | null = null;
        let docInstance: PDFDocumentProxy | null = null;
        textCacheRef.current.clear();

        const loadDoc = async () => {
            const buffer = await blob.arrayBuffer();
            if (!active) return;

            loadingTask = pdfjsLib.getDocument({ data: buffer });
            docInstance = await loadingTask.promise;

            if (!active) {
                await docInstance.cleanup();
                await loadingTask.destroy();
                return;
            }

            setPdfDoc(docInstance);
            setNumPages(docInstance.numPages);
            const validInitial = Math.min(
                Math.max(1, initialPage || 1),
                docInstance.numPages,
            );
            setPageNum(validInitial);
        };

        loadDoc();

        return () => {
            active = false;
            renderTaskRef.current?.cancel();
            void docInstance?.cleanup();
            void loadingTask?.destroy();
        };
    }, [blob]);

    // 2. Registrasi fungsi search ke ReaderView
    useEffect(() => {
        if (!pdfDoc || !onRegisterSearch) return;

        onRegisterSearch(async (query: string) => {
            const q = query.trim().toLowerCase();
            if (!q) return [];
            const hits: PdfSearchHit[] = [];

            for (let p = 1; p <= pdfDoc.numPages; p++) {
                let text = textCacheRef.current.get(p);
                if (text === undefined) {
                    const page = await pdfDoc.getPage(p);
                    const content = await page.getTextContent();
                    text = extractTextFromItems(content.items);
                    textCacheRef.current.set(p, text);
                }

                const idx = text.toLowerCase().indexOf(q);
                if (idx !== -1) {
                    const start = Math.max(0, idx - 45);
                    const end = Math.min(text.length, idx + q.length + 65);
                    hits.push({
                        id: `pdf-p${p}-${idx}`,
                        page: p,
                        excerpt: `Hal ${p}: ...${text.slice(start, end)}...`,
                    });
                }
            }
            return hits;
        });
    }, [pdfDoc, onRegisterSearch]);

    // 3. Sinkronisasi jumpToPage dari hasil search / drawer notes
    useEffect(() => {
        if (jumpToPage && jumpToPage >= 1 && jumpToPage <= numPages) {
            setPageNum(jumpToPage);
        }
    }, [jumpToPage, numPages]);

    // 4. Render hanya halaman aktif (efisien & responsif)
    const renderPage = useCallback(async () => {
        if (!pdfDoc || !canvasRef.current || !containerRef.current) return;

        renderTaskRef.current?.cancel();
        const page = await pdfDoc.getPage(pageNum);

        const baseViewport = page.getViewport({ scale: 1 });
        const availW = Math.max(240, containerRef.current.clientWidth - 32);
        const availH = Math.max(240, containerRef.current.clientHeight - 24);

        const baseScale =
            fitMode === "fit-width"
                ? availW / baseViewport.width
                : Math.min(
                      availW / baseViewport.width,
                      availH / baseViewport.height,
                  );

        const finalScale = Math.max(0.4, baseScale * zoom);
        const viewport = page.getViewport({ scale: finalScale });
        const dpr = window.devicePixelRatio || 1;

        const canvas = canvasRef.current;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        const task = page.render({
            canvas,
            canvasContext: ctx,
            viewport,
            transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
        });
        renderTaskRef.current = task;

        try {
            await task.promise;
            onPageChange(pageNum);
            onProgressText(
                `Hal ${pageNum}/${numPages} (${Math.round((pageNum / numPages) * 100)}%)`,
            );

            let cached = textCacheRef.current.get(pageNum);
            if (cached === undefined) {
                const content = await page.getTextContent();
                cached = extractTextFromItems(content.items);
                textCacheRef.current.set(pageNum, cached);
            }
            setCurrentPageText(cached);
        } catch (err: unknown) {
            const errorName =
                typeof err === "object" && err !== null && "name" in err
                    ? String((err as { name: unknown }).name)
                    : "";
            if (errorName !== "RenderingCancelledException") {
                console.error("Gagal render halaman PDF:", err);
            }
        }
    }, [
        pdfDoc,
        pageNum,
        numPages,
        fitMode,
        zoom,
        onPageChange,
        onProgressText,
    ]);

    useEffect(() => {
        renderPage();
    }, [renderPage]);

    // ResizeObserver agar alignment tetap presisi saat ukuran layar berubah
    useEffect(() => {
        const el = containerRef.current;
        if (!el) return;
        let raf = 0;
        const ro = new ResizeObserver(() => {
            cancelAnimationFrame(raf);
            raf = requestAnimationFrame(() => renderPage());
        });
        ro.observe(el);
        return () => {
            cancelAnimationFrame(raf);
            ro.disconnect();
        };
    }, [renderPage]);

    const canvasFilter =
        theme === "oled" || theme === "night"
            ? "invert(0.88) hue-rotate(180deg) contrast(0.95)"
            : theme === "sepia"
              ? "sepia(0.26) contrast(0.96)"
              : "none";

    return (
        <div className="flex flex-col h-full w-full">
            {/* Toolbar PDF Alignment & Zoom */}
            <div className="flex flex-wrap items-center justify-center gap-2 py-1.5 px-3 border-b border-current/15 text-xs">
                <button
                    onClick={() =>
                        setFitMode((m) =>
                            m === "fit-width" ? "fit-page" : "fit-width",
                        )
                    }
                    className="px-2.5 py-1 rounded-lg border border-current/25 font-semibold"
                >
                    {fitMode === "fit-width" ? "Fit Width" : "Fit Page"}
                </button>

                <div className="flex items-center gap-1">
                    <button
                        onClick={() =>
                            setZoom((z) => Math.max(0.6, +(z - 0.1).toFixed(1)))
                        }
                        className="px-2 py-1 rounded border border-current/25 font-bold"
                    >
                        -
                    </button>
                    <span className="w-11 text-center font-mono">
                        {Math.round(zoom * 100)}%
                    </span>
                    <button
                        onClick={() =>
                            setZoom((z) => Math.min(2.2, +(z + 0.1).toFixed(1)))
                        }
                        className="px-2 py-1 rounded border border-current/25 font-bold"
                    >
                        +
                    </button>
                </div>

                <button
                    onClick={() => {
                        setQuoteText(currentPageText.slice(0, 220));
                        setCommentText("");
                        setShowNoteModal(true);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-500/40 font-semibold"
                >
                    + Highlight Halaman
                </button>
            </div>

            {/* Canvas Container Rata Tengah */}
            <div
                ref={containerRef}
                className="flex-1 overflow-auto flex justify-center items-start p-3 sm:p-5"
            >
                <canvas
                    ref={canvasRef}
                    style={{ filter: canvasFilter }}
                    className="shadow-xl rounded-xs transition-all duration-150"
                />
            </div>

            {/* Footer Navigasi Halaman */}
            <div className="flex items-center justify-center gap-4 py-2 border-t border-current/15 text-xs font-bold">
                <button
                    disabled={pageNum <= 1}
                    onClick={() => setPageNum((p) => Math.max(1, p - 1))}
                    className="px-3 py-1 rounded-lg border border-current/25 disabled:opacity-30"
                >
                    &larr; Prev
                </button>
                <span>
                    {pageNum} / {numPages || "-"}
                </span>
                <button
                    disabled={pageNum >= numPages}
                    onClick={() => setPageNum((p) => Math.min(numPages, p + 1))}
                    className="px-3 py-1 rounded-lg border border-current/25 disabled:opacity-30"
                >
                    Next &rarr;
                </button>
            </div>

            {/* Modal Tambah Highlight & Komentar PDF */}
            {showNoteModal && (
                <div className="fixed inset-x-4 bottom-14 z-50 max-w-md mx-auto p-4 rounded-2xl bg-neutral-900 text-white border border-white/15 shadow-2xl">
                    <p className="text-xs font-semibold opacity-75 mb-1.5">
                        Kutipan Teks (Halaman {pageNum}):
                    </p>
                    <textarea
                        rows={3}
                        value={quoteText}
                        onChange={(e) => setQuoteText(e.target.value)}
                        placeholder="Tempel atau edit kalimat yang ingin di-highlight..."
                        className="w-full text-xs bg-black/60 border border-white/20 rounded-lg p-2 mb-2"
                    />
                    <input
                        type="text"
                        value={commentText}
                        onChange={(e) => setCommentText(e.target.value)}
                        placeholder="Tambahkan komentar..."
                        className="w-full text-xs bg-black/60 border border-white/20 rounded-lg px-2.5 py-1.5 mb-3"
                    />
                    <div className="flex items-center justify-between">
                        <div className="flex gap-2">
                            {(
                                Object.keys(
                                    HIGHLIGHT_COLORS,
                                ) as HighlightColor[]
                            ).map((colorKey) => (
                                <button
                                    key={colorKey}
                                    onClick={() => setSelectedColor(colorKey)}
                                    className={`w-6 h-6 rounded-full border-2 ${
                                        selectedColor === colorKey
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
                                onClick={() => setShowNoteModal(false)}
                                className="px-3 py-1.5 opacity-75 hover:opacity-100"
                            >
                                Batal
                            </button>
                            <button
                                onClick={() => {
                                    if (!quoteText.trim()) return;
                                    onAddHighlight({
                                        page: pageNum,
                                        quote: quoteText.trim(),
                                        comment: commentText.trim(),
                                        color: selectedColor,
                                    });
                                    setShowNoteModal(false);
                                }}
                                className="px-3 py-1.5 rounded-lg bg-white text-black font-bold"
                            >
                                Simpan
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};
