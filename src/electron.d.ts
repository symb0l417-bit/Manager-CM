export {};

declare global {
  interface Window {
    electronAPI?: {
      getVersion: () => Promise<string>;
      log: (message: string) => Promise<boolean>;
      getPlatform: () => Promise<string>;
      pickDirectory: () => Promise<string | null>;
      pickProgram: () => Promise<string | null>;
      pickFile: () => Promise<string | null>;
      openInApp: (input: { program: string; file?: string }) => Promise<{ ok: boolean; error?: string }>;
      openDefault: (file: string) => Promise<{ ok: boolean; error?: string }>;
      exportPhotoshop: (program: string) => Promise<{ ok: boolean; dataUrl?: string; error?: string }>;
      listDir: (input: { root: string; folder: string }) => Promise<{
        ok: boolean;
        error?: string;
        entries?: Array<{ name: string; relative: string; kind: "file" | "dir"; size?: number; children?: unknown[] }>;
      }>;
      scanProjects: (root: string) => Promise<{
        ok: boolean;
        error?: string;
        folders?: Array<{ name: string; files: string[]; versions: { label: string; files: string[] }[]; updatedAt: string }>;
      }>;
      writeTree: (input: {
        root: string;
        folder: string;
        files: { relative: string; content: string }[];
        canvas?: { width: number; height: number; dpi?: number };
      }) => Promise<string>;
      moveFolder: (input: { root: string; folder: string; archive: string }) => Promise<{ ok: boolean; error?: string }>;
      copyVersion: (input: {
        root: string;
        folder: string;
        label: string;
        files: string[];
      }) => Promise<{ ok: boolean; files?: string[]; error?: string }>;
    };
  }
}
