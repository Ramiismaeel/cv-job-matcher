import { de, type Messages } from "./de";

/** Active UI messages. Single locale for v1; swap for a locale lookup later. */
export const t: Messages = de;

/** Replace `{name}` placeholders in a message. */
export function format(message: string, values: Record<string, string | number>): string {
  return message.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );
}
