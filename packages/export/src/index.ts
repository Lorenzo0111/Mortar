import { writeLitematic, writeMcfunction, writeStructureNbt } from "./formats.js";
import { toJsonDump } from "./json.js";
import { writeSchem } from "./schem.js";
import type { FillEmpty, Structure } from "./structure.js";

export * from "./nbt.js";
export * from "./structure.js";
export * from "./schem.js";
export * from "./formats.js";
export * from "./json.js";

export const FORMATS = ["schem", "nbt", "litematic", "mcfunction", "json"] as const;
export type ExportFormat = (typeof FORMATS)[number];

export const FORMAT_EXTENSIONS: Record<ExportFormat, string> = {
  schem: ".schem",
  nbt: ".nbt",
  litematic: ".litematic",
  mcfunction: ".mcfunction",
  json: ".json",
};

export interface ExportOptions {
  fillEmpty?: FillEmpty;
  sourceMap?: boolean;
  /** Extra fields for the JSON dump (e.g. stats). */
  extra?: Record<string, unknown>;
}

/** Serializes a structure in any supported format. */
export function exportAs(s: Structure, format: ExportFormat, options: ExportOptions = {}): Uint8Array {
  switch (format) {
    case "schem": return writeSchem(s, { fillEmpty: options.fillEmpty, sourceMap: options.sourceMap });
    case "nbt": return writeStructureNbt(s, { fillEmpty: options.fillEmpty });
    case "litematic": return writeLitematic(s);
    case "mcfunction": return new TextEncoder().encode(writeMcfunction(s, { fillEmpty: options.fillEmpty }));
    case "json": return new TextEncoder().encode(toJsonDump(s, options.extra));
  }
}
