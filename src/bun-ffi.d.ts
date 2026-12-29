// The few parts of Bun's FFI used by windows-mic.ts, so the project needs no Bun types.
declare module "bun:ffi" {
  type Type = "u32" | "u64" | "i32" | "i16" | "ptr"
  export function dlopen(library: string, symbols: Record<string, { args: Type[]; returns: Type }>): { symbols: Record<string, (...args: (number | bigint | null)[]) => number> }
  export function ptr(data: ArrayBufferView): number
  export function toArrayBuffer(pointer: number, offset: number, length: number): ArrayBuffer
  export class JSCallback { constructor(run: (...args: number[]) => number, types: { args: Type[]; returns: Type }); readonly ptr: number; close(): void }
}
