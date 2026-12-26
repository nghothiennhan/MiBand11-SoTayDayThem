# Design System — Sổ Tay Dạy Thêm (Mi Band 11 + Web Simulator)

> Generated following **ui-ux-pro-max** principles: *Minimalism & Swiss Style* + *Productivity Tool (Flat Design + Micro-interactions)* + *OLED Wearable Ergonomics*.

## 1. Core UX Principles (Anti-Clutter & Readability)
- **One Screen = One Primary Task:** Split dense check-in controls into a focused 2-step flow on the 212×520 capsule screen (`session` for live timer/check-in → dedicated `finish` screen for extra minutes + note tag + status).
- **Minimum Touch Targets (`ux-guidelines #22`):** Primary CTAs `48px–56px` tall; secondary pills `42px–46px` tall; stepper buttons `82×52px` (`-5p` / `+5p`); minimum `8px` spacing (`ux-guidelines #23`) between interactive controls.
- **No Emoji Icons:** Use crisp, uniform 24×24 Lucide SVG icons (`stroke-width="2"`) on web interfaces; clean geometric indicators and bold Vietnamese typography on the Mi Band 11 OLED canvas.
- **Readable Hierarchy:** Hero metrics `36px–46px` (`tabular-nums`), card titles `18px–19px`, body/meta `13px–14px` (never sub-`12px` for primary info).

## 2. Color Tokens
### Mi Band 11 OLED (Pure Black Canvas)
| Role | Hex | Usage |
|---|---|---|
| OLED Canvas | `#000000` | Battery-saving true black background |
| Elevated Card | `#14161D` | Class cards, stepper container, history cards |
| Subtle Surface | `#1F2430` | Secondary pills, back button, inactive chips |
| Primary / Check-in | `#10B981` | Start class, Confirm QR synced, active dot |
| Extra Minutes | `#F59E0B` | `+Xp` badge, overtime progress bar, pending QR CTA |
| Info / Schedule | `#38BDF8` | Class schedule, note tag accent, normal chip |
| Danger / Finish | `#EF4444` | End session, absent chip, delete action |
| Primary Ink | `#FFFFFF` | Headings, timers, values |
| Secondary Ink | `#A1A1AA` | Metadata, hints |

### Web Simulator Studio (Light Default + Dark Mode Toggle)
| Role | Light Mode | Dark Mode |
|---|---|---|
| Page Background | `#F8FAFC` | `#090D16` |
| Card Surface | `#FFFFFF` | `#111827` |
| Muted Surface | `#F1F5F9` | `#1E293B` |
| Primary Text | `#0F172A` | `#F8FAFC` |
| Secondary Text | `#475569` | `#94A3B8` |
| Border | `#E2E8F0` | `#263248` |
| Primary CTA | `#059669` | `#10B981` |
| Accent Amber | `#D97706` | `#F59E0B` |

## 3. Typography
- **Web Simulator:** `Plus Jakarta Sans` / `Inter` (clean geometric Vietnamese sans-serif) + `JetBrains Mono` for timers & QR codes, with `font-variant-numeric: tabular-nums`.
- **Mi Band 11 Vela OS:** System sans-serif, `designWidth: 192` scaled 1.104× to physical `212×520` capsule AMOLED.
