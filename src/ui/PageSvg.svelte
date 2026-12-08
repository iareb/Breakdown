<script lang="ts">
  // A page drawn from the shapes its PDF page prints. The SVG's units are millimetres; each text
  // is placed where the PDF places it and stretched to the width Helvetica gives it, so lines
  // break and end as in the PDF even where the system's font differs a little.
  import type { Color, PaintStyle, Shape } from '../core/canvas.ts'

  let {
    shapes,
    width,
    height,
    label = '',
  }: { shapes: Shape[]; width: number; height: number; label?: string } = $props()

  const rgb = (c: Color) => `rgb(${c.map((v) => Math.round(v * 255)).join(' ')})`
  const fill = (s: PaintStyle) => (s.fill ? rgb(s.fill) : 'none')
  const stroke = (s: PaintStyle) => (s.stroke ? rgb(s.stroke) : 'none')
  const strokeWidth = (s: PaintStyle) => (s.stroke ? (s.lineWidth ?? 0.3) : 0)
  const dash = (s: PaintStyle) => (s.stroke && s.dash ? s.dash.join(' ') : undefined)
</script>

<svg viewBox="0 0 {width} {height}" role="img" aria-label={label}>
  <rect class="sheet" {width} {height} />
  {#each shapes as s, i (i)}
    {#if s.kind === 'rect'}
      <rect
        x={s.x}
        y={s.y}
        width={s.w}
        height={s.h}
        fill={fill(s.style)}
        stroke={stroke(s.style)}
        stroke-width={strokeWidth(s.style)}
        stroke-dasharray={dash(s.style)}
      />
    {:else if s.kind === 'ellipse'}
      <ellipse
        cx={s.cx}
        cy={s.cy}
        rx={s.rx}
        ry={s.ry}
        fill={fill(s.style)}
        stroke={stroke(s.style)}
        stroke-width={strokeWidth(s.style)}
        stroke-dasharray={dash(s.style)}
      />
    {:else if s.kind === 'polygon'}
      <polygon
        points={s.points.map((p) => p.join(',')).join(' ')}
        fill={fill(s.style)}
        stroke={stroke(s.style)}
        stroke-width={strokeWidth(s.style)}
      />
    {:else if s.width > 0}
      <text
        x={s.x}
        y={s.y}
        font-size={s.size}
        font-weight={s.bold ? 'bold' : 'normal'}
        font-style={s.italic ? 'italic' : 'normal'}
        fill={rgb(s.color)}
        textLength={s.width}
        lengthAdjust="spacingAndGlyphs"
      >
        {s.text}
      </text>
    {/if}
  {/each}
</svg>

<style>
  svg {
    display: block;
    width: 100%;
    height: auto;
    font-family: Helvetica, Arial, 'Liberation Sans', sans-serif;
  }

  .sheet {
    fill: #fff;
  }

  text {
    white-space: pre;
  }
</style>
