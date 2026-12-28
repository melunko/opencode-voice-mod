import { BoxRenderable, RGBA, TextRenderable, isRenderable, type CliRenderer, type Renderable } from "@opentui/core"
import { isPromptEditor, type PromptEditor } from "./prompt.ts"
import type { Style } from "./settings.ts"
import type { VoiceState } from "./voice.ts"

/** OpenCode composer compatibility boundary.
 * The variant (`xhigh`) lives in PromptMetadataRow, which has no public slot.
 * Append the microphone as the last child of that model cluster, immediately to its right. */
export const MIC_ICON = "🎤"

export interface MicColors {
  accent: RGBA
  text: RGBA
  muted: RGBA
  warning: RGBA
  surface: RGBA
  hover: RGBA
}

export function micColors(theme: {
  text: {
    base: RGBA
    muted: RGBA
    action?: { primary?: { base?: RGBA } }
    feedback?: { warning?: { base?: RGBA } }
  }
  background?: { raised?: { base?: RGBA; high?: RGBA; max?: RGBA } }
}): MicColors {
  const fallback = RGBA.fromHex("#2c2c38")
  const raised = theme.background?.raised
  return {
    accent: theme.text.action?.primary?.base ?? theme.text.base,
    text: theme.text.base,
    muted: theme.text.muted,
    warning: theme.text.feedback?.warning?.base ?? theme.text.action?.primary?.base ?? theme.text.base,
    surface: raised?.high ?? raised?.base ?? fallback,
    hover: raised?.max ?? raised?.high ?? RGBA.fromHex("#3a3a48"),
  }
}

export class ContextMicDock {
  private readonly chips = new Map<Renderable, MicChip>()
  private timers: NodeJS.Timeout[] = []
  private closed = false
  constructor(
    private readonly renderer: CliRenderer,
    private readonly colors: () => MicColors,
    private readonly phase: () => VoiceState["phase"],
    private readonly style: () => Style,
    private readonly activate: () => void,
  ) {}

  start() {
    this.sync()
    for (const delay of [50, 200, 600]) this.timers.push(setTimeout(() => this.sync(), delay))
    this.timers.push(setInterval(() => this.sync(), 1000))
    for (const timer of this.timers) timer.unref?.()
    this.renderer.on("resize", this.sync)
  }

  readonly sync = () => {
    if (this.closed || this.renderer.isDestroyed) return
    try { this.place() } catch { /* An unfamiliar footer must not take down the TUI. */ }
  }

  private place() {
    const targets = findTargets(this.renderer.root)
    const seen = new Set<Renderable>()
    for (const target of targets) {
      seen.add(target.key)
      let chip = this.chips.get(target.key)
      if (!chip || chip.destroyed) {
        chip?.destroy()
        chip = new MicChip(this.renderer, this.activate)
        this.chips.set(target.key, chip)
      }
      if (chip.appendTo(target.parent)) chip.paint(this.phase(), this.colors(), this.style())
    }
    for (const [key, chip] of this.chips) {
      if (seen.has(key) && !key.isDestroyed) continue
      chip.destroy()
      this.chips.delete(key)
    }
  }

  close() {
    this.closed = true
    for (const timer of this.timers) clearTimeout(timer)
    this.timers = []
    this.renderer.off("resize", this.sync)
    for (const chip of this.chips.values()) chip.destroy()
    this.chips.clear()
  }
}

