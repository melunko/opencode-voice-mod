import { BoxRenderable, RGBA, StyledText, TextRenderable, fg, isRenderable, type CliRenderer } from "@opentui/core"
import { isPromptEditor, type PromptEditor } from "./prompt.ts"
import { loudness, type IndicatorText } from "./indicator.ts"

export interface ComposerColors { accent: RGBA; text: RGBA; muted: RGBA; recording: RGBA }

const blend = (from: RGBA, to: RGBA, part: number) => RGBA.fromValues(from.r + (to.r - from.r) * part, from.g + (to.g - from.g) * part, from.b + (to.b - from.b) * part, 1)
/** Quiet parts stay calm and loud ones glow. */
export function waveColor(symbol: string, colors: ComposerColors): RGBA {
  const level = loudness(symbol)
  return level < 0.4 ? blend(colors.muted, colors.accent, level / 0.4) : blend(colors.accent, colors.recording, (level - 0.4) / 0.6)
}

/** OpenCode composer compatibility boundary.
 * No public slot covers the row with the agent and model. While recording, this hides that row next to the
 * captured text field and draws the voice status in its place; core files and the selected model stay untouched. */
export class ComposerStatus {
  private wrapper?: BoxRenderable
  private original?: BoxRenderable
  private row?: BoxRenderable
  private parts: TextRenderable[] = []
  private view?: { text: (width: number) => IndicatorText; colors: ComposerColors; recording: boolean }
  constructor(private readonly renderer: CliRenderer) {}

  attach(editor: PromptEditor): boolean {
    if (!isPromptEditor(editor) || !isRenderable(editor)) return false
    const siblings = editor.parent?.getChildren()
    const index = siblings?.indexOf(editor) ?? -1
    const wrapper = siblings?.[index + 1]
    if (index < 0 || !(wrapper instanceof BoxRenderable) || wrapper.primaryAxis !== "row") return false
    if (this.wrapper === wrapper && this.original && !this.original.isDestroyed && this.row && !this.row.isDestroyed) return true
    this.close()
    const [original, ...others] = wrapper.getChildren()
    // Refuse unknown layouts rather than touching an unrelated row or another plugin.
    if (others.length || !(original instanceof BoxRenderable) || original.primaryAxis !== "row" || !original.visible) return false
    this.wrapper = wrapper
    this.original = original
    this.row = new BoxRenderable(this.renderer, { id: "voice-mod.composer-status", flexDirection: "row", gap: 1, flexGrow: 1, flexShrink: 1, minWidth: 0, height: 1, onSizeChange: () => this.paint() })
    this.parts = ["dot", "label", "meter", "detail", "keys"].map(id => new TextRenderable(this.renderer, { id: `voice-mod.composer-${id}`, content: "", flexShrink: 0, wrapMode: "none" }))
    for (const part of this.parts) this.row.add(part)
    original.visible = false
    wrapper.add(this.row)
    this.renderer.requestRender()
    return true
  }
  update(text: (width: number) => IndicatorText, colors: ComposerColors, recording: boolean) {
    this.view = { text, colors, recording }
    this.paint()
  }
  private paint() {
    if (!this.row || this.row.isDestroyed || !this.view) return
    const { colors, recording } = this.view
    // Leave room for the microphone button at the end of the row.
    const text = this.view.text((this.wrapper?.width || this.renderer.terminalWidth - 12) - 6)
    const content = ["●", text.label, text.meter, text.detail, text.keys]
    const color = [recording ? colors.recording : colors.accent, colors.text, recording ? colors.recording : colors.accent, colors.muted, colors.muted]
    this.parts.forEach((part, index) => { part.content = index === 2 && recording ? new StyledText([...content[2]!].map(symbol => fg(waveColor(symbol, colors))(symbol))) : content[index]!; part.visible = !!content[index]; part.fg = color[index]! })
    // OpenCode may refresh the hidden row while recording; it returns with its latest values.
    if (this.original && !this.original.isDestroyed) this.original.visible = false
  }
  close() {
    if (this.row && !this.row.isDestroyed) { this.row.parent?.remove(this.row); this.row.destroyRecursively() }
    if (this.original && !this.original.isDestroyed) this.original.visible = true
    this.wrapper = this.original = this.row = this.view = undefined
    this.parts = []
    if (!this.renderer.isDestroyed) this.renderer.requestRender()
  }
}
