import type { BookMeta } from "../App";

const SCOPES = "https://www.googleapis.com/auth/drive.readonly";
const GIS_SCRIPT_SRC = "https://accounts.google.com/gsi/client";

const ALLOWED_MIME_TYPES = new Set(["application/epub+zip", "application/pdf"]);
const MAX_FILE_SIZE_BYTES = 150 * 1024 * 1024; // 150 MB

export type DriveErrorCode =
    | "AUTH_EXPIRED"
    | "AUTH_CANCELLED"
    | "INVALID_FILE"
    | "NETWORK_ERROR";

export class DriveServiceError extends Error {
    code: DriveErrorCode;

    constructor(message: string, code: DriveErrorCode) {
        super(message);
        this.name = "DriveServiceError";
        this.code = code;
    }
}

const getClientId = (): string => {
    const raw =
        import.meta.env.VITE_GOOGLE_CLIENT_ID ||
        import.meta.env.GOOGLE_CLIENT_ID ||
        "";
    return String(raw).trim();
};

const ensureGoogleGisReady = (): Promise<void> => {
    if ((window as any).google?.accounts?.oauth2) {
        return Promise.resolve();
    }

    return new Promise((resolve, reject) => {
        const existing = document.querySelector<HTMLScriptElement>(
            `script[src="${GIS_SCRIPT_SRC}"]`,
        );

        if (existing) {
            existing.addEventListener("load", () => resolve(), { once: true });
            existing.addEventListener(
                "error",
                () => reject(new Error("GIS_LOAD_FAILED")),
                { once: true },
            );
            return;
        }

        const script = document.createElement("script");
        script.src = GIS_SCRIPT_SRC;
        script.async = true;
        script.defer = true;
        script.onload = () => resolve();
        script.onerror = () => reject(new Error("GIS_LOAD_FAILED"));
        document.head.appendChild(script);
    });
};

const escapeDriveQueryValue = (value: string): string => {
    return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
};

const assertDriveResponse = (response: Response, fallbackMessage: string) => {
    if (response.status === 401 || response.status === 403) {
        throw new DriveServiceError(
            "Google Drive session expired or permission denied.",
            "AUTH_EXPIRED",
        );
    }
    if (!response.ok) {
        throw new DriveServiceError(
            `${fallbackMessage} (HTTP ${response.status})`,
            "NETWORK_ERROR",
        );
    }
};

export const initGoogleAuth = async (
    onSuccess: (token: string) => void,
    onError?: (error: DriveServiceError) => void,
) => {
    const clientId = getClientId();
    if (!clientId) {
        onError?.(
            new DriveServiceError(
                "GOOGLE_CLIENT_ID is empty in build. Check Vercel Environment Variables and redeploy.",
                "NETWORK_ERROR",
            ),
        );
        return;
    }

    try {
        await ensureGoogleGisReady();
    } catch {
        onError?.(
            new DriveServiceError(
                "Failed to load Google Sign-In script (check internet connection or disable ad-blocker).",
                "NETWORK_ERROR",
            ),
        );
        return;
    }

    const googleApi = (window as any).google;
    if (!googleApi?.accounts?.oauth2) {
        onError?.(
            new DriveServiceError(
                "Google OAuth2 library is not available in window.google.",
                "NETWORK_ERROR",
            ),
        );
        return;
    }

    let isSettled = false;
    const timeoutId = window.setTimeout(() => {
        if (!isSettled) {
            isSettled = true;
            onError?.(
                new DriveServiceError(
                    "Google authentication cancelled or timed out.",
                    "AUTH_CANCELLED",
                ),
            );
        }
    }, 60000);

    const client = googleApi.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: SCOPES,
        callback: (response: any) => {
            if (isSettled) return;
            isSettled = true;
            window.clearTimeout(timeoutId);

            if (response?.error || !response?.access_token) {
                onError?.(
                    new DriveServiceError(
                        response?.error_description ||
                            "Google authentication failed or was cancelled.",
                        "AUTH_CANCELLED",
                    ),
                );
                return;
            }

            onSuccess(response.access_token);
        },
        error_callback: () => {
            if (isSettled) return;
            isSettled = true;
            window.clearTimeout(timeoutId);
            onError?.(
                new DriveServiceError(
                    "Google Sign-In popup was closed before completion.",
                    "AUTH_CANCELLED",
                ),
            );
        },
    });

    client.requestAccessToken({ prompt: "" });
};

export const fetchDriveFiles = async (
    token: string,
    folderName: string = "Books",
): Promise<{ files: BookMeta[] }> => {
    const safeFolderName = escapeDriveQueryValue(folderName.trim() || "Books");
    const folderQuery = `mimeType='application/vnd.google-apps.folder' and name='${safeFolderName}' and trashed=false`;

    const folderResponse = await fetch(
        `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(folderQuery)}&fields=files(id,name)&pageSize=5`,
        { headers: { Authorization: `Bearer ${token}` } },
    );
    assertDriveResponse(folderResponse, "Failed to locate folder in Google Drive");

    const folderData = await folderResponse.json();
    if (!folderData.files || folderData.files.length === 0) {
        console.warn(`Folder "${folderName}" not found in Google Drive.`);
        return { files: [] };
    }

    const folderId = escapeDriveQueryValue(String(folderData.files[0].id));
    const fileQuery = `'${folderId}' in parents and (mimeType='application/epub+zip' or mimeType='application/pdf') and trashed=false`;

    const fileResponse = await fetch(
        `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(fileQuery)}&fields=files(id,name,mimeType)&orderBy=name`,
        { headers: { Authorization: `Bearer ${token}` } },
    );
    assertDriveResponse(fileResponse, "Failed to fetch book list");

    const fileData = await fileResponse.json();
    const sanitizedFiles: BookMeta[] = (fileData.files || [])
        .filter((f: any) => ALLOWED_MIME_TYPES.has(f.mimeType))
        .map((f: any) => ({
            id: String(f.id),
            name: String(f.name),
            mimeType: String(f.mimeType),
        }));

    return { files: sanitizedFiles };
};

export const downloadDriveFile = async (
    token: string,
    fileId: string,
): Promise<Blob> => {
    if (!/^[a-zA-Z0-9_-]+$/.test(fileId)) {
        throw new DriveServiceError(
            "Invalid file ID format.",
            "INVALID_FILE",
        );
    }

    const metaResponse = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=size,mimeType`,
        { headers: { Authorization: `Bearer ${token}` } },
    );
    assertDriveResponse(metaResponse, "Failed to check file metadata");

    const meta = await metaResponse.json();
    if (!ALLOWED_MIME_TYPES.has(meta.mimeType)) {
        throw new DriveServiceError(
            "Unsupported file type. Only EPUB and PDF are allowed.",
            "INVALID_FILE",
        );
    }

    const fileSize = Number(meta.size || 0);
    if (fileSize > MAX_FILE_SIZE_BYTES) {
        throw new DriveServiceError(
            "File size exceeds the 150 MB limit.",
            "INVALID_FILE",
        );
    }

    const response = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
        { headers: { Authorization: `Bearer ${token}` } },
    );
    assertDriveResponse(response, "Failed to download file from Google Drive");

    const rawBlob = await response.blob();
    return new Blob([rawBlob], { type: meta.mimeType });
};