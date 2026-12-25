export type Role = "admin" | "user";
export type Tone = "sky" | "lilac" | "peach" | "mint";
export type StorageKind = "personal" | "shared" | "archive";
export type Status = "draft" | "progress" | "review" | "done";
export type AppId = "photoshop" | "premiere" | "aftereffects" | "blender" | "vscode";
export type CoverSource = "auto" | "capture" | "upload";
export type ViewId = "home" | "projects" | "storage" | "files" | "settings";

export type Person = {
  id: string;
  name: string;
  email: string;
  role: Role;
  password: string;
  tone: Tone;
  title: string;
};

export type Vault = {
  id: string;
  name: string;
  path: string;
  kind: StorageKind;
  tone: Tone;
  memberIds: string[];
  disabled?: boolean;
};

export type ProjectType = {
  id: string;
  name: string;
  appId: AppId;
  templateFile: string;
  tone: Tone;
  folderPattern: string;
  versioning: boolean;
  versionPattern: string;
};

export type Version = {
  id: string;
  label: string;
  createdAt: string;
  note: string;
  files: string[];
};

export type Project = {
  id: string;
  name: string;
  typeId: string;
  vaultId: string;
  folderName: string;
  status: Status;
  createdAt: string;
  updatedAt: string;
  assigneeIds: string[];
  cover: string | null;
  coverSource: CoverSource | null;
  archived: boolean;
  homeVaultId?: string;
  versions: Version[];
  files: string[];
  workingFile?: string | null;
};

export type CanvasPreset = {
  id: string;
  name: string;
  width: number;
  height: number;
};

export type Settings = {
  theme: "light" | "dark";
  accent: string;
  customAccent?: string;
  folderPattern: string;
  archivePath: string;
  openOnCreate: boolean;
  appPaths: Record<AppId, string>;
  appEnabled: Record<AppId, boolean>;
  canvasPresets: CanvasPreset[];
  canvasPresetId: string;
};

export type Filters = {
  query: string;
  status: Status | "all" | "archived";
  assigneeId: string | "all";
  typeId: string | "all";
  date: "all" | "week" | "month";
  sort: "updated" | "updatedAsc" | "created" | "name";
  vaultId: string | "all";
};

export type Modal =
  | { kind: "create"; vaultId?: string }
  | { kind: "preview"; projectId: string }
  | { kind: "capture"; projectId: string }
  | { kind: "move"; ids: string[] }
  | { kind: "delete"; ids: string[] }
  | { kind: "launched"; projectId: string; path?: string }
  | { kind: "type"; typeId?: string }
  | { kind: "vault"; vaultId?: string }
  | { kind: "import"; vaultId: string }
  | { kind: "working"; projectId: string }
  | { kind: "user"; userId?: string };

export type TypeInput = {
  id?: string;
  name: string;
  appId: AppId;
  templateFile: string;
  tone: Tone;
  folderPattern: string;
  versioning: boolean;
  versionPattern: string;
};

export type VaultInput = {
  id?: string;
  name: string;
  path: string;
  kind: StorageKind;
  tone: Tone;
  memberIds: string[];
};

export type UserInput = {
  id?: string;
  name: string;
  email: string;
  password?: string;
  role: Role;
  title: string;
  tone: Tone;
  vaultIds: string[];
};

export const defaultFilters: Filters = {
  query: "",
  status: "all",
  assigneeId: "all",
  typeId: "all",
  date: "all",
  sort: "updated",
  vaultId: "all",
};
