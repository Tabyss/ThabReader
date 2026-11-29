import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import { TextLayer } from 'pdfjs-dist';
import type {
  PDFDocumentProxy,
  PDFDocumentLoadingTask,
  RenderTask,
} from 'pdfjs-dist';
import type { Theme } from '../hooks/useReaderState';
import {
  HIGHLIGHT_COLORS,
  type HighlightColor,
  type BookHighlight,
} from '../hooks/useHighlights';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

export type PdfFitMode = 'fit-width' | 'fit-page';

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
  onAddHighlight: (item: Omit<BookHighlight, 'id' | 'bookId' | 'createdAt'>) => void;
  jumpToPage: number | null;
  onRegisterSearch?: (searchFn: (query: string) => Promise<PdfSearchHit[]>) => void;
  onRegisterNav?: (nav: { prev: () => void; next: () => void }) => void;
}

const extractTextFromItems = (items: Array<unknown>): string =>
  items
    .map((item) =>
      typeof item === 'object' && item !== null && 'str' in item
        ? String((item as { str: unknown }).str)
        : ''
    )
    .join(' ');

export const PdfCanvasViewer: React.FC<PdfCanvasViewerProps> = ({
  blob,
  theme,
  initialPage,
  onPageChange,
  onProgressText,
  onAddHighlight,
  jumpToPage,
  onRegisterSearch,
  onRegisterNav,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textLayerRef = useRef<HTMLDivElement>(null);
  const renderTaskRef = useRef<RenderTask | null>(null);
  const textCacheRef = useRef(new Map<number, string>());

  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [pageNum, setPageNum] = useState<number>(initialPage || 1);
  const [numPages, setNumPages] = useState<number>(0);
  const [fitMode, setFitMode] = useState<PdfFitMode>('fit-width');
  const [zoom, setZoom] = useState<number>(1);
  const [renderError, setRenderError] = useState<string | null>(null);

  // Direct text selection popover state (matching EPUB highlight UX)
  const [selectedQuote, setSelectedQuote] = useState<string>('');
  const [commentText, setCommentText] = useState<string>('');
  const [selectedColor, setSelectedColor] = useState<HighlightColor>('yellow');

  // 1. Load PDF document with proper font & CMap configuration so text never renders blank
  useEffect(() => {
    let active = true;
    let loadingTask: PDFDocumentLoadingTask | null = null;
    let docInstance: PDFDocumentProxy | null = null;
    textCacheRef.current.clear();
    setRenderError(null);

    const loadDoc = async () => {
      try {
        const buffer = await blob.arrayBuffer();
        if (!active) return;

        const pdfjsVersion = pdfjsLib.version || '5.0.0';
        loadingTask = pdfjsLib.getDocument({
          data: buffer,
          cMapUrl: `https://unpkg.com/pdfjs-dist@${pdfjsVersion}/cmaps/`,
          cMapPacked: true,
          standardFontDataUrl: `https://unpkg.com/pdfjs-dist@${pdfjsVersion}/standard_fonts/`,
          useSystemFonts: true,
        });

        docInstance = await loadingTask.promise;

        if (!active) {
          await docInstance.cleanup();
          await loadingTask.destroy();
          return;
        }

        setPdfDoc(docInstance);
        setNumPages(docInstance.numPages);
        const validInitial = Math.min(Math.max(1, initialPage || 1), docInstance.numPages);
        setPageNum(validInitial);
      } catch (err) {
        if (active) {
          console.error('Failed to load PDF:', err);
          setRenderError('Failed to parse PDF document.');
        }
      }
    };

    void loadDoc();

    return () => {
      active = false;
      renderTaskRef.current?.cancel();
      void docInstance?.cleanup();
      void loadingTask?.destroy();
    };
  }, [blob]);

  // 2. Register Prev / Next controls to shared BottomNav (same as EPUB)
  useEffect(() => {
    if (!onRegisterNav) return;
    onRegisterNav({
      prev: () => setPageNum((p) => Math.max(1, p - 1)),
      next: () => setPageNum((p) => Math.min(numPages || 1, p + 1)),
    });
  }, [onRegisterNav, numPages]);

  // 3. Register full-text search to ReaderView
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
            excerpt: `Page ${p}: ...${text.slice(start, end)}...`,
          });
        }
      }
      return hits;
    });
  }, [pdfDoc, onRegisterSearch]);

  // 4. Sync jumpToPage from Search or Highlights drawer
  useEffect(() => {
    if (jumpToPage && jumpToPage >= 1 && jumpToPage <= numPages) {
      setPageNum(jumpToPage);
    }
  }, [jumpToPage, numPages]);

  // 5. Render Canvas + Selectable TextLayer
  const renderPage = useCallback(async () => {
    if (!pdfDoc || !canvasRef.current || !containerRef.current) return;

    renderTaskRef.current?.cancel();
    const page = await pdfDoc.getPage(pageNum);

    const baseViewport = page.getViewport({ scale: 1 });
    const availW = Math.max(240, containerRef.current.clientWidth - 24);
    const availH = Math.max(240, containerRef.current.clientHeight - 16);

    const baseScale =
      fitMode === 'fit-width'
        ? availW / baseViewport.width
        : Math.min(availW / baseViewport.width, availH / baseViewport.height);

    const finalScale = Math.max(0.4, baseScale * zoom);
    const viewport = page.getViewport({ scale: finalScale });
    const dpr = window.devicePixelRatio || 1;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    canvas.width = Math.floor(viewport.width * dpr);
    canvas.height = Math.floor(viewport.height * dpr);
    canvas.style.width = `${Math.floor(viewport.width)}px`;
    canvas.style.height = `${Math.floor(viewport.height)}px`;

    // Paint clean white page background before rendering glyphs so transparent text never disappears
    ctx.save();
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.restore();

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
      onProgressText(`${pageNum}/${numPages} page (${Math.round((pageNum / numPages) * 100)}%)`);

      const textContent = await page.getTextContent();
      const extracted = extractTextFromItems(textContent.items);
      textCacheRef.current.set(pageNum, extracted);

      // Render selectable transparent TextLayer directly over the canvas
      if (textLayerRef.current) {
        textLayerRef.current.innerHTML = '';
        textLayerRef.current.style.width = `${Math.floor(viewport.width)}px`;
        textLayerRef.current.style.height = `${Math.floor(viewport.height)}px`;
        textLayerRef.current.style.setProperty('--scale-factor', `${finalScale}`);

        const textLayer = new TextLayer({
          textContentSource: textContent,
          container: textLayerRef.current,
          viewport,
        });
        await textLayer.render();
      }
    } catch (err: unknown) {
      const errorName =
        typeof err === 'object' && err !== null && 'name' in err
          ? String((err as { name: unknown }).name)
          : '';
      if (errorName !== 'RenderingCancelledException') {
        console.error('PDF render error:', err);
      }
    }
  }, [pdfDoc, pageNum, numPages, fitMode, zoom, onPageChange, onProgressText]);

  useEffect(() => {
    void renderPage();
  }, [renderPage]);

  // ResizeObserver for seamless layout adjustment when BottomNav position changes
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    let raf = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => void renderPage());
    });
    ro.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [renderPage]);

  // Capture drag-selected text from TextLayer
  const handleTextSelection = () => {
    const selection = window.getSelection()?.toString().trim();
    if (selection && selection.length > 1) {
      setSelectedQuote(selection);
      setCommentText('');
    }
  };

  const canvasFilter =
    theme === 'oled' || theme === 'night'
      ? 'invert(0.9) hue-rotate(180deg) contrast(1.05)'
      : theme === 'sepia'
      ? 'sepia(0.25) contrast(0.98)'
      : 'none';

  return (
    <div className="flex flex-col h-full w-full relative">
      {/* Compact Fit & Zoom Controls matching minimalist reader UI */}
      <div className="flex items-center justify-center gap-2 py-1 px-3 border-b border-current/15 text-[0.65rem] font-bold uppercase tracking-wider">
        <button
          onClick={() => setFitMode((m) => (m === 'fit-width' ? 'fit-page' : 'fit-width'))}
          className="px-2.5 py-0.5 rounded border border-current/25 hover:bg-current/10"
        >
          {fitMode === 'fit-width' ? 'Fit Width' : 'Fit Page'}
        </button>

        <button
          onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.1).toFixed(1)))}
          className="px-2 py-0.5 rounded border border-current/25 hover:bg-current/10"
        >
          -
        </button>
        <span className="w-10 text-center font-mono">{Math.round(zoom * 100)}%</span>
        <button
          onClick={() => setZoom((z) => Math.min(2.2, +(z + 0.1).toFixed(1)))}
          className="px-2 py-0.5 rounded border border-current/25 hover:bg-current/10"
        >
          +
        </button>
      </div>

      {/* Centered Canvas + Selectable Text Layer */}
      <div
        ref={containerRef}
        onMouseUp={handleTextSelection}
        onTouchEnd={handleTextSelection}
        className="flex-1 overflow-auto flex justify-center items-start p-2 sm:p-4"
      >
        {renderError ? (
          <div className="my-auto text-xs opacity-70">{renderError}</div>
        ) : (
          <div className="relative shadow-lg">
            <canvas
              ref={canvasRef}
              style={{ filter: canvasFilter }}
              className="block rounded-xs"
            />
            <div
              ref={textLayerRef}
              className="pdf-text-layer absolute inset-0 overflow-hidden select-text leading-none"
            />
          </div>
        )}
      </div>

      {/* Inline styles for PDF.js TextLayer positioning & transparent selection */}
      <style>{`
        .pdf-text-layer span,
        .pdf-text-layer br {
          color: transparent;
          position: absolute;
          white-space: pre;
          cursor: text;
          transform-origin: 0% 0%;
        }
        .pdf-text-layer ::selection {
          background: rgba(250, 204, 21, 0.35);
        }
      `}</style>

      {/* Highlight + Comment + Color Popover (identical to EPUB) */}
      {selectedQuote && (
        <div className="fixed inset-x-4 bottom-16 z-50 max-w-md mx-auto p-4 rounded-2xl bg-neutral-900 text-white border border-white/15 shadow-2xl">
          <p className="text-xs italic opacity-80 line-clamp-2 mb-2">
            "{selectedQuote}"
          </p>
          <input
            type="text"
            placeholder="Add a comment (optional)..."
            value={commentText}
            onChange={(e) => setCommentText(e.target.value)}
            className="w-full text-xs bg-black/60 border border-white/20 rounded-lg px-3 py-2 mb-3 focus:outline-none"
          />
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              {(Object.keys(HIGHLIGHT_COLORS) as HighlightColor[]).map((colorKey) => (
                <button
                  key={colorKey}
                  onClick={() => setSelectedColor(colorKey)}
                  className={`w-6 h-6 rounded-full border-2 transition-transform ${
                    selectedColor === colorKey
                      ? 'border-white scale-110'
                      : 'border-transparent opacity-75'
                  }`}
                  style={{ backgroundColor: HIGHLIGHT_COLORS[colorKey].hex }}
                />
              ))}
            </div>
            <div className="flex gap-2 text-xs">
              <button
                onClick={() => {
                  setSelectedQuote('');
                  window.getSelection()?.removeAllRanges();
                }}
                className="px-3 py-1.5 rounded-lg opacity-70 hover:opacity-100"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  onAddHighlight({
                    page: pageNum,
                    quote: selectedQuote,
                    comment: commentText.trim(),
                    color: selectedColor,
                  });
                  setSelectedQuote('');
                  setCommentText('');
                  window.getSelection()?.removeAllRanges();
                }}
                className="px-3 py-1.5 rounded-lg bg-white text-black font-bold"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};