class MicChip {
  readonly box: BoxRenderable
  private readonly label: TextRenderable
  private hovered = false
  private anchor?: Renderable
  constructor(renderer: CliRenderer, private readonly press: () => void) {
    this.box = new BoxRenderable(renderer, {
      id: "voice-mod.mic",
      height: 1,
      flexGrow: 0,
      flexShrink: 0,
      marginLeft: 1,
      paddingLeft: 1,
      paddingRight: 1,
      focusable: false,
      onMouseOver: () => { this.hovered = true; this.repaint() },
      onMouseOut: () => { this.hovered = false; this.repaint() },
      onMouseDown: event => {
        event.stopPropagation()
        event.preventDefault()
        if (this.anchor) focusPromptNear(this.anchor)
        this.press()
      },
      onMouseUp: event => { event.stopPropagation(); event.preventDefault() },
    })
    this.label = new TextRenderable(renderer, { id: "voice-mod.mic.label", content: MIC_ICON, wrapMode: "none", flexShrink: 0 })
    this.box.add(this.label)
  }
  get destroyed() { return this.box.isDestroyed }
  appendTo(parent: BoxRenderable): boolean {
    if (parent.isDestroyed || parent.primaryAxis !== "row") return false
    this.anchor = parent
    if (parent.getChildren().at(-1) === this.box) return true
    parent.add(this.box)
    return parent.getChildren().at(-1) === this.box
  }
  paint(phase: VoiceState["phase"], colors: MicColors, style: Style) {
    if (this.box.isDestroyed) return
    this.last = { phase, colors, style }
    const recording = phase === "recording"
    this.label.content = recording ? "■" : phase !== "idle" ? "…" : style === "minimal" ? "mic" : MIC_ICON
    this.label.fg = recording ? colors.warning : phase !== "idle" || this.hovered ? colors.accent : colors.text
    this.box.backgroundColor = recording || this.hovered ? colors.hover : colors.surface
  }
  private last?: { phase: VoiceState["phase"]; colors: MicColors; style: Style }
  private repaint() { if (this.last) this.paint(this.last.phase, this.last.colors, this.last.style) }
  destroy() {
    if (this.box.isDestroyed) return
    this.box.parent?.remove(this.box)
    this.box.destroyRecursively()
  }
}

function findTargets(root: Renderable) {
  const targets: { key: Renderable; parent: BoxRenderable }[] = []
  walk(root, node => {
    if (!isPromptEditor(node) || !isRenderable(node) || node.visible === false) return
    const siblings = node.parent?.getChildren() ?? []
    const wrapper = siblings[siblings.indexOf(node) + 1]
    if (!(wrapper instanceof BoxRenderable) || wrapper.primaryAxis !== "row" || wrapper.visible === false) return
    const parent = micParent(wrapper)
    if (!parent || targets.some(target => target.key === wrapper)) return
    targets.push({ key: wrapper, parent })
  })
  return targets
}

function micParent(wrapper: BoxRenderable) {
  const children = wrapper.getChildren().filter(child => child.id !== "voice-mod.mic")
  const status = children.find(child => child.id === "voice-mod.composer-status")
  const original = children.find((child): child is BoxRenderable => child instanceof BoxRenderable && child.id !== "voice-mod.composer-status")
  if (status instanceof BoxRenderable && status.visible !== false && original?.visible === false) return status
  if (!original || original.visible === false) return
  return modelCluster(original) ?? original
}

function modelCluster(row: BoxRenderable) {
  const nested = row.getChildren().filter((child): child is BoxRenderable => child instanceof BoxRenderable && child.primaryAxis === "row" && child.id !== "voice-mod.mic")
  return nested.at(-1)
}

function walk(node: Renderable, visit: (node: Renderable) => void) {
  if (!node || node.isDestroyed) return
  try { visit(node) } catch { return }
  let nested: Renderable[] = []
  try { nested = node.getChildren?.() ?? [] } catch { return }
  for (const child of nested) if (child) walk(child, visit)
}

export function focusPromptNear(anchor: Renderable) {
  let current: Renderable | undefined = anchor
  for (let depth = 0; depth < 8 && current; depth++, current = current.parent ?? undefined) {
    const editor = findEditor(current)
    if (!editor) continue
    const focusable = editor as PromptEditor & { focus?: () => void }
    if (!focusable.focused) focusable.focus?.()
    return focusable.focused
  }
  return false
}

function findEditor(root: Renderable) {
  let fallback: PromptEditor | undefined
  let focused: PromptEditor | undefined
  walk(root, node => {
    if (!isPromptEditor(node)) return
    if (node.focused) focused = node
    else if (!fallback) fallback = node
  })
  return focused ?? fallback
}
