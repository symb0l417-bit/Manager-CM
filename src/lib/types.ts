export type Role = string;

export type RoleDef = {
  id: string;
  name: string;
  access: string[];
};
export type Tone = "sky" | "lilac" | "peach" | "mint";
export type StorageKind = "personal" | "shared" | "archive";
export type Status = "draft" | "progress" | "review" | "done";
export type AppId = "photoshop" | "premiere" | "aftereffects" | "blender" | "vscode" | (string & {});
export type CoverSource = "auto" | "capture" | "upload";
export type ViewId = "home" | "projects" | "storage" | "files" | "settings" | "chat";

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
  iconId?: string;
  useCanvas?: boolean;
  templateSource?: string;
  templateUrl?: string;
};

export type Version = {
  id: string;
  label: string;
  createdAt: string;
  note: string;
  files: string[];
};

export type Comment = {
  id: string;
  userId: string;
  text: string;
  createdAt: string;
};

export type ProjectEvent = {
  id: string;
  at: string;
  userId: string;
  text: string;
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
  groupIds?: string[];
  cover: string | null;
  coverSource: CoverSource | null;
  archived: boolean;
  homeVaultId?: string;
  versions: Version[];
  files: string[];
  workingFile?: string | null;
  comments?: Comment[];
  tags?: string[];
  dueAt?: string | null;
  openedBy?: { userId: string; at: string } | null;
  history?: ProjectEvent[];
};

export type CanvasPreset = {
  id: string;
  name: string;
  width: number;
  height: number;
  dpi?: number;
};

export type ExtraProgram = {
  id: string;
  name: string;
  ext: string;
  exportKind: "photoshop" | "premiere" | "aftereffects" | "blender" | "none";
};

export type CoverSourceId = "video" | "psd" | "shell" | "image";

export type CoverRule = {
  id: string;
  source: CoverSourceId;
  apps: string[];
};

export type IconAsset = { id: string; name: string; svg: string };

export type TeamGroup = {
  id: string;
  name: string;
  memberIds: string[];
};

export type Settings = {
  theme: "light" | "dark";
  accent: string;
  customAccent?: string;
  folderPattern: string;
  archivePath: string;
  filesPath?: string;
  chatPath?: string;
  openOnCreate: boolean;
  appPaths: Record<AppId, string>;
  appEnabled: Record<AppId, boolean>;
  canvasPresets: CanvasPreset[];
  canvasPresetId: string;
  extraPrograms?: ExtraProgram[];
  workExtOrder?: string[];
  icons?: IconAsset[];
  fileIcons?: Record<string, string>;
  coverRules?: CoverRule[];
  tagCatalog?: string[];
  roles?: RoleDef[];
  groups?: TeamGroup[];
};

export type BoardReminder = {
  amount: number;
  unit: "minute" | "hour" | "day";
};

export type BoardItem = {
  id: string;
  day: string;
  kind: "task" | "note";
  text: string;
  done?: boolean;
  time?: string | null;
  reminders?: BoardReminder[];
  repeat?: "" | "day" | "week" | "month" | "year";
  every?: number;
  weekdays?: number[];
  monthMode?: "date" | "weekday";
  until?: string | null;
  count?: number | null;
  doneDays?: string[];
  scope: "local" | "team";
  groupIds?: string[];
  userId: string;
  createdAt: string;
};

export type ChatAttachment = {
  id: string;
  name: string;
  path: string;
  mime: string;
  size: number;
};

export type ChatRead = { folder: string; userId: string; at: string };

export type ChatReaction = { emoji: string; userId: string };

export type ChatMessage = {
  id: string;
  fromId: string;
  toId: string;
  text: string;
  projectId?: string | null;
  createdAt: string;
  editedAt?: string | null;
  replyTo?: string | null;
  attachments?: ChatAttachment[];
  reactions?: ChatReaction[];
};

export type Filters = {
  query: string;
  status: Status | "all" | "archived";
  assigneeId: string | "all";
  typeId: string | "all";
  dateFrom: string;
  dateTo: string;
  sort: "updated" | "updatedAsc" | "created" | "name" | "due";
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
  | { kind: "crop"; projectId: string; src: string }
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
  iconId?: string;
  useCanvas?: boolean;
  templateSource?: string;
  templateUrl?: string;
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
  status: "progress",
  assigneeId: "all",
  typeId: "all",
  dateFrom: "",
  dateTo: "",
  sort: "updated",
  vaultId: "all",
};
