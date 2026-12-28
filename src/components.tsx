import type { Plugin } from "@opencode/plugin/tui"
import type { BoxRenderable } from "@opentui/core"
import { createMemo, createSignal, For } from "solid-js"
import { waveColor, type ComposerColors } from "./composer.ts"
import type { Progress } from "./download.ts"
import type { Translate } from "./i18n.ts"
import type { IndicatorText } from "./indicator.ts"
import { sizeLabel } from "./settings.ts"

export function DownloadCard(props: { context: Plugin.Context; t: Translate; progress: Progress | undefined; cancel: () => void }) {
  const [hovered, setHovered] = createSignal(false)
  const theme = () => props.context.theme
  const accent = () => theme().text.action?.primary?.base ?? theme().text.base
  const ratio = () => props.progress?.total ? Math.min(1, props.progress.received / props.progress.total) : 0
  const filled = () => Math.floor(ratio() * 30)
  return (
    <box flexDirection="column" paddingX={2} paddingY={1} gap={1}>
      <text fg={theme().text.base}><b>{props.t("downloading")}</b> {props.progress?.label ?? ""}</text>
      <text fg={accent()}>{"━".repeat(filled())}<span style={{ fg: theme().text.muted }}>{"─".repeat(30 - filled())}</span> {Math.round(ratio() * 100)}%</text>
      <text fg={theme().text.muted}>{sizeLabel(props.progress?.received ?? 0)} / {sizeLabel(props.progress?.total ?? 0)}</text>
      <box flexDirection="row">
        <box paddingX={1} backgroundColor={hovered() ? theme().background?.raised?.max : theme().background?.raised?.high}
          onMouseOver={() => setHovered(true)} onMouseOut={() => setHovered(false)} onMouseDown={event => { event.stopPropagation(); props.cancel() }}>
          <text fg={theme().text.base}>{props.t("cancel")} <span style={{ fg: theme().text.muted }}>Esc</span></text>
        </box>
      </box>
    </box>
  )
}
/** The recording status for fields that have no model row to replace. */
export function StatusRow(props: { text: (width: number) => IndicatorText; colors: ComposerColors; recording: boolean }) {
  // OpenCode's side panel takes part of a wide screen, so the space is measured.
  let box: BoxRenderable | undefined
  const [width, setWidth] = createSignal(80)
  const text = createMemo(() => props.text(width() - 4))
  const live = () => props.recording ? props.colors.recording : props.colors.accent
  return (
    <box ref={element => { box = element }} onSizeChange={() => { if (box) setWidth(box.width) }} flexDirection="row" gap={1} height={1} paddingX={2}>
      <text fg={live()}>●</text>
      <text fg={props.colors.text}>{text().label}</text>
      <text fg={live()}><For each={[...text().meter]}>{symbol => <span style={{ fg: props.recording ? waveColor(symbol, props.colors) : live() }}>{symbol}</span>}</For></text>
      <text fg={props.colors.muted}>{[text().detail, text().keys].filter(Boolean).join("  ")}</text>
    </box>
  )
}
