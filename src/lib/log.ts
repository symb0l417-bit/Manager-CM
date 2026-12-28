export function connectionLog(message: string) {
  const text = message.replace(/[\r\n]+/g, " ").slice(0, 500);
  const api = (window as Window & { electronAPI?: { log?: (line: string) => Promise<unknown> } }).electronAPI;
  void api?.log?.(text)?.catch(() => undefined);
}
