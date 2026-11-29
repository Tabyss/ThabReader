import type { BookMeta } from "../../../App";
import DriveBookItem from "./DriveBookItem";

interface DriveTabProps {
    driveBooks: BookMeta[];
    localBooks: BookMeta[];
    downloadingId: string | null;
    onDownloadBook: (book: BookMeta) => void;
}

const DriveTab: React.FC<DriveTabProps> = ({
    driveBooks,
    localBooks,
    downloadingId,
    onDownloadBook,
}) => {
    return (
        <div className="mt-4">
            <div className="mb-5">
                <p className="text-xs opacity-60 font-medium">
                    Only displays EPUB and PDF files from the{" "}
                    <strong>"Books"</strong> folder in your Google Drive.
                </p>
            </div>

            {driveBooks.length === 0 ? (
                <div className="h-40 flex items-center justify-center border-2 border-dashed border-current/40 rounded-2xl">
                    <p className="opacity-40 italic font-medium text-center text-sm px-4">
                        No books found in Google Drive. Click the Sync button
                        above to load your files.
                    </p>
                </div>
            ) : (
                <div className="flex flex-col gap-3">
                    {driveBooks.map((book) => (
                        <DriveBookItem
                            key={book.id}
                            book={book}
                            isDownloaded={localBooks.some(
                                (l) => l.id === book.id,
                            )}
                            isDownloading={downloadingId === book.id}
                            onDownload={onDownloadBook}
                        />
                    ))}
                </div>
            )}
        </div>
    );
};

export default DriveTab;
