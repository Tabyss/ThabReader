import ePub, { type Book } from "epubjs";
import * as pdfjsLib from "pdfjs-dist";
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from "pdfjs-dist";
import { get, set } from "idb-keyval";
import { useState, useEffect } from "react";
import type { BookMeta } from "../../../App";
import { RiDeleteBin5Line } from "react-icons/ri";

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url,
).toString();

const computeProgress = (book: BookMeta): number => {
    const savedProgress = localStorage.getItem(`${book.id}-progress`);
    if (savedProgress !== null) {
        let parsed = parseFloat(savedProgress);
        if (!Number.isNaN(parsed)) {
            if (parsed > 0 && parsed <= 1) {
                parsed = parsed * 100;
            }
            return Math.max(0, Math.min(100, Math.round(parsed)));
        }
    }

    if (book.mimeType.includes("pdf")) {
        const page = Number(localStorage.getItem(`${book.id}-pdf-page`)) || 0;
        const total = Number(localStorage.getItem(`${book.id}-pdf-total`)) || 0;
        if (page > 0 && total > 0) {
            return Math.max(0, Math.min(100, Math.round((page / total) * 100)));
        }
    }

    return 0;
};

const LocalBookCard: React.FC<{
    book: BookMeta;
    onClick: () => void;
    onDelete: (e: React.MouseEvent) => void;
}> = ({ book, onClick, onDelete }) => {
    const [coverUrl, setCoverUrl] = useState<string | null>(null);
    const [progress, setProgress] = useState<number>(() =>
        computeProgress(book),
    );

    const isPdf = book.mimeType.includes("pdf");
    const cleanTitle = book.name.replace(/\.[^/.]+$/, "");

    useEffect(() => {
        setProgress(computeProgress(book));
    }, [book]);

    useEffect(() => {
        let isMounted = true;
        let epubBook: Book | null = null;
        let pdfTask: PDFDocumentLoadingTask | null = null;
        let pdfDoc: PDFDocumentProxy | null = null;
        const coverCacheKey = `${book.id}-cover`;

        const loadCover = async () => {
            try {
                // 1. Check cached thumbnail in IndexedDB first
                const cachedCover = await get<string>(coverCacheKey);
                if (cachedCover) {
                    if (isMounted) setCoverUrl(cachedCover);
                    return;
                }

                const blob = await get<Blob>(book.id);
                if (!blob || !isMounted) return;

                if (isPdf) {
                    // 2. Render Page 1 of PDF into a lightweight JPEG thumbnail
                    const buffer = await blob.arrayBuffer();
                    if (!isMounted) return;

                    const version = pdfjsLib.version;
                    pdfTask = pdfjsLib.getDocument({
                        data: new Uint8Array(buffer),
                        wasmUrl: `https://cdn.jsdelivr.net/npm/pdfjs-dist@${version}/wasm/`,
                        cMapUrl: `https://cdn.jsdelivr.net/npm/pdfjs-dist@${version}/cmaps/`,
                        cMapPacked: true,
                        standardFontDataUrl: `https://cdn.jsdelivr.net/npm/pdfjs-dist@${version}/standard_fonts/`,
                    });

                    pdfDoc = await pdfTask.promise;
                    if (!isMounted) return;

                    const page = await pdfDoc.getPage(1);
                    const baseViewport = page.getViewport({ scale: 1 });
                    const scale = 320 / baseViewport.width;
                    const viewport = page.getViewport({ scale });

                    const canvas = document.createElement("canvas");
                    canvas.width = Math.floor(viewport.width);
                    canvas.height = Math.floor(viewport.height);
                    const ctx = canvas.getContext("2d");

                    if (ctx) {
                        await page.render({
                            canvas,
                            canvasContext: ctx,
                            viewport,
                        }).promise;

                        const dataUrl = canvas.toDataURL("image/jpeg", 0.8);
                        await set(coverCacheKey, dataUrl);
                        if (isMounted) setCoverUrl(dataUrl);
                    }
                } else {
                    // 3. Extract EPUB cover and cache as DataURL
                    const arrayBuffer = await blob.arrayBuffer();
                    if (!isMounted) return;

                    epubBook = ePub(arrayBuffer);
                    const rawUrl = await epubBook.coverUrl();
                    if (rawUrl && isMounted) {
                        const res = await fetch(rawUrl);
                        const coverBlob = await res.blob();
                        const reader = new FileReader();
                        reader.onloadend = async () => {
                            const base64 =
                                typeof reader.result === "string"
                                    ? reader.result
                                    : null;
                            if (base64) {
                                await set(coverCacheKey, base64);
                                if (isMounted) setCoverUrl(base64);
                            }
                        };
                        reader.readAsDataURL(coverBlob);
                    }
                }
            } catch (error) {
                console.error("Failed to load cover:", error);
            }
        };

        void loadCover();

        return () => {
            isMounted = false;
            epubBook?.destroy();
            void pdfDoc?.cleanup();
            void pdfTask?.destroy();
        };
    }, [book.id, isPdf]);

    return (
        <div
            onClick={onClick}
            className="group relative flex flex-col border border-current/25 bg-current/3 hover:bg-current/7 rounded-2xl overflow-hidden cursor-pointer transition-all duration-300"
        >
            <button
                onClick={onDelete}
                className="absolute top-2 right-2 z-20 p-1.5 bg-red-500/90 hover:bg-red-600 text-white rounded-full opacity-90 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity duration-200"
                title="Delete Book"
            >
                <RiDeleteBin5Line size={14} />
            </button>

            <div className="relative aspect-2/3 w-full bg-current/5 border-b border-current/15 flex items-center justify-center overflow-hidden">
                {coverUrl ? (
                    <>
                        <img
                            src={coverUrl}
                            alt={cleanTitle}
                            onError={() => setCoverUrl(null)}
                            className="w-full h-full object-cover object-top opacity-90 group-hover:opacity-100 group-hover:scale-[1.03] transition-all duration-300"
                        />
                        <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-black/70 text-white text-[0.6rem] font-bold uppercase tracking-widest">
                            {isPdf ? "PDF" : "EPUB"}
                        </span>
                    </>
                ) : (
                    <div className="w-full h-full p-4 flex flex-col justify-between text-left select-none">
                        <span className="self-start px-2 py-0.5 rounded border border-current/25 text-[0.6rem] font-bold uppercase tracking-widest opacity-60">
                            {isPdf ? "PDF" : "EPUB"}
                        </span>
                        <p className="text-xs sm:text-sm font-bold leading-snug line-clamp-4 wrap-break-word opacity-85">
                            {cleanTitle}
                        </p>
                        <div className="w-8 h-0.5 bg-current/30 rounded-full" />
                    </div>
                )}
            </div>

            <div className="p-3 flex flex-col flex-1 justify-between z-10">
                <h3
                    className="font-semibold text-xs sm:text-sm line-clamp-2 mb-2.5"
                    title={cleanTitle}
                >
                    {cleanTitle}
                </h3>
                <div className="w-full mt-auto">
                    <div className="flex justify-between text-[10px] font-bold uppercase tracking-wider opacity-60 mb-1">
                        <span>
                            {progress > 0
                                ? progress >= 100
                                    ? "Finished"
                                    : "Reading"
                                : "New"}
                        </span>
                        <span>{progress}%</span>
                    </div>
                    <div className="w-full h-1.5 bg-current/15 rounded-full overflow-hidden">
                        <div
                            className="h-full bg-current rounded-full transition-all duration-500 ease-out"
                            style={{ width: `${progress}%` }}
                        />
                    </div>
                </div>
            </div>
        </div>
    );
};

export default LocalBookCard;
