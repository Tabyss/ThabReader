import React, { useMemo, useState } from 'react';
import {
  HIGHLIGHT_COLORS,
  type BookHighlight,
  type HighlightColor,
} from '../../../hooks/useHighlights';

export interface ShelfHighlightItem extends BookHighlight {
  bookName: string;
  mimeType: string;
}

interface HighlightsTabProps {
  highlights: ShelfHighlightItem[];
  onJumpToHighlight: (item: ShelfHighlightItem) => void;
  onUpdateHighlight: (
    bookId: string,
    highlightId: string,
    patch: Partial<Pick<BookHighlight, 'comment' | 'color'>>
  ) => void;
  onDeleteHighlight: (bookId: string, highlightId: string) => void;
}

const HighlightsTab: React.FC<HighlightsTabProps> = ({
  highlights,
  onJumpToHighlight,
  onUpdateHighlight,
  onDeleteHighlight,
}) => {
  const [colorFilter, setColorFilter] = useState<HighlightColor | 'all'>('all');

  const filtered = useMemo(() => {
    if (colorFilter === 'all') return highlights;
    return highlights.filter((h) => h.color === colorFilter);
  }, [highlights, colorFilter]);

  if (highlights.length === 0) {
    return (
      <div className="h-40 flex items-center justify-center border-2 border-dashed border-current/40 rounded-2xl mt-6">
        <p className="opacity-45 italic font-medium text-center text-sm px-4">
          Belum ada highlight tersimpan. Buka buku dan blok kalimat untuk mulai menandai.
        </p>
      </div>
    );
  }

  return (
    <div className="mt-4 space-y-4">
      {/* Filter Warna Highlight */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={() => setColorFilter('all')}
          className={`px-3 py-1 rounded-full text-xs font-bold border transition-all ${
            colorFilter === 'all'
              ? 'bg-current/15 border-current'
              : 'border-current/20 opacity-60 hover:opacity-100'
          }`}
        >
          Semua ({highlights.length})
        </button>

        {(Object.keys(HIGHLIGHT_COLORS) as HighlightColor[]).map((colorKey) => {
          const count = highlights.filter((h) => h.color === colorKey).length;
          return (
            <button
              key={colorKey}
              onClick={() => setColorFilter(colorKey)}
              className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border transition-all ${
                colorFilter === colorKey
                  ? 'bg-current/15 border-current'
                  : 'border-current/20 opacity-65 hover:opacity-100'
              }`}
            >
              <span
                className="w-2.5 h-2.5 rounded-full"
                style={{ backgroundColor: HIGHLIGHT_COLORS[colorKey].hex }}
              />
              {HIGHLIGHT_COLORS[colorKey].label} ({count})
            </button>
          );
        })}
      </div>

      {/* Daftar Kartu Highlight */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filtered.map((item) => (
          <div
            key={item.id}
            className="p-4 rounded-2xl bg-current/5 border border-current/15 border-l-4 flex flex-col justify-between gap-3"
            style={{ borderLeftColor: HIGHLIGHT_COLORS[item.color].hex }}
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 text-[11px] opacity-65 font-semibold">
                <span className="truncate">{item.bookName}</span>
                <span className="shrink-0">
                  {item.page ? `Hal. ${item.page}` : 'EPUB'}
                </span>
              </div>

              <button
                onClick={() => onJumpToHighlight(item)}
                className="text-left text-sm italic leading-relaxed hover:underline block"
              >
                "{item.quote}"
              </button>

              <input
                type="text"
                value={item.comment}
                placeholder="Tambahkan catatan atau komentar..."
                onChange={(e) =>
                  onUpdateHighlight(item.bookId, item.id, { comment: e.target.value })
                }
                className="w-full text-xs bg-current/5 border border-current/15 rounded-lg px-2.5 py-1.5 focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-current/10">
              <div className="flex items-center gap-1.5">
                {(Object.keys(HIGHLIGHT_COLORS) as HighlightColor[]).map((c) => (
                  <button
                    key={c}
                    onClick={() => onUpdateHighlight(item.bookId, item.id, { color: c })}
                    title={HIGHLIGHT_COLORS[c].label}
                    className={`w-4 h-4 rounded-full transition-transform ${
                      item.color === c ? 'scale-125 ring-2 ring-current' : 'opacity-70'
                    }`}
                    style={{ backgroundColor: HIGHLIGHT_COLORS[c].hex }}
                  />
                ))}
              </div>

              <div className="flex items-center gap-3 text-xs font-semibold">
                <button
                  onClick={() => onJumpToHighlight(item)}
                  className="opacity-80 hover:opacity-100 hover:underline"
                >
                  Buka di Buku &rarr;
                </button>
                <button
                  onClick={() => onDeleteHighlight(item.bookId, item.id)}
                  className="text-red-500 hover:underline"
                >
                  Hapus
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default HighlightsTab;