// This small compatibility boundary uses the renderer exposed by the V2 CLI plugin API.
// Never search another input, use the clipboard, simulate keystrokes or submit a prompt.
import { normalizeTranscript } from "./transcript.ts"
export interface PromptEditor {
  traits?: { owner?: string; role?: string; status?: string }
  isDestroyed: boolean
  focused: boolean
  plainText: string
  gotoBufferEnd(): void
  clearSelection?(): void
  insertText(text: string): void
  cursorOffset?: number
  getSelection?(): { start: number; end: number } | null
  setSelection?(start: number, end: number): void
  deleteSelection?(): boolean
}
/** The field for your own answer when the agent asks a question. It has no owner or role. */
export function isAnswerEditor(value: unknown): boolean {
  return (value as Partial<PromptEditor> | null)?.traits?.status === "ANSWER"
}
export function isPromptEditor(value: unknown): value is PromptEditor {
  const editor = value as Partial<PromptEditor> | null
  return !!editor && (editor.traits?.owner === "opencode" && editor.traits.role === "prompt" && editor.traits.status !== "SHELL" || isAnswerEditor(editor)) && !editor.isDestroyed
    && typeof editor.insertText === "function" && typeof editor.gotoBufferEnd === "function"
    && typeof editor.plainText === "string"
}
export function appendTranscript(editor: PromptEditor, text: string): boolean {
  const cleaned = normalizeTranscript(text)
  if (!cleaned || !isPromptEditor(editor)) return false
  editor.clearSelection?.()
  editor.gotoBufferEnd()
  const separator = editor.plainText && !/\s$/.test(editor.plainText) ? " " : ""
  editor.insertText(separator + cleaned)
  return true
}

type InlineEditor = PromptEditor & {
  cursorOffset: number
  getSelection(): { start: number; end: number } | null
  setSelection(start: number, end: number): void
  deleteSelection(): boolean
}
export function supportsInlinePreview(editor: PromptEditor): editor is InlineEditor {
  return typeof editor.cursorOffset === "number" && typeof editor.getSelection === "function"
    && typeof editor.setSelection === "function" && typeof editor.deleteSelection === "function"
}

/** Own only the temporary suffix, never reset the buffer or touch existing attachments. */
export class PromptDraft {
  private readonly base: string
  private expected: string
  private suffix = ""
  private start?: number
  private closed = false
  private conflicted = false
  constructor(private readonly editor: InlineEditor) {
    this.base = this.expected = editor.plainText
  }
  preview(text: string): boolean { return this.replace(text) }
  commit(text: string): boolean {
    const written = this.replace(text)
    this.closed = true
    return written
  }
  rollback(): boolean {
    if (this.closed) return false
    const removed = this.replace("")
    this.closed = true
    return removed
  }
  private replace(text: string): boolean {
    if (this.closed || this.conflicted || !isPromptEditor(this.editor)) return false
    if (this.editor.plainText !== this.expected) { this.conflicted = true; return false }
    const cleaned = normalizeTranscript(text)
    const next = cleaned ? (this.base && !/\s$/.test(this.base) ? " " : "") + cleaned : ""
    if (next === this.suffix) return true
    const cursor = this.editor.cursorOffset
    const selection = this.editor.getSelection()
    // Selecting the live suffix signals that the user may be about to edit it.
    if (this.start !== undefined && selection && Math.max(selection.start, selection.end) > this.start) {
      this.conflicted = true
      return false
    }
    this.editor.clearSelection?.()
    this.editor.gotoBufferEnd()
    const end = this.editor.cursorOffset
    this.start ??= end // Native display offsets correctly handle emoji, CJK, and newlines.
    if (end < this.start) { this.conflicted = true; return false }
    if (end > this.start) this.editor.setSelection(this.start, end)
    if (next) this.editor.insertText(next)
    else this.editor.deleteSelection()
    this.suffix = next
    this.expected = this.base + next
    if (this.editor.plainText !== this.expected) { this.conflicted = true; return false }
    if (selection && Math.max(selection.start, selection.end) <= this.start) {
      this.editor.cursorOffset = cursor
      this.editor.setSelection(selection.start, selection.end)
    } else if (cursor !== end && cursor <= this.start) this.editor.cursorOffset = cursor
    else this.editor.gotoBufferEnd()
    return true
  }
}